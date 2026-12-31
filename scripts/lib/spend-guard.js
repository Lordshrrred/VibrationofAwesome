/**
 * One shared, atomic record of paid API money, so workflows running at once cannot pass the monthly cap.
 * The ledger lives on its own Git ref; a push is accepted only if nobody else changed it meanwhile. Each call
 * reserves its worst case first and settles to the real cost after. Unknown outcomes stay at the worst case,
 * and any failure here means no paid call.
 */
import { execFileSync } from "child_process";
import crypto from "crypto";
import path from "path";
import { fileURLToPath } from "url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
export const REF = "refs/spend/ledger";
const ATTEMPTS = 8;
const RATES = { "claude-sonnet-5-5": [2, 10], "claude-haiku-5-5": [0.1, 0.5] };
// Web search puts its results into the input, which cannot be measured beforehand.
const TOOL_TOKENS = 200_000, TOOL_FEES = 0.1;

export class Refused extends Error {}

/** A token is at least one byte, so the request body's size is an upper bound on its tokens. */
export function maxCost(body) {
  const request = JSON.parse(body);
  const [input, output] = RATES[request.model] || RATES["claude-sonnet-5-5"];
  const tools = Boolean(request.tools?.length);
  const tokens = Buffer.byteLength(body, "utf8") + 1_000 + (tools ? TOOL_TOKENS : 0);
  return (tokens * input * 1.25 + (request.max_tokens || 0) * output) / 1_000_000 + (tools ? TOOL_FEES : 0);
}

const WHO = { GIT_AUTHOR_NAME: "spend-guard", GIT_AUTHOR_EMAIL: "spend-guard@localhost", GIT_COMMITTER_NAME: "spend-guard", GIT_COMMITTER_EMAIL: "spend-guard@localhost" };
export function guard({ root = ROOT, remote = process.env.SPEND_REMOTE || "origin" } = {}) {
  const git = (args, input) => {
    try {
      return execFileSync("git", ["-C", root, ...args], { input, encoding: "utf8", timeout: 60_000, env: { ...process.env, ...WHO }, stdio: ["pipe", "pipe", "ignore"] }).trim();
    } catch {
      throw new Refused(`spend ledger: git ${args[0]} failed`);
    }
  };
  const read = () => {
    if (!git(["ls-remote", remote, REF])) return { tip: null, rows: [] };
    git(["fetch", "-q", "--no-tags", remote, REF]);
    const tip = git(["rev-parse", "FETCH_HEAD"]);
    return { tip, rows: git(["show", `${tip}:ledger.jsonl`]).split("\n").filter(Boolean).map((line) => JSON.parse(line)) };
  };
  const change = (edit, message) => {
    for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
      const { tip, rows } = read();
      edit(rows);
      try {
        const blob = git(["hash-object", "-w", "--stdin"], rows.map((r) => JSON.stringify(r) + "\n").join(""));
        const tree = git(["mktree"], `100644 blob ${blob}\tledger.jsonl\n`);
        const commit = git(["commit-tree", tree, ...(tip ? ["-p", tip] : []), "-m", message]);
        git(["push", "-q", remote, `${commit}:${REF}`]);
        return;
      } catch (error) {
        if (!(error instanceof Refused)) throw error;
      }
    }
    throw new Refused("spend ledger is busy or cannot be written");
  };
  const total = (rows, month) => rows.filter((r) => r.month === month).reduce((sum, r) => sum + (r.actual ?? r.max), 0);
  return {
    read,
    total,
    /** Take `amount` out of this month's allowance, or throw. `unguarded` is spend recorded outside this ledger. */
    reserve(amount, cap, unguarded, purpose, month = new Date().toISOString().slice(0, 7)) {
      const id = crypto.randomUUID();
      change((rows) => {
        const used = total(rows, month) + unguarded;
        if (used + amount > cap) throw new CapReached(`Monthly API cap of $${cap.toFixed(2)} would be passed ($${used.toFixed(3)} used or reserved, up to $${amount.toFixed(3)} more).`);
        rows.push({ id, month, purpose, max: Math.round(amount * 1e5) / 1e5, actual: null });
      }, "reserve");
      return id;
    },
    /** Failure leaves the worst case counted. */
    settle(id, actual) {
      try {
        change((rows) => rows.forEach((r) => { if (r.id === id) r.actual = Math.round(actual * 1e5) / 1e5; }), "settle");
      } catch { /* stays reserved */ }
    },
  };
}
export class CapReached extends Refused {}
