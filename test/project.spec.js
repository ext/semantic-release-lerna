import { randomBytes } from "node:crypto";
import { realpathSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { Project } from "../src/lerna/project.js";

const tempdir = realpathSync(os.tmpdir());

/**
 * @param {(testPath: string) => Promise<void>} callback
 * @returns {Promise<void>}
 */
async function withTempDir(callback) {
	const testPath = path.join(tempdir, randomBytes(16).toString("hex"));
	await fs.mkdir(testPath, { recursive: true });
	try {
		await callback(testPath);
	} finally {
		await fs.rm(testPath, { recursive: true, force: true, maxRetries: 2 });
	}
}

describe("Project", () => {
	it("should resolve packages when package.json workspaces is an object", async () => {
		expect.assertions(3);
		await withTempDir(async (rootDir) => {
			await fs.writeFile(
				path.join(rootDir, "package.json"),
				JSON.stringify({
					name: "monorepo-root",
					private: true,
					workspaces: {
						packages: ["packages/*"],
						nohoist: ["**/foo"],
					},
				}),
			);
			await fs.writeFile(path.join(rootDir, "lerna.json"), JSON.stringify({ version: "1.0.0" }));

			const pkgDir = path.join(rootDir, "packages", "pkg-a");
			await fs.mkdir(pkgDir, { recursive: true });
			await fs.writeFile(
				path.join(pkgDir, "package.json"),
				JSON.stringify({ name: "pkg-a", version: "1.0.0" }),
			);

			const logger = { log: vi.fn() };
			const project = new Project(rootDir, logger);

			expect(project.packageConfigs).toEqual(["packages/*"]);
			const packages = await project.getPackages();
			expect(packages).toHaveLength(1);
			expect(packages[0].name).toBe("pkg-a");
		});
	});

	it("should handle globstar patterns when package.json workspaces is an object", async () => {
		expect.assertions(3);
		await withTempDir(async (rootDir) => {
			await fs.writeFile(
				path.join(rootDir, "package.json"),
				JSON.stringify({
					name: "monorepo-root",
					private: true,
					workspaces: {
						packages: ["packages/**"],
					},
				}),
			);
			await fs.writeFile(path.join(rootDir, "lerna.json"), JSON.stringify({ version: "1.0.0" }));

			const pkgDir = path.join(rootDir, "packages", "nested", "pkg-b");
			await fs.mkdir(pkgDir, { recursive: true });
			await fs.writeFile(
				path.join(pkgDir, "package.json"),
				JSON.stringify({ name: "pkg-b", version: "1.0.0" }),
			);

			const logger = { log: vi.fn() };
			const project = new Project(rootDir, logger);

			expect(project.packageConfigs).toEqual(["packages/**"]);
			const packages = await project.getPackages();
			expect(packages).toHaveLength(1);
			expect(packages[0].name).toBe("pkg-b");
		});
	});
});
