#!/usr/bin/env node
/** Tell Bing and other IndexNow engines about the newest articles. Free, no account; the key file is public by design. */
import fs from "fs";

const HOST = "vibrationofawesome.com";
const KEY = "82953903d58a896026598cc23c4b84b6";
const count = Number(process.argv[2] || 1);
const posts = JSON.parse(fs.readFileSync("static/_data/boom-posts.json", "utf8"));
const urlList = [...posts].sort((a, b) => String(b.date).localeCompare(String(a.date))).slice(0, count)
  .map((post) => new URL(post.url, `https://${HOST}`).href);
const response = await fetch("https://api.indexnow.org/indexnow", {
  method: "POST",
  headers: { "Content-Type": "application/json; charset=utf-8" },
  body: JSON.stringify({ host: HOST, key: KEY, keyLocation: `https://${HOST}/${KEY}.txt`, urlList }),
});
console.log(`IndexNow: HTTP ${response.status} for ${urlList.join(", ")}`);
if (!response.ok) process.exitCode = 1;
