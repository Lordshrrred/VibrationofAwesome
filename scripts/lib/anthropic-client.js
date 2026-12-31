/**
 * anthropic-client.js ~ Shared Claude API client factory
 *
 * Centralizes retry/backoff safety so a runaway loop is visible in logs
 * instead of silently burning extra API spend. The SDK already retries
 * 429/5xx/connection errors with exponential backoff; this wraps `fetch`
 * purely to log when that's happening, and pins `maxRetries` explicitly
 * (capped at 3) rather than relying on the SDK default.
 */

import Anthropic from "@anthropic-ai/sdk";
import { costControlledRequest } from "./claude-models.js";
import { cap, estimate, record, refusal, unguardedSpend } from "./api-budget.js";
import { guard, maxCost } from "./spend-guard.js";

const MAX_RETRIES = 3;

// A 400 is final: the SDK does not retry it, so nothing is spent.
const refused = (message) => new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message } }), { status: 400, headers: { "content-type": "application/json" } });

function loggingFetch(label, retries, shared = guard()) {
  return async (url, init) => {
    if (String(url).includes("/messages")) {
      const stop = refusal();
      if (stop) return refused(stop);
    }
    if (typeof init?.body === "string" && String(url).includes("/messages")) {
      init = { ...init, body: JSON.stringify(costControlledRequest(JSON.parse(init.body))) };
    }
    // Each attempt, retries included, reserves its own worst case before it is sent.
    let ticket = null;
    if (String(url).includes("/messages") && typeof init?.body === "string") {
      try {
        ticket = shared.reserve(maxCost(init.body), cap(), unguardedSpend(), label || "unlabelled");
      } catch (error) {
        return refused(error.message);
      }
    }
    // A thrown error leaves the reservation counted: the request may have been billed.
    const res = await fetch(url, init);
    if (ticket && res.status >= 400 && res.status < 500) shared.settle(ticket, 0);
    if (res.ok && res.headers.get("content-type")?.includes("application/json") && String(url).includes("/messages")) {
      // Usage only: never log prompts, generated text, keys, or account IDs.
      try {
        const data = await res.clone().json();
        if (data.usage) {
          record(label, data.model, data.usage, undefined, Boolean(ticket));
          if (ticket) shared.settle(ticket, estimate(data.model, data.usage));
          console.log(`CLAUDE_USAGE ${JSON.stringify({ label: label || "unlabelled", model: data.model, stop_reason: data.stop_reason, usage: data.usage })}`);
        }
      } catch { /* Diagnostics must not fail a successful generation. */ }
    }
    if (!res.ok && (res.status === 429 || res.status >= 500)) {
      console.warn(
        `[anthropic${label ? `:${label}` : ""}] HTTP ${res.status} ~ configured retry limit ${retries}.`,
      );
    }
    return res;
  };
}

/**
 * @param {object} [opts]
 * @param {string} [opts.apiKey]
 * @param {string} [opts.label] ~ short tag for retry log lines, e.g. "generate-post"
 * @param {number} [opts.maxRetries] ~ override the default cap (still your responsibility to keep it sane)
 */
export function createAnthropicClient(opts = {}) {
  const { apiKey, label, maxRetries, ...rest } = opts;
  return new Anthropic({
    apiKey: apiKey || process.env.ANTHROPIC_API_KEY,
    maxRetries: typeof maxRetries === "number" ? maxRetries : MAX_RETRIES,
    fetch: loggingFetch(label, typeof maxRetries === "number" ? maxRetries : MAX_RETRIES),
    ...rest,
  });
}
