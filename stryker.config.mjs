// Mutation testing: a test that passes no matter what the code does is caught
// here, where coverage would count it as 100%. See CONTRIBUTING.md.
/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
const config = {
  testRunner: "vitest",
  // Same scope as coverage (vitest.config.ts), tests and fixtures excluded.
  mutate: [
    "{lib,app,components}/**/*.{ts,tsx}",
    "!**/*.test.{ts,tsx}",
    "!lib/types.ts",
    "!**/fixtures.ts",
    "!app/layout.tsx",
    "!app/page.tsx",
  ],
  reporters: ["clear-text", "progress", "html"],
  coverageAnalysis: "perTest",
  // Every mutant on changed code must die: a survivor is a missing assertion.
  thresholds: { high: 100, low: 100, break: 100 },
};
export default config;
