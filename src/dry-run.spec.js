import { randomBytes } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execa } from "execa";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getFilesToUpdate } from "./dry-run.js";
import getChangedPackages, { getChangedPackagesWithReasons } from "./get-changed-packages.js";
import { verifyRelease } from "./index.js";

const tempdir = realpathSync(os.tmpdir());

async function outputFile(file, data) {
	await fs.mkdir(path.dirname(file), { recursive: true });
	await fs.writeFile(file, data, "utf8");
}

async function outputJson(file, data) {
	await outputFile(file, `${JSON.stringify(data, null, 2)}\n`);
}

async function withTempDir(callback) {
	const testPath = path.join(tempdir, randomBytes(16).toString("hex"));
	await fs.mkdir(testPath);
	try {
		await callback(testPath);
	} finally {
		await fs.rm(testPath, { recursive: true, force: true, maxRetries: 2 });
	}
}

async function snapshotDir(dir, prefix = "") {
	const result = {};
	const entries = await fs.readdir(dir, { withFileTypes: true });
	for (const entry of entries) {
		if (entry.name === ".git") {
			continue;
		}
		const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) {
			Object.assign(result, await snapshotDir(full, rel));
		} else {
			result[rel] = await fs.readFile(full, "utf8");
		}
	}
	return result;
}

async function initRepo(cwd) {
	await execa("git", ["init"], { cwd });
	await execa("git", ["config", "--local", "user.email", "test@example.com"], { cwd });
	await execa("git", ["config", "--local", "user.name", "Test User"], { cwd });
}

async function commitAll(cwd, message) {
	await execa("git", ["add", "."], { cwd });
	await execa("git", ["commit", "-m", message], { cwd });
}

async function setupMonorepo(cwd, packages) {
	await outputJson(path.join(cwd, "lerna.json"), { version: "1.0.0", packages: ["packages/*"] });
	await outputJson(path.join(cwd, "package.json"), {
		name: "root",
		version: "1.0.0",
		private: true,
	});
	for (const pkg of packages) {
		await outputJson(path.join(cwd, "packages", pkg.name, "package.json"), {
			name: pkg.name,
			version: "1.0.0",
			...(pkg.dependencies && { dependencies: pkg.dependencies }),
		});
		await outputFile(path.join(cwd, "packages", pkg.name, "index.js"), "export {};\n");
	}
}

describe("dry-run preview", () => {
	let log;
	let logger;

	beforeEach(() => {
		log = vi.fn();
		logger = { log, warn: vi.fn() };
	});

	it("is a no-op when dryRun is false or omitted", async () => {
		expect.assertions(1);
		await verifyRelease(
			{},
			{ options: { dryRun: false }, logger, nextRelease: { version: "1.0.1" } },
		);
		await verifyRelease({}, { logger, nextRelease: { version: "1.0.1" } });
		expect(log).not.toHaveBeenCalled();
	});

	it("reports 'no previous release tag' when repository has no tags", async () => {
		expect.assertions(3);
		await withTempDir(async (cwd) => {
			await setupMonorepo(cwd, [{ name: "pkg-a" }, { name: "pkg-b" }]);
			await initRepo(cwd);
			await commitAll(cwd, "feat: initial");

			const before = await snapshotDir(cwd);
			await verifyRelease(
				{ latch: "minor" },
				{ cwd, options: { dryRun: true }, nextRelease: { version: "1.0.1" }, logger },
			);
			const after = await snapshotDir(cwd);

			expect(after).toEqual(before);
			const messages = log.mock.calls.map((args) => args.join(" "));
			expect(
				messages.some((m) => m.includes("pkg-a") && m.includes("no previous release tag")),
			).toBe(true);
			expect(
				messages.some((m) => m.includes("pkg-b") && m.includes("no previous release tag")),
			).toBe(true);
		});
	});

	it("attributes direct modifications and transitive dependent bumps without modifying disk", async () => {
		expect.assertions(8);
		await withTempDir(async (cwd) => {
			await setupMonorepo(cwd, [
				{ name: "pkg-a" },
				{ name: "pkg-b", dependencies: { "pkg-a": "^1.0.0" } },
				{ name: "pkg-c", dependencies: { "pkg-b": "^1.0.0" } },
				{ name: "pkg-d" },
			]);
			await outputJson(path.join(cwd, "package-lock.json"), { name: "root", lockfileVersion: 3 });
			await initRepo(cwd);
			await commitAll(cwd, "feat: initial");
			await execa("git", ["tag", "v1.0.0"], { cwd });

			await outputFile(path.join(cwd, "packages", "pkg-a", "index.js"), "export const a = 1;\n");
			await commitAll(cwd, "fix: update pkg-a");

			const before = await snapshotDir(cwd);
			const statusBeforeResult = await execa("git", ["status", "--porcelain"], { cwd });

			await verifyRelease(
				{},
				{ cwd, options: { dryRun: true }, nextRelease: { version: "1.0.1" }, logger },
			);

			const after = await snapshotDir(cwd);
			const statusAfterResult = await execa("git", ["status", "--porcelain"], { cwd });
			expect(after).toEqual(before);
			expect(statusAfterResult.stdout).toBe(statusBeforeResult.stdout);

			const plain = await getChangedPackages("minor", { cwd, logger, version: "1.0.1" });
			expect(plain.map((pkg) => pkg.name)).toEqual(["pkg-a", "pkg-b", "pkg-c"]);

			const messages = log.mock.calls.map((args) => args.join(" "));
			expect(messages.some((m) => m.includes("pkg-a") && m.includes("direct modifications"))).toBe(
				true,
			);
			expect(messages.some((m) => m.includes("pkg-b") && m.includes("bumped by pkg-a"))).toBe(true);
			expect(messages.some((m) => m.includes("pkg-c") && m.includes("bumped by pkg-b"))).toBe(true);
			expect(messages.some((m) => m.includes("- %s") && m.includes("pkg-d"))).toBe(false);
			expect(messages.some((m) => m.includes("package-lock.json"))).toBe(true);
		});
	});

	it("gives latch reason precedence over direct modifications", async () => {
		expect.assertions(1);
		await withTempDir(async (cwd) => {
			await setupMonorepo(cwd, [{ name: "pkg-a" }, { name: "pkg-b" }]);
			await initRepo(cwd);
			await commitAll(cwd, "feat: initial");
			await execa("git", ["tag", "v1.0.0"], { cwd });

			await outputFile(path.join(cwd, "packages", "pkg-a", "index.js"), "export const a = 2;\n");
			await commitAll(cwd, "feat: minor update");

			const updates = await getChangedPackagesWithReasons("minor", {
				cwd,
				logger,
				version: "1.1.0",
			});
			expect(updates.map(({ pkg, reason }) => ({ name: pkg.name, reason }))).toEqual([
				{ name: "pkg-a", reason: "latched on minor" },
				{ name: "pkg-b", reason: "latched on minor" },
			]);
		});
	});

	it("sorts multiple parent causes deterministically in diamond graphs", async () => {
		expect.assertions(1);
		await withTempDir(async (cwd) => {
			await setupMonorepo(cwd, [
				{ name: "pkg-a" },
				{ name: "pkg-b" },
				{ name: "pkg-c", dependencies: { "pkg-b": "^1.0.0", "pkg-a": "^1.0.0" } },
			]);
			await initRepo(cwd);
			await commitAll(cwd, "feat: initial");
			await execa("git", ["tag", "v1.0.0"], { cwd });

			await outputFile(path.join(cwd, "packages", "pkg-a", "index.js"), "export const a = 1;\n");
			await outputFile(path.join(cwd, "packages", "pkg-b", "index.js"), "export const b = 1;\n");
			await commitAll(cwd, "fix: update a and b");

			const updates = await getChangedPackagesWithReasons("minor", {
				cwd,
				logger,
				version: "1.0.1",
			});
			expect(updates.map(({ pkg, reason }) => ({ name: pkg.name, reason }))).toEqual([
				{ name: "pkg-a", reason: "direct modifications" },
				{ name: "pkg-b", reason: "direct modifications" },
				{ name: "pkg-c", reason: "bumped by pkg-a, pkg-b" },
			]);
		});
	});

	it("logs no packages bumped when HEAD is already tagged", async () => {
		expect.assertions(1);
		await withTempDir(async (cwd) => {
			await setupMonorepo(cwd, [{ name: "pkg-a" }]);
			await initRepo(cwd);
			await commitAll(cwd, "feat: initial");
			await execa("git", ["tag", "v1.0.0"], { cwd });

			await verifyRelease(
				{},
				{ cwd, options: { dryRun: true }, nextRelease: { version: "1.0.1" }, logger },
			);

			const messages = log.mock.calls.map((args) => args.join(" "));
			expect(messages.some((m) => m.includes("No packages will be bumped"))).toBe(true);
		});
	});

	it("computes files to update across rootVersion, lockfile, and pkgRoot combinations", async () => {
		expect.assertions(5);
		await withTempDir(async (cwd) => {
			const pkgRoot = path.join(cwd, "workspace");
			await outputFile(path.join(pkgRoot, "lerna.json"), "{}\n");
			await outputFile(path.join(pkgRoot, "package.json"), "{}\n");
			await outputFile(path.join(pkgRoot, "pnpm-lock.yaml"), "lockfileVersion: 9.0\n");
			const changed = [
				{
					pkg: { name: "b", manifestLocation: path.join(pkgRoot, "packages", "b", "package.json") },
					reason: "direct modifications",
				},
				{
					pkg: { name: "a", manifestLocation: path.join(pkgRoot, "packages", "a", "package.json") },
					reason: "direct modifications",
				},
			];

			expect(getFilesToUpdate(pkgRoot, cwd, [], false)).toEqual([
				"workspace/lerna.json",
				"workspace/package.json",
			]);
			expect(getFilesToUpdate(pkgRoot, cwd, [], true)).toEqual([
				"workspace/lerna.json",
				"workspace/package.json",
			]);
			expect(getFilesToUpdate(pkgRoot, cwd, changed, false)).toEqual([
				"workspace/lerna.json",
				"workspace/packages/a/package.json",
				"workspace/packages/b/package.json",
			]);
			expect(getFilesToUpdate(pkgRoot, cwd, changed, true)).toEqual([
				"workspace/lerna.json",
				"workspace/packages/a/package.json",
				"workspace/packages/b/package.json",
				"workspace/package.json",
				"workspace/pnpm-lock.yaml",
			]);

			expect(existsSync(path.join(pkgRoot, "packages", "a", "package.json"))).toBe(false);
		});
	});
});
