import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const COMMIT = "7d5a8ed1ebefab6d7986550204d2d4bed346f0ba";
const REPO = "https://github.com/meshy-dev/ThreeRT.git";
const DIR = resolve("third_party/ThreeRT");

mkdirSync(resolve("third_party"), { recursive: true });
if (!existsSync(DIR)) {
  execFileSync("git", ["clone", "--depth", "1", REPO, DIR], {
    stdio: "inherit",
  });
}
const head = execFileSync("git", ["-C", DIR, "rev-parse", "HEAD"], {
  encoding: "utf8",
}).trim();
if (head !== COMMIT) {
  execFileSync("git", ["-C", DIR, "fetch", "--depth", "1", "origin", COMMIT], {
    stdio: "inherit",
  });
  execFileSync("git", ["-C", DIR, "checkout", COMMIT], { stdio: "inherit" });
}
console.log("ThreeRT ready at", COMMIT);
