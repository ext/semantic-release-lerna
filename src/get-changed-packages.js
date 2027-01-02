import { format } from "node:util";
import { execaSync } from "execa";
import { PackageGraph } from "./lerna/package-graph.js";
import { Project } from "./lerna/project.js";
import { shouldLatch } from "./should-latch.js";
import { collectPackages, hasTags, makeDiffPredicate } from "./utils/index.js";

function describeRefSync(execOptions) {
	const args = [
		"describe",
		"--tags",
		// Fallback to short sha if no tags located
		"--always",
		// Always return full result, helps identify existing release
		"--long",
		// Annotate if uncommitted changes present
		"--dirty",
		// Prefer tags originating on upstream branch
		"--first-parent",
	];
	const { stdout } = execaSync("git", args, execOptions);
	return parse(stdout, execOptions);
}

function parse(stdout, options = {}) {
	const minimalShaRegex = /^([\da-f]{7,40})(-dirty)?$/;
	// When Git describe fails to locate tags, it returns only the minimal sha
	if (minimalShaRegex.test(stdout)) {
		// Repo might still be dirty
		const [, sha, isDirty] = minimalShaRegex.exec(stdout);

		// Count number of commits since beginning of time
		const revListResponse = execaSync("git", ["rev-list", "--count", sha], options);

		return { refCount: revListResponse.stdout, sha, isDirty: Boolean(isDirty) };
	}

	/* eslint-disable-next-line security/detect-unsafe-regex, regexp/no-super-linear-backtracking -- technical debt  */
	const result = /^((?:.*@)?(.*))-(\d+)-g([\da-f]+)(-dirty)?$/.exec(stdout) || [];
	const [, lastTagName, lastVersion, refCount, sha, isDirty] = result;

	return { lastTagName, lastVersion, refCount, sha, isDirty: Boolean(isDirty) };
}

/**
 * Perform BFS over local dependents to record which package(s) caused each
 * non-seed dependent package to be bumped.
 *
 * @param {Map<string, any>} packages
 * @param {Set<any>} directSeeds
 * @returns {Map<any, Set<string>>}
 */
function collectDependentCauses(packages, directSeeds) {
	const depthByNode = new Map();
	const causesByNode = new Map();
	for (const seed of directSeeds) {
		depthByNode.set(seed, 0);
	}

	const queue = Array.from(directSeeds);
	while (queue.length > 0) {
		const current = queue.shift();
		const nextDepth = depthByNode.get(current) + 1;
		for (const [depName, depNode] of current.localDependents.entries()) {
			if (!packages.has(depName) || depNode === current || directSeeds.has(depNode)) {
				continue;
			}
			const existingDepth = depthByNode.get(depNode);
			if (existingDepth === undefined) {
				depthByNode.set(depNode, nextDepth);
				causesByNode.set(depNode, new Set([current.name]));
				queue.push(depNode);
			} else if (existingDepth === nextDepth) {
				causesByNode.get(depNode).add(current.name);
			}
		}
	}

	return causesByNode;
}

/**
 * Build ordered update entries with human-readable bump reasons.
 *
 * @param {Map<string, any>} packages
 * @param {Set<any>} directSeeds
 * @param {Map<any, Set<string>>} causesByNode
 * @returns {Array<{ node: any, reason: string }>}
 */
function buildUpdateEntries(packages, directSeeds, causesByNode) {
	const updates = [];
	for (const node of packages.values()) {
		if (directSeeds.has(node)) {
			updates.push({ node, reason: "direct modifications" });
		} else if (causesByNode.has(node)) {
			const causes = Array.from(causesByNode.get(node)).toSorted((a, b) => a.localeCompare(b));
			updates.push({ node, reason: `bumped by ${causes.join(", ")}` });
		}
	}
	return updates;
}

/**
 * Collect packages to update along with the reason each package is bumped.
 *
 * @param {any[]} filteredPackages
 * @param {PackageGraph} packageGraph
 * @param {any} execOptions
 * @param {any} commandOptions
 * @returns {Array<{ node: any, reason: string }>}
 */
function collectUpdatesWithReasons(filteredPackages, packageGraph, execOptions, commandOptions) {
	const { version, logger, latch } = commandOptions;

	const packages =
		filteredPackages.length === packageGraph.size
			? packageGraph
			: new Map(filteredPackages.map(({ name }) => [name, packageGraph.get(name)]));

	let committish;

	if (hasTags(execOptions, logger)) {
		// Describe the last annotated tag in the current branch
		const { refCount, lastTagName } = describeRefSync(execOptions);

		if (refCount === "0" && !committish) {
			// No commits since previous release
			logger.warn("", "Current HEAD is already released, skipping change detection.");

			return [];
		}

		// If no tags found, this will be undefined and we'll use the initial commit
		committish = lastTagName;
	}

	if (shouldLatch(version, latch)) {
		logger.log(`Bumping all packages because configuration is set to latch on ${latch} and higher`);
		return collectPackages(packages).map((node) => ({ node, reason: `latched on ${latch}` }));
	}

	if (!committish) {
		logger.log("Failed to find last release tag, assuming all packages changed");
		return collectPackages(packages).map((node) => ({ node, reason: "no previous release tag" }));
	}

	logger.log(`Looking for changed packages since ${committish}`);

	const hasDiff = makeDiffPredicate(committish, execOptions, commandOptions);
	const directSeeds = new Set(Array.from(packages.values()).filter((node) => hasDiff(node)));
	const causesByNode = collectDependentCauses(packages, directSeeds);

	return buildUpdateEntries(packages, directSeeds, causesByNode);
}

/**
 * @param {"major" | "minor" | "patch" | "prerelease" | "none"} latch
 * @param {any} context
 * @returns {Promise<Array<{ pkg: any, reason: string }>>}
 */
export async function getChangedPackagesWithReasons(latch, context) {
	const { cwd, logger, version } = context;
	const project = new Project(cwd, logger);
	const packages = await project.getPackages();
	const packageGraph = new PackageGraph(packages);
	logger.log(
		`%d package${packages.length === 1 ? "" : "s"} found: %s`,
		packages.length,
		format(packages.map((pkg) => pkg.name)),
	);

	const updates = collectUpdatesWithReasons(
		packageGraph.rawPackageList,
		packageGraph,
		{ cwd },
		{ logger, version, latch, ignoreChanges: [] },
	);

	return updates.map(({ node, reason }) => ({
		pkg: packages.find((pkg) => pkg.name === node.name),
		reason,
	}));
}

/**
 * @param {"major" | "minor" | "patch" | "prerelease" | "none"} latch
 * @param {any} context
 * @returns {Promise<any[]>}
 */
export default async function getChangedPackages(latch, context) {
	const updates = await getChangedPackagesWithReasons(latch, context);
	return updates.map(({ pkg }) => pkg);
}
