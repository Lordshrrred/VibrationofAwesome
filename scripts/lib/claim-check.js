/*
  Holds an automated draft that states something we cannot back up: an invented link, a statistic or study with
  no source, or first-hand testing that never happened. Deterministic and free. Posts built from Matt's own
  rant are exempt for the experience rule, because those words are his.
*/
const OWN = /(^|\.)(vibrationofawesome\.com|lordshrrred\.github\.io)$/i;
const EXPERIENCE = /\bI (tested|tried|built|discovered|use daily|use this|spent \w+ (days|weeks|months|years|hours)|stumbled into|ran|uploaded|compared|measured|found that|made \$|earned \$)|\bI've been using|\b(my workflow|my stack|my clients|my customers|what I use|tools I actually use)\b/i;
const STATISTIC = /\b\d{1,3}(\.\d+)?\s?(%|percent\b)|\bstud(y|ies) (show|shows|found|prove|proves)\b|\bresearch (shows|found|proves)\b/i;

/**
 * The writer sometimes slips in "I use this" despite being told not to, which used to hold the whole draft.
 * Cut just those sentences from ordinary prose, at no cost; the draft still has to pass claimProblems afterwards.
 * Headings, lists and more than three such sentences are left alone, so a draft built on invented experience is held.
 */
export function withoutInventedExperience(markdown, supplied = "") {
  if (supplied) return markdown;
  let cut = 0;
  const cleaned = markdown.split("\n").map((line) => /^\s*([#>|*\-]|\d+\.)/.test(line) ? line
    : line.split(/(?<=[.!?])\s+/).filter((sentence) => !(EXPERIENCE.test(sentence) && ++cut)).join(" ")).join("\n");
  return cut && cut <= 3 ? cleaned : markdown;
}

export function claimProblems(markdown, supplied = "") {
  const found = [];
  for (const url of markdown.match(/https?:\/\/[^\s)"'>\]]+/g) || []) {
    const clean = url.replace(/[.,]+$/, "");
    let host = "";
    try { host = new URL(clean).hostname; } catch { /* reported below */ }
    if (!OWN.test(host) && !supplied.includes(clean)) found.push(`Outside link nobody supplied: ${clean}`);
  }
  const statistic = markdown.match(STATISTIC);
  if (statistic && !supplied.includes(statistic[0])) found.push(`Statistic or study with no supplied source: ${statistic[0]}`);
  const experience = !supplied && markdown.match(EXPERIENCE);
  if (experience) found.push(`Claims first-hand experience: ${experience[0]}`);
  return found;
}
