// node --test scripts/test-drafts-vault.js
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { open, seal } from "./drafts-vault.js";

const site = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "voa-vault-"));
  fs.mkdirSync(path.join(root, "static/blog/boom/drafts"), { recursive: true });
  return root;
};
const drafts = root => path.join(root, "static/blog/boom/drafts");
const sealed = root => path.join(root, "static/blog/boom/sealed");
const move = (from, to) => {
  fs.mkdirSync(sealed(to), { recursive: true });
  for (const f of fs.readdirSync(sealed(from))) fs.copyFileSync(path.join(sealed(from), f), path.join(sealed(to), f));
};

test("with no key and nothing sealed, both are no-ops", () => {
  const root = site();
  fs.writeFileSync(path.join(drafts(root), "a.html"), "A");
  assert.equal(open(root, ""), 0);
  assert.equal(seal(root, ""), 0);
  assert.equal(fs.readFileSync(path.join(drafts(root), "a.html"), "utf8"), "A");
});

test("a fresh checkout gets the drafts back, without names or text in the sealed files", () => {
  const root = site();
  fs.writeFileSync(path.join(drafts(root), "secret-title.html"), "unpublished words");
  assert.equal(seal(root, "k"), 1);
  const [file] = fs.readdirSync(sealed(root));
  assert.ok(!file.includes("secret"));
  assert.ok(!fs.readFileSync(path.join(sealed(root), file)).includes("unpublished"));
  const fresh = site();
  move(root, fresh);
  assert.equal(open(fresh, "k"), 1);
  assert.equal(fs.readFileSync(path.join(drafts(fresh), "secret-title.html"), "utf8"), "unpublished words");
});

test("unchanged drafts seal to the same bytes and a published one is dropped", () => {
  const root = site();
  fs.writeFileSync(path.join(drafts(root), "a.html"), "A");
  fs.writeFileSync(path.join(drafts(root), "b.html"), "B");
  seal(root, "k");
  const before = fs.readdirSync(sealed(root)).map(f => fs.readFileSync(path.join(sealed(root), f)).toString("hex"));
  seal(root, "k");
  assert.deepEqual(fs.readdirSync(sealed(root)).map(f => fs.readFileSync(path.join(sealed(root), f)).toString("hex")), before);
  fs.unlinkSync(path.join(drafts(root), "a.html"));
  assert.equal(seal(root, "k"), 1);
});

test("a wrong or missing key fails and removes nothing", () => {
  const root = site();
  fs.writeFileSync(path.join(drafts(root), "a.html"), "A");
  seal(root, "k");
  const fresh = site();
  move(root, fresh);
  for (const key of ["wrong", ""]) {
    assert.throws(() => open(fresh, key));
    assert.throws(() => seal(fresh, key));
  }
  assert.equal(fs.readdirSync(sealed(fresh)).length, 1);
});
