const linkify = (file) => `https://github.com/ext/semantic-release-lerna/blob/master/${file}`;

export function EDIRTYWC({ files }) {
	return {
		message: "Dirty working copy.",
		details: `The git working copy must be clean before releasing:\n\n${files.join("\n")}\n`,
	};
}

export function EINVALIDNPMPUBLISH({ npmPublish }) {
	return {
		message: "Invalid `npmPublish` option.",
		details: `The [npmPublish option](${linkify(
			"README.md#npmpublish",
		)}) option, if defined, must be a \`Boolean\`.

Your configuration for the \`npmPublish\` option is \`${npmPublish}\`.`,
	};
}

export function EINVALIDTARBALLDIR({ tarballDir }) {
	return {
		message: "Invalid `tarballDir` option.",
		details: `The [tarballDir option](${linkify(
			"README.md#tarballdir",
		)}) option, if defined, must be a \`String\`.

Your configuration for the \`tarballDir\` option is \`${tarballDir}\`.`,
	};
}

export function EINVALIDPKGROOT({ pkgRoot }) {
	return {
		message: "Invalid `pkgRoot` option.",
		details: `The [pkgRoot option](${linkify(
			"README.md#pkgroot",
		)}) option, if defined, must be a \`String\`.

Your configuration for the \`pkgRoot\` option is \`${pkgRoot}\`.`,
	};
}

export function EINVALIDNPMVERIFYAUTH({ npmVerifyAuth }) {
	return {
		message: "Invalid `npmVerifyAuth` option.",
		details: `The [npmVerifyAuth option](${linkify(
			"README.md#options",
		)}) option, if defined, must be a \`Boolean\`.

Your configuration for the \`npmVerifyAuth\` option is \`${npmVerifyAuth}\`.`,
	};
}

export function EINVALIDGENERATENOTES({ generateNotes }) {
	return {
		message: "Invalid `generateNotes` option.",
		details: `The [generateNotes option](${linkify(
			"README.md#options",
		)}) option, if defined, must be a \`Boolean\`.

Your configuration for the \`generateNotes\` option is \`${generateNotes}\`.`,
	};
}

export function EINVALIDROOTVERSION({ rootVersion }) {
	return {
		message: "Invalid `rootVersion` option.",
		details: `The [rootVersion option](${linkify(
			"README.md#options",
		)}) option, if defined, must be a \`Boolean\`.

Your configuration for the \`rootVersion\` option is \`${rootVersion}\`.`,
	};
}

export function EINVALIDLATCH({ latch }) {
	return {
		message: "Invalid `latch` option.",
		details: `The [latch option](${linkify(
			"README.md#options",
		)}) option, if defined, must be one of \`major\`, \`minor\`, \`patch\`, \`prerelease\` or \`none\`.

Your configuration for the \`latch\` option is \`${latch}\`.`,
	};
}

export function ENONPMTOKEN({ registry }) {
	return {
		message: "No npm token specified.",
		details: `An [npm token](${linkify(
			"README.md#npm-registry-authentication",
		)}) must be created and set in the \`NPM_TOKEN\` environment variable on your CI environment.

Please make sure to create an [npm token](https://docs.npmjs.com/getting-started/working_with_tokens#how-to-create-new-tokens) and to set it in the \`NPM_TOKEN\` environment variable on your CI environment. The token must allow to publish to the registry \`${registry}\`.`,
	};
}

export function EINVALIDNPMTOKEN({ registry }) {
	return {
		message: "Invalid npm token.",
		details: `The [npm token](${linkify(
			"README.md#npm-registry-authentication",
		)}) configured in the \`NPM_TOKEN\` environment variable must be a valid [token](https://docs.npmjs.com/getting-started/working_with_tokens) allowing to publish to the registry \`${registry}\`.

If you are using Two Factor Authentication for your account, set its level to ["Authorization only"](https://docs.npmjs.com/getting-started/using-two-factor-authentication#levels-of-authentication) in your account settings. **semantic-release** cannot publish with the default "
Authorization and writes" level.

Please make sure to set the \`NPM_TOKEN\` environment variable in your CI with the exact value of the npm token.`,
	};
}

export function ENOPKGNAME() {
	return {
		message: "Missing `name` property in `package.json`.",
		details: `The \`package.json\`'s [name](https://docs.npmjs.com/files/package.json#name) property is required in order to publish a package to the npm registry.

Please make sure to add a valid \`name\` for your package in your \`package.json\`.`,
	};
}

export function ENOPKG() {
	return {
		message: "Missing `package.json` file.",
		details: `A [package.json file](https://docs.npmjs.com/files/package.json) at the root of your project is required to release on npm.

Please follow the [npm guideline](https://docs.npmjs.com/getting-started/creating-node-modules) to create a valid \`package.json\` file.`,
	};
}

export function EWRITERMISMATCH({ reason }) {
	return {
		message: "Mismatching `conventional-changelog-writer` and preset versions.",
		details: `${reason}

The installed \`conventional-changelog-writer\` version must be compatible with the conventional changelog preset in use (\`conventional-changelog-angular\` by default). See the compatibility table in [troubleshooting](${linkify(
			"README.md#mismatching-conventional-changelog-writer-and-preset-versions",
		)}) for supported version combinations and how to resolve this.`,
	};
}
