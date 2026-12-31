// Concurrency and failure tests against a real Git remote made for the test. No network, no money.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { guard, maxCost, Refused } from "./lib/spend-guard.js";

const base = fs.mkdtempSync(path.join(os.tmpdir(), "guard-"));
const remote = path.join(base, "remote.git");
execFileSync("git", ["init", "-q", "--bare", remote]);
const clone = (i) => { const dir = path.join(base, `runner${i}`); execFileSync("git", ["init", "-q", dir]); return dir; };

test("six runners at once cannot pass the cap", async () => {
  const lib = new URL("./lib/spend-guard.js", import.meta.url).href;
  const results = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => new Promise((done) => {
    const code = `import { guard } from ${JSON.stringify(lib)}; guard({ root: ${JSON.stringify(clone(i))}, remote: ${JSON.stringify(remote)} }).reserve(0.3, 1.0, 0, "race", "2027-01");`;
    spawn(process.execPath, ["--input-type=module", "-e", code], { stdio: "ignore" }).on("exit", (status) => done(status === 0));
  })));
  assert.equal(results.filter(Boolean).length, 3);
});

test("a settled call frees the difference, a lost one does not, and no remote means no call", () => {
  const g = guard({ root: clone("s"), remote });
  const id = g.reserve(0.6, 1.0, 0, "a", "2027-02");
  assert.throws(() => g.reserve(0.6, 1.0, 0, "b", "2027-02"), Refused);
  g.settle(id, 0.01);
  g.reserve(0.6, 1.0, 0, "b", "2027-02");
  assert.ok(Math.abs(g.total(g.read().rows, "2027-02") - 0.61) < 1e-9);
  assert.throws(() => guard({ root: clone("n"), remote: "/nowhere" }).reserve(0.01, 1, 0, "c"), Refused);
  assert.ok(maxCost(JSON.stringify({ model: "claude-sonnet-5-5", max_tokens: 100_000 })) >= 1);
});
