import { existsSync } from "node:fs";
import path from "node:path";
import { getChangedPackagesWithReasons } from "./get-changed-packages.js";
import {
	getLockFileFromPackageManager,
	getPackageManagerFromLockFile,
} from "./utils/package-manager-commands.js";

/**
 * @param {string} cwd
 * @param {string} targetPath
 * @returns {string}
 */
function toRelativePosix(cwd, targetPath) {
	const rel = path.relative(cwd, targetPath);
	return rel.replaceAll("\\", "/") || ".";
}

/**
 * Compute the list of files that `prepare` would update, mirroring its rules.
 *
 * @param {string} basePath
 * @param {string} cwd
 * @param {Array<{ pkg: any, reason: string }>} changed
 * @param {boolean} rootVersion
 * @returns {string[]}
 */
export function getFilesToUpdate(basePath, cwd, changed, rootVersion = true) {
	const files = [];
	const seen = new Set();

	const addFile = (absPath) => {
		const normalized = toRelativePosix(cwd, absPath);
		if (seen.has(normalized)) {
			return;
		}
		seen.add(normalized);
		files.push(normalized);
	};

	addFile(path.join(basePath, "lerna.json"));

	if (changed.length > 0) {
		const packageManifests = changed
			.map(({ pkg }) => toRelativePosix(cwd, path.resolve(cwd, pkg.manifestLocation)))
			.toSorted((a, b) => a.localeCompare(b));
		for (const manifest of packageManifests) {
			if (seen.has(manifest)) {
				continue;
			}
			seen.add(manifest);
			files.push(manifest);
		}
	}

	if (changed.length === 0 || rootVersion) {
		addFile(path.join(basePath, "package.json"));
	}

	if (changed.length === 0 || !rootVersion) {
		return files;
	}

	const packageManager = getPackageManagerFromLockFile(basePath);
	const lockFile = getLockFileFromPackageManager(packageManager);
	const lockFilePath = path.join(basePath, lockFile);
	if (existsSync(lockFilePath)) {
		addFile(lockFilePath);
	}

	return files;
}

/**
 * Print a read-only preview of packages and files that would be updated.
 *
 * @param {any} pluginConfig
 * @param {any} context
 * @returns {Promise<void>}
 */
export default async function dryRun(pluginConfig, context) {
	const {
		cwd,
		nextRelease: { version },
		logger,
	} = context;
	const basePath = pluginConfig.pkgRoot ? path.resolve(cwd, pluginConfig.pkgRoot) : cwd;
	const { rootVersion = true } = pluginConfig;

	const changed = await getChangedPackagesWithReasons(pluginConfig.latch, { cwd, logger, version });
	const files = getFilesToUpdate(basePath, cwd, changed, rootVersion);

	logger.log("Dry-run preview for version %s", version);

	if (changed.length === 0) {
		logger.log("No packages will be bumped (applying version bump on root package only)");
	} else {
		const s = changed.length > 1 ? "s" : "";
		logger.log("%d package%s will be bumped:", changed.length, s);
		for (const { pkg, reason } of changed) {
			logger.log("  - %s (%s)", pkg.name, reason);
		}
	}

	logger.log("Files that would be updated:");
	for (const file of files) {
		logger.log("  - %s", file);
	}
}
