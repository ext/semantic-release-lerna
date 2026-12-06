import { describe, expect, it } from "vitest";
import { verifyWriterOptions } from "./generate-notes.js";

/* conventional-changelog-angular v9 includes a `mainTemplate` guard string
 * together with the actual template functions */
const functionPreset = {
	mainTemplate:
		"{{[conventional-changelog-angular requires conventional-changelog-writer@9] true}}",
	template: () => "",
	headerPartial: () => "",
	commitPartial: () => "",
	footerPartial: () => "",
};

/* conventional-changelog-angular v8 and earlier uses handlebars templates */
const handlebarsPreset = {
	mainTemplate: "{{> header}}",
	headerPartial: "## {{version}}",
	commitPartial: "* {{header}}",
	footerPartial: "",
};

describe("verifyWriterOptions() with writer v9 or later", () => {
	it("should accept preset with template functions", () => {
		expect.assertions(1);
		expect(() => {
			verifyWriterOptions(functionPreset, {}, true);
		}).not.toThrow();
	});

	it("should accept writer options without templates", () => {
		expect.assertions(1);
		expect(() => {
			verifyWriterOptions({ groupBy: "type" }, undefined, true);
		}).not.toThrow();
	});

	it("should handle null user writer options", () => {
		expect.assertions(1);
		expect(() => {
			verifyWriterOptions(functionPreset, null, true);
		}).not.toThrow();
	});

	it("should throw when preset uses handlebars templates", () => {
		expect.assertions(2);
		expect(() => {
			verifyWriterOptions(handlebarsPreset, {}, true);
		}).toThrow("Mismatching `conventional-changelog-writer` and preset versions.");
		expect(() => {
			verifyWriterOptions(handlebarsPreset, {}, true);
		}).toThrow(
			expect.objectContaining({
				code: "EWRITERMISMATCH",
				details: expect.stringContaining(
					"`mainTemplate`, `headerPartial`, `commitPartial`, `footerPartial`",
				),
			}),
		);
	});

	it("should throw when user configures handlebars template", () => {
		expect.assertions(1);
		const userWriterOpts = { mainTemplate: "{{> header}}" };
		expect(() => {
			verifyWriterOptions({ ...functionPreset, ...userWriterOpts }, userWriterOpts, true);
		}).toThrow(
			expect.objectContaining({
				code: "EWRITERMISMATCH",
				details: expect.stringContaining("options as handlebars templates: `mainTemplate`."),
			}),
		);
	});

	it("should throw when user configures handlebars partial", () => {
		expect.assertions(1);
		const userWriterOpts = { commitPartial: "* {{header}}" };
		expect(() => {
			verifyWriterOptions({ ...functionPreset, ...userWriterOpts }, userWriterOpts, true);
		}).toThrow(
			expect.objectContaining({
				code: "EWRITERMISMATCH",
				details: expect.stringContaining("options as handlebars templates: `commitPartial`."),
			}),
		);
	});
});

describe("verifyWriterOptions() with writer v9 or later (partials)", () => {
	it("should throw when user configures handlebars partials", () => {
		expect.assertions(1);
		const userWriterOpts = { partials: { scope: "**{{scope}}**", removed: null } };
		expect(() => {
			verifyWriterOptions({ ...functionPreset, ...userWriterOpts }, userWriterOpts, true);
		}).toThrow(
			expect.objectContaining({
				code: "EWRITERMISMATCH",
				details: expect.stringContaining("options as handlebars templates: `partials.scope`."),
			}),
		);
	});

	it("should accept partials without string entries", () => {
		expect.assertions(1);
		const userWriterOpts = { partials: { removed: null } };
		expect(() => {
			verifyWriterOptions({ ...functionPreset, ...userWriterOpts }, userWriterOpts, true);
		}).not.toThrow();
	});
});

describe("verifyWriterOptions() with writer v8 or earlier", () => {
	it("should accept preset with handlebars templates", () => {
		expect.assertions(1);
		expect(() => {
			verifyWriterOptions(handlebarsPreset, {}, false);
		}).not.toThrow();
	});

	it("should accept handlebars partials", () => {
		expect.assertions(1);
		const userWriterOpts = { partials: { scope: "**{{scope}}**" } };
		expect(() => {
			verifyWriterOptions({ ...handlebarsPreset, ...userWriterOpts }, userWriterOpts, false);
		}).not.toThrow();
	});

	it("should accept writer options without templates", () => {
		expect.assertions(1);
		expect(() => {
			verifyWriterOptions({ groupBy: "type" }, undefined, false);
		}).not.toThrow();
	});

	it("should throw when preset uses template functions", () => {
		expect.assertions(1);
		expect(() => {
			verifyWriterOptions(functionPreset, {}, false);
		}).toThrow(
			expect.objectContaining({
				code: "EWRITERMISMATCH",
				details: expect.stringContaining("configured `template` as a function"),
			}),
		);
	});
});
