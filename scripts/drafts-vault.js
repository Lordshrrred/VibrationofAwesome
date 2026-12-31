#!/usr/bin/env node
/**
 * Keeps unpublished drafts out of the public repository.
 *
 *   open      decrypt static/blog/boom/sealed/ into drafts/ (before any script that reads drafts)
 *   seal      encrypt drafts/ back into sealed/ (before committing)
 *   activate  owner only, once: make the key, store it as the VOA_DRAFT_KEY secret, seal, untrack plaintext
 *
 * With no key and nothing sealed, open and seal do nothing, so publishing is unchanged until activation.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dirs = root => ({
  drafts: path.join(root, "static/blog/boom/drafts"),
  sealed: path.join(root, "static/blog/boom/sealed"),
  keyFile: path.join(root, "private/draft.key"),
});
const list = (dir, ext) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter(name => name.endsWith(ext)) : []);

export const readKey = (root = ROOT, env = process.env) => {
  const file = dirs(root).keyFile;
  return (env.VOA_DRAFT_KEY || (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "")).trim();
};
const derive = (key, use) => createHash("sha256").update(`${use}:${key}`).digest();

// The IV comes from the content, so an unchanged draft seals to identical bytes and makes no commit.
function encrypt(name, body, key) {
  const plain = Buffer.from(JSON.stringify({ name, body }));
  const iv = createHmac("sha256", derive(key, "iv")).update(plain).digest().subarray(0, 12);
  const cipher = createCipheriv("aes-256-gcm", derive(key, "data"), iv);
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]);
}
function decrypt(sealed, key) {
  const decipher = createDecipheriv("aes-256-gcm", derive(key, "data"), sealed.subarray(0, 12));
  decipher.setAuthTag(sealed.subarray(12, 28));
  return JSON.parse(Buffer.concat([decipher.update(sealed.subarray(28)), decipher.final()]).toString("utf8"));
}
// A file name that says nothing about the article.
const sealedName = (name, key) => `${createHmac("sha256", derive(key, "name")).update(name).digest("hex").slice(0, 16)}.enc`;

/** Every sealed draft, or an error. A wrong key must never look like "no drafts". */
function readSealed(root, key) {
  const { sealed } = dirs(root);
  return list(sealed, ".enc").map(file => ({ file, ...decrypt(fs.readFileSync(path.join(sealed, file)), key) }));
}

export function open(root = ROOT, key = readKey(root)) {
  const { drafts, sealed } = dirs(root);
  if (!list(sealed, ".enc").length) return 0;
  if (!key) throw new Error("Sealed drafts exist but VOA_DRAFT_KEY is not set");
  const items = readSealed(root, key);
  fs.mkdirSync(drafts, { recursive: true });
  for (const { name, body } of items) {
    const file = path.join(drafts, path.basename(name));
    if (!fs.existsSync(file)) fs.writeFileSync(file, body, "utf8");
  }
  return items.length;
}

/**
 * Drafts on disk become the truth: call only after open(). A sealed copy whose draft is gone was published
 * or removed, and goes with it.
 */
export function seal(root = ROOT, key = readKey(root)) {
  const { drafts, sealed } = dirs(root);
  if (!key) {
    if (list(sealed, ".enc").length) throw new Error("Sealed drafts exist but VOA_DRAFT_KEY is not set");
    return 0;
  }
  readSealed(root, key); // refuses a wrong key before anything is changed
  fs.mkdirSync(sealed, { recursive: true });
  const keep = new Set();
  for (const name of list(drafts, ".html")) {
    const body = fs.readFileSync(path.join(drafts, name), "utf8");
    const file = sealedName(name, key);
    const bytes = encrypt(name, body, key);
    if (decrypt(bytes, key).body !== body) throw new Error("A sealed draft did not read back");
    fs.writeFileSync(path.join(sealed, file), bytes);
    keep.add(file);
  }
  for (const file of list(sealed, ".enc")) if (!keep.has(file)) fs.unlinkSync(path.join(sealed, file));
  return keep.size;
}

function activate() {
  const { keyFile } = dirs(ROOT);
  const run = (command, args, options = {}) => execFileSync(command, args, { cwd: ROOT, stdio: ["pipe", "inherit", "inherit"], ...options });
  fs.mkdirSync(path.dirname(keyFile), { recursive: true });
  if (!fs.existsSync(keyFile)) fs.writeFileSync(keyFile, `${randomBytes(32).toString("hex")}\n`, { mode: 0o600 });
  run("gh", ["secret", "set", "VOA_DRAFT_KEY", "--repo", "Lordshrrred/VibrationofAwesome"], { input: readKey(ROOT, {}) });
  const count = seal(ROOT, readKey(ROOT, {}));
  const ignore = path.join(ROOT, ".gitignore");
  if (!fs.readFileSync(ignore, "utf8").includes("static/blog/boom/drafts/")) {
    fs.appendFileSync(ignore, "\n# Unpublished drafts live encrypted in static/blog/boom/sealed/\nstatic/blog/boom/drafts/\n");
  }
  run("git", ["rm", "-r", "--cached", "--ignore-unmatch", "--quiet", "static/blog/boom/drafts"]);
  run("git", ["add", ".gitignore", "static/blog/boom/sealed"]);
  run("git", ["commit", "-m", "Keep unpublished drafts encrypted"]);
  run("git", ["pull", "--rebase"]);
  run("git", ["push"]);
  console.log(`Sealed ${count} draft(s). The key is in private/draft.key on this Mac: keep a copy somewhere safe.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const command = process.argv[2];
  if (command === "open") console.log(`[drafts] opened ${open()} sealed draft(s)`);
  else if (command === "seal") console.log(`[drafts] sealed ${seal()} draft(s)`);
  else if (command === "activate") activate();
  else {
    console.error("Usage: node scripts/drafts-vault.js open|seal|activate");
    process.exitCode = 1;
  }
}
