import assert from "node:assert/strict";
import { claimProblems, withoutInventedExperience } from "./lib/claim-check.js";

assert.deepEqual(claimProblems("A practical starting point. [Guide](https://vibrationofawesome.com/ai-engine)"), []);
assert.equal(claimProblems("I tested it and 73% improved. See https://example.com/study").length, 3);
assert.deepEqual(claimProblems("I tried it once.", "my rant: I tried it once."), []);
const slip = "Write one line. I use this every morning. Then stop.";
assert.equal(withoutInventedExperience(slip), "Write one line. Then stop.");
assert.ok(claimProblems(withoutInventedExperience("I tried it. I ran it. I built it. I tested it.")).length);
assert.equal(withoutInventedExperience(slip, "Matt's own rant"), slip);
console.log("claim check OK");
