import { describe, expect, it } from "vitest";
import { changedRanges } from "./mutate-changed.mjs";

const diff = (file, ...hunks) => [`--- a/${file}`, `+++ b/${file}`, ...hunks].join("\n");

describe("changedRanges", () => {
  it("turns each added hunk into a file:start-end range", () => {
    expect(changedRanges(diff("lib/a.ts", "@@ -3,2 +4,3 @@", "@@ -9 +10 @@"))).toEqual([
      "lib/a.ts:4-6",
      "lib/a.ts:10-10",
    ]);
  });
  it("skips pure deletions, tests, fixtures, types, layout/page and non-TS files", () => {
    const out = changedRanges(
      [
        diff("lib/a.tsx", "@@ -5,2 +4,0 @@"),
        diff("lib/a.test.ts", "@@ -1 +1 @@"),
        diff("lib/fixtures.ts", "@@ -1 +1 @@"),
        diff("lib/types.ts", "@@ -1 +1 @@"),
        diff("app/x.css", "@@ -1 +1 @@"),
        diff("app/layout.tsx", "@@ -1 +1 @@"),
        diff("app/page.tsx", "@@ -1 +1 @@"),
        diff("app/b.tsx", "@@ -1 +2,2 @@"),
      ].join("\n"),
    );
    expect(out).toEqual(["app/b.tsx:2-3"]);
  });
});
