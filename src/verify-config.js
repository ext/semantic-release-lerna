import getError from "./get-error.js";

const isBoolean = (value) => value === true || value === false;
const isNil = (value) => value == null;
const isString = (value) => typeof value === "string";
const isNonEmptyString = (value) => isString(value) && value.trim();
const oneOf =
	(...allowed) =>
	(value) =>
		allowed.includes(value);

const VALIDATORS = {
	npmPublish: isBoolean,
	tarballDir: isNonEmptyString,
	pkgRoot: isNonEmptyString,
	npmVerifyAuth: isBoolean,
	generateNotes: isBoolean,
	rootVersion: isBoolean,
	latch: oneOf("major", "minor", "patch", "prerelease", "none"),
};

export default function verifyConfig(pluginConfig) {
	return Object.entries(VALIDATORS).reduce(
		(errors, [option, isValid]) =>
			!isNil(pluginConfig[option]) && !isValid(pluginConfig[option])
				? [
						...errors,
						getError(`EINVALID${option.toUpperCase()}`, { [option]: pluginConfig[option] }),
					]
				: errors,
		[],
	);
}
