/**
 * One monthly ceiling for this site's paid Claude calls, and a ledger of what they cost.
 * The ledger holds token counts and list-price estimates only, never prompts or text.
 */
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const LEDGER = path.join(ROOT, "data/ops/api-costs.jsonl");
const LIMITS = path.join(ROOT, "data/ops/publishing-limits.json");
// Published list prices, USD per million input / output tokens. An estimate, not an invoice.
const RATES = { "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5] };

export function estimate(model, usage) {
  const [input, output] = RATES[model] || RATES["claude-sonnet-5-5"];
  const tokens = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
  return (tokens * input + (usage.output_tokens || 0) * output) / 1_000_000;
}

export function monthSpend(month = new Date().toISOString().slice(0, 7), file = LEDGER) {
  if (!fs.existsSync(file)) return 0;
  return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line))
    .filter((row) => row.date.startsWith(month)).reduce((sum, row) => sum + row.estimated_usd, 0);
}

/** A missing or unreadable limits file means no paid calls: the ceiling must never silently vanish. */
export function cap(file = LIMITS) {
  try {
    const value = Number(JSON.parse(fs.readFileSync(file, "utf8")).max_monthly_api_usd);
    return Number.isFinite(value) && value >= 0 ? value : 0;
  } catch {
    return 0;
  }
}

/** This month's spend recorded here but not in the shared reservation ledger. */
export function unguardedSpend(month = new Date().toISOString().slice(0, 7), file = LEDGER) {
  if (!fs.existsSync(file)) return 0;
  return fs.readFileSync(file, "utf8").split("\n").filter(Boolean).map((line) => JSON.parse(line))
    .filter((row) => row.date.startsWith(month) && !row.guarded).reduce((sum, row) => sum + row.estimated_usd, 0);
}

export function record(label, model, usage, file = LEDGER, guarded = false) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify({ date: new Date().toISOString().slice(0, 10), purpose: label || "unlabelled", model,
    input: usage.input_tokens || 0, output: usage.output_tokens || 0, estimated_usd: Math.round(estimate(model, usage) * 1e5) / 1e5, ...(guarded ? { guarded: true } : {}) }) + "\n");
}

/** Null when a call may go ahead, else the reason it may not. Checked on every request, so retries count too. */
export function refusal(spent = monthSpend(), limit = cap()) {
  return spent >= limit ? `Monthly API cap of $${limit.toFixed(2)} reached ($${spent.toFixed(2)} estimated).` : null;
}
