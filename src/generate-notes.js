import { format } from "node:url";
import conventionalChangelogAngular from "conventional-changelog-angular";
import * as writerModule from "conventional-changelog-writer";
import { filterRevertedCommitsSync } from "conventional-commits-filter";
import { CommitParser } from "conventional-commits-parser";
import getStream from "get-stream";
import importFrom from "import-from-esm";
import intoStream from "into-stream";
import { readPackageUp } from "read-package-up";
import getError from "./get-error.js";
import HOSTS_CONFIG from "./hosts-config.js";
import { Project } from "./lerna/project.js";
import { makeDiffPredicate } from "./utils/index.js";

/**
 * Get the stream writer function from `conventional-changelog-writer`:
 *
 * - v8 and later exports a named `writeChangelogStream` function.
 * - v7 is a CommonJS module exporting the function as `module.exports`.
 */
function getWriteChangelogStream() {
	if (writerModule.writeChangelogStream) {
		return writerModule.writeChangelogStream;
	}
	/* eslint-disable-next-line import-x/namespace -- only present in v7 (commonjs), not in the installed version */
	return writerModule.default;
}

/**
 * `conventional-changelog-writer` v9 replaced handlebars string templates with
 * template functions and re-exports the default template function from
 * `@conventional-changelog/template`. v8 and earlier have no such export.
 */
const isFunctionTemplateWriter = typeof writerModule.template === "function";

const writer = getWriteChangelogStream();

/**
 * Handlebars template options used by `conventional-changelog-writer` v8 and
 * earlier. In v9 the same partial names are functions instead of strings.
 */
const handlebarsTemplateOptions = [
	"mainTemplate",
	"headerPartial",
	"commitPartial",
	"footerPartial",
];

/**
 * @param {string} value
 * @returns {string}
 */
function quote(value) {
	return `\`${value}\``;
}

/**
 * v8 and earlier registers additional handlebars partials from the `partials`
 * option, v9 ignores it.
 *
 * @param {Object} writerOpts
 * @returns {string[]} Names of the handlebars partials (as `partials.${name}`).
 */
function getHandlebarsPartials(writerOpts) {
	const partials = Object.entries(writerOpts.partials ?? {});
	return partials
		.filter(([, partial]) => typeof partial === "string")
		.map(([name]) => `partials.${name}`);
}

/**
 * Ensure the writer options (from the preset and the user configuration) are
 * compatible with the installed `conventional-changelog-writer` version. A
 * mismatch would otherwise either be silently ignored (rendering with the
 * writers default template) or fail with a cryptic error.
 *
 * @param {Object} writerOpts The merged writer options.
 * @param {Object} [userWriterOpts] Writer options from the plugin configuration.
 * @param {boolean} [functionTemplates] True if the installed writer uses template functions (v9 or later).
 * @returns {void}
 */
export function verifyWriterOptions(
	writerOpts,
	userWriterOpts = {},
	functionTemplates = isFunctionTemplateWriter,
) {
	if (functionTemplates) {
		/* the presets for v9 includes a `mainTemplate` string as a guard against
		 * older writers so it can only be considered a legacy template when no
		 * template function is present or the user explicitly configured it */
		const hasLegacyMainTemplate =
			typeof writerOpts.mainTemplate === "string" &&
			(typeof writerOpts.template !== "function" ||
				typeof userWriterOpts?.mainTemplate === "string");
		const legacyOptions = handlebarsTemplateOptions.filter((key) => {
			return key === "mainTemplate" ? hasLegacyMainTemplate : typeof writerOpts[key] === "string";
		});
		legacyOptions.push(...getHandlebarsPartials(writerOpts));
		if (legacyOptions.length > 0) {
			const options = legacyOptions.map((it) => quote(it)).join(", ");
			throw getError("EWRITERMISMATCH", {
				reason: `The installed conventional-changelog-writer (v9 or later) does not support handlebars templates but the preset or \`writerOpts\` configured the following options as handlebars templates: ${options}.`,
			});
		}
	} else if (typeof writerOpts.template === "function") {
		throw getError("EWRITERMISMATCH", {
			reason:
				"The installed conventional-changelog-writer (v8 or earlier) requires handlebars templates but the preset or `writerOpts` configured `template` as a function (as used by conventional-changelog-writer v9 or later).",
		});
	}
}

/**
 * Load `conventional-changelog-parser` options. Handle presets that return either a `Promise<Array>` or a `Promise<Function>`.
 *
 * @param {Object} pluginConfig The plugin configuration.
 * @param {Object} pluginConfig.preset conventional-changelog preset ('angular', 'atom', 'codemirror', 'ember', 'eslint', 'express', 'jquery', 'jscs', 'jshint')
 * @param {string} pluginConfig.config Requireable npm package with a custom conventional-changelog preset
 * @param {Object} pluginConfig.parserOpts Additional `conventional-changelog-parser` options that will overwrite ones loaded by `preset` or `config`.
 * @param {Object} pluginConfig.writerOpts Additional `conventional-changelog-writer` options that will overwrite ones loaded by `preset` or `config`.
 * @param {Object} context The semantic-release context.
 * @param {Array<Object>} context.commits The commits to analyze.
 * @param {String} context.cwd The current working directory.
 *
 * @return {Promise<Object>} a `Promise` that resolve to the `conventional-changelog-core` config.
 */
async function loadChangelogConfig(pluginConfig, context) {
	const { preset, config, parserOpts, writerOpts, presetConfig } = pluginConfig;
	const { cwd } = context;
	let loadedConfig;
	const __dirname = import.meta.dirname;

	if (preset) {
		const presetPackage = `conventional-changelog-${preset.toLowerCase()}`;
		loadedConfig = await (
			(await importFrom.silent(__dirname, presetPackage)) || (await importFrom(cwd, presetPackage))
		)(presetConfig);
	} else if (config) {
		loadedConfig = await (
			(await importFrom.silent(__dirname, config)) || (await importFrom(cwd, config))
		)();
	} else {
		loadedConfig = await conventionalChangelogAngular();
	}

	return {
		parserOpts: { ...(loadedConfig.parserOpts ?? loadedConfig.parser), ...parserOpts },
		writerOpts: { ...(loadedConfig.writerOpts ?? loadedConfig.writer), ...writerOpts },
	};
}

/* eslint-disable unicorn/comment-content -- false positive */
/**
 * Generate the changelog for all the commits in `options.commits`.
 *
 * @param {Object} pluginConfig The plugin configuration.
 * @param {String} pluginConfig.preset conventional-changelog preset ('angular', 'atom', 'codemirror', 'ember', 'eslint', 'express', 'jquery', 'jscs', 'jshint').
 * @param {String} pluginConfig.config Requierable npm package with a custom conventional-changelog preset
 * @param {Object} pluginConfig.parserOpts Additional `conventional-changelog-parser` options that will overwrite ones loaded by `preset` or `config`.
 * @param {Object} pluginConfig.writerOpts Additional `conventional-changelog-writer` options that will overwrite ones loaded by `preset` or `config`.
 * @param {Object} context The semantic-release context.
 * @param {Array<Object>} context.commits The commits to analyze.
 * @param {Object} context.lastRelease The last release with `gitHead` corresponding to the commit hash used to make the last release and `gitTag` corresponding to the git tag associated with `gitHead`.
 * @param {Object} context.nextRelease The next release with `gitHead` corresponding to the commit hash used to make the  release, the release `version` and `gitTag` corresponding to the git tag associated with `gitHead`.
 * @param {Object} context.options.repositoryUrl The git repository URL.
 *
 * @returns {String} The changelog for all the commits in `context.commits`.
 */
/* eslint-enable unicorn/comment-content */
/* eslint-disable-next-line complexity -- technical debt */
export async function generateNotes(pluginConfig, context) {
	const { commits, lastRelease, nextRelease, options, cwd, logger } = context;
	const { generateNotes = false } = pluginConfig;

	if (!generateNotes) {
		logger.log(`Release notes scope disabled, skipping`);
		return "";
	}

	const repositoryUrl = options.repositoryUrl.replace(/\.git$/i, "");
	const { parserOpts, writerOpts } = await loadChangelogConfig(pluginConfig, context);
	verifyWriterOptions(writerOpts, pluginConfig.writerOpts);

	const project = new Project(cwd, logger);
	const packages = await project.getPackages();

	function fillScope(parsedCommit) {
		if (parsedCommit.scope) {
			return parsedCommit;
		}

		const hasDiff = makeDiffPredicate(
			`${parsedCommit.hash}^!`,
			{ cwd },
			{ logger, ignoreChanges: [] },
		);
		const scope = packages.filter((pkg) => !pkg.private && hasDiff(pkg)).map((pkg) => pkg.name);
		if (scope.length > 0) {
			parsedCommit.scope = scope.join(", ");
		}

		return parsedCommit;
	}

	const [match, auth, host, path] =
		/* eslint-disable-next-line security/detect-unsafe-regex, regexp/no-super-linear-backtracking -- technical debt  */
		/^(?!.+:\/\/)(?:(?<auth>.*)@)?(?<host>.*?):(?<path>.*)$/.exec(repositoryUrl) || [];
	const authString = auth ? `${auth}@` : "";
	const url = new URL(match ? `ssh://${authString}${host}/${path}` : repositoryUrl);
	const { hostname, pathname } = url;
	let { port, protocol } = url;
	port = protocol.includes("ssh") ? "" : port;
	protocol = protocol && /http[^s]/.test(protocol) ? "http" : "https";
	/* eslint-disable-next-line security/detect-unsafe-regex, regexp/no-super-linear-backtracking, regexp/no-misleading-capturing-group -- technical debt  */
	const [, owner, repository] = /^\/(?<owner>[^/]+)?\/?(?<repository>.+)?$/.exec(pathname);

	const { issue, commit, referenceActions, issuePrefixes } =
		Object.values(HOSTS_CONFIG).find((conf) => conf.hostname === hostname) || HOSTS_CONFIG.default;
	const parser = new CommitParser({ referenceActions, issuePrefixes, ...parserOpts });
	const parsedCommits = filterRevertedCommitsSync(
		commits
			.filter(({ message }) => {
				if (!message.trim()) {
					return false;
				}

				return true;
			})
			.map((rawCommit) =>
				fillScope({
					...rawCommit,
					...parser.parse(rawCommit.message),
				}),
			),
	);
	const previousTag = lastRelease.gitTag || lastRelease.gitHead;
	const currentTag = nextRelease.gitTag || nextRelease.gitHead;
	const {
		host: hostConfig,
		linkCompare,
		linkReferences,
		commit: commitConfig,
		issue: issueConfig,
	} = pluginConfig;
	const defaultContext = {
		version: nextRelease.version,
		host: format({ protocol, hostname, port }),
		owner,
		repository,
		previousTag,
		currentTag,
		linkCompare: currentTag && previousTag,
		issue,
		commit,
		packageData: ((await readPackageUp({ normalize: false, cwd })) || {}).packageJson,
	};
	const userConfig = {
		host: hostConfig,
		linkCompare,
		linkReferences,
		commit: commitConfig,
		issue: issueConfig,
	};
	const changelogContext = { ...defaultContext, ...userConfig };

	return getStream(intoStream.object(parsedCommits).pipe(writer(changelogContext, writerOpts)));
}
