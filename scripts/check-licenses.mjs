// Fails if any production dependency uses a copyleft license
// (Sitecore security checklist #29: no AGPL, GPL or other copyleft libraries).
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const COPYLEFT = /\b(A?GPL|LGPL|MPL|EPL|CDDL|EUPL|OSL|SSPL|CC-BY-SA)\b/i;

const tree = JSON.parse(
  execSync("npm ls --omit=dev --all --json --long", {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  }),
);

const seen = new Map();
(function walk(node) {
  for (const [name, dep] of Object.entries(node.dependencies ?? {})) {
    const key = `${name}@${dep.version}`;
    if (seen.has(key) || !dep.path) continue;
    let license = "UNKNOWN";
    try {
      const pkg = JSON.parse(readFileSync(join(dep.path, "package.json"), "utf8"));
      license = typeof pkg.license === "string" ? pkg.license : (pkg.license?.type ?? pkg.licenses?.[0]?.type ?? "UNKNOWN");
    } catch {}
    seen.set(key, license);
    walk(dep);
  }
})(tree);

const { exceptions } = JSON.parse(readFileSync(new URL("./license-exceptions.json", import.meta.url), "utf8"));
const matchesException = (pkg) =>
  exceptions.find((e) => new RegExp(`^${e.package.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}@`).test(pkg));

const flagged = [...seen].filter(([, license]) => COPYLEFT.test(license) || license === "UNKNOWN");
const bad = flagged.filter(([pkg]) => !matchesException(pkg));
const counts = {};
for (const license of seen.values()) counts[license] = (counts[license] ?? 0) + 1;
console.log(`Checked ${seen.size} production packages:`, counts);
for (const [pkg, license] of flagged.filter(([pkg]) => matchesException(pkg))) {
  const e = matchesException(pkg);
  console.warn(`WARNING ${e.status} exception: ${pkg} (${license}) - ${e.reason}`);
}
if (bad.length) {
  console.error("Copyleft or unknown licenses found:");
  for (const [pkg, license] of bad) console.error(`  ${pkg}: ${license}`);
  process.exit(1);
}
console.log(flagged.length ? "No copyleft licenses outside the listed exceptions." : "No copyleft licenses.");
