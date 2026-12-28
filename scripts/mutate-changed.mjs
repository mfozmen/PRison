// Runs Stryker on only the source lines this branch changed against main, so a
// PR's tests are judged on the code it touched, not on the whole repo.
import { execFileSync, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

// Mirrors stryker.config.mjs, whose mutate list --mutate overrides.
const SKIP = /\.test\.tsx?$|fixtures\.ts$|^lib\/types\.ts$|^app\/(layout|page)\.tsx$/;

/** `git diff -U0` output → Stryker `file:start-end` ranges of added lines. */
export function changedRanges(diff) {
  const ranges = [];
  let file = null;
  for (const line of diff.split("\n")) {
    const f = line.match(/^\+\+\+ b\/(.+)$/);
    if (f) file = /\.tsx?$/.test(f[1]) && !SKIP.test(f[1]) ? f[1] : null;
    const h = file && line.match(/^@@ .* \+(\d+)(?:,(\d+))? @@/);
    const count = h ? Number(h[2] ?? 1) : 0;
    // A pure deletion (count 0) leaves no new line to mutate.
    if (count > 0) ranges.push(`${file}:${h[1]}-${Number(h[1]) + count - 1}`);
  }
  return ranges;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.argv[2] ?? "origin/main";
  const diff = execFileSync("git", ["diff", "-U0", `${base}...HEAD`, "--", "lib", "app", "components"], {
    encoding: "utf8",
  });
  const ranges = changedRanges(diff);
  if (!ranges.length) {
    console.log("No changed source lines to mutate.");
    process.exit(0);
  }
  console.log(`Mutating ${ranges.join(" ")}`);
  const r = spawnSync("npx", ["stryker", "run", "--mutate", ranges.join(",")], { stdio: "inherit" });
  process.exit(r.status ?? 1);
}
