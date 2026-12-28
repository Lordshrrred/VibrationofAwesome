import assert from "node:assert/strict";
import { claimProblems } from "./lib/claim-check.js";

assert.deepEqual(claimProblems("A practical starting point. [Guide](https://vibrationofawesome.com/ai-engine)"), []);
assert.equal(claimProblems("I tested it and 73% improved. See https://example.com/study").length, 3);
assert.deepEqual(claimProblems("I tried it once.", "my rant: I tried it once."), []);
console.log("claim check OK");
