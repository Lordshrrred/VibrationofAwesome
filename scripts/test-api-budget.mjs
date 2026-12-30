import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { cap, monthSpend, record, refusal } from "./lib/api-budget.js";

test("spend is recorded and the cap stops further calls", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "budget-"));
  const ledger = path.join(dir, "ledger.jsonl");
  record("writer", "claude-sonnet-5-5", { input_tokens: 500_000, output_tokens: 100_000 }, ledger);
  assert.equal(monthSpend(undefined, ledger), 2);
  assert.equal(refusal(1.99, 2), null);
  assert.match(refusal(monthSpend(undefined, ledger), 2), /cap/);
  assert.equal(cap(path.join(dir, "missing.json")), 0);
  fs.rmSync(dir, { recursive: true });
});
