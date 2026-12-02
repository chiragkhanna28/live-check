// Starts the class-name watcher and `next dev` together (see tailwind-classes.mjs).
import { spawn } from "node:child_process";

const node = process.execPath;
const children = [
  spawn(node, ["scripts/tailwind-classes.mjs", "--watch"], { stdio: "inherit" }),
  spawn(node, ["node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)], { stdio: "inherit" }),
];

const stop = (code = 0) => {
  for (const child of children) child.kill();
  process.exit(code);
};
process.on("SIGINT", () => stop());
process.on("SIGTERM", () => stop());
children[1].on("exit", (code) => stop(code ?? 0));
