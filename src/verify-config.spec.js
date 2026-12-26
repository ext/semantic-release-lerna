import { describe, expect, it } from "vitest";
import verifyConfig from "./verify-config.js";

describe("verifyConfig()", () => {
	it("should return no errors for an empty configuration", () => {
		expect.assertions(1);
		expect(verifyConfig({})).toEqual([]);
	});

	it("should return no errors for a valid configuration", () => {
		expect.assertions(1);
		expect(
			verifyConfig({
				npmPublish: true,
				tarballDir: "dist",
				pkgRoot: "packages",
				npmVerifyAuth: false,
				generateNotes: true,
				rootVersion: false,
				latch: "patch",
			}),
		).toEqual([]);
	});

	it.each(["major", "minor", "patch", "prerelease", "none"])(
		"should accept `latch` set to `%s`",
		(latch) => {
			expect.assertions(1);
			expect(verifyConfig({ latch })).toEqual([]);
		},
	);

	it("should return an error for an invalid `latch` option", () => {
		expect.assertions(2);
		const errors = verifyConfig({ latch: "foobar" });
		expect(errors).toHaveLength(1);
		expect(errors[0].code).toBe("EINVALIDLATCH");
	});

	it.each(["generateNotes", "rootVersion", "npmVerifyAuth", "npmPublish"])(
		"should return an error for an invalid `%s` option",
		(option) => {
			expect.assertions(2);
			const errors = verifyConfig({ [option]: "yes" });
			expect(errors).toHaveLength(1);
			expect(errors[0].code).toBe(`EINVALID${option.toUpperCase()}`);
		},
	);

	it("should return an error for each invalid option", () => {
		expect.assertions(2);
		const errors = verifyConfig({ latch: "foobar", rootVersion: "yes" });
		expect(errors).toHaveLength(2);
		expect(errors.map((error) => error.code)).toEqual(["EINVALIDROOTVERSION", "EINVALIDLATCH"]);
	});
});
