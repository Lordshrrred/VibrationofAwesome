/*
  Holds an automated draft that states something we cannot back up: an invented link, a statistic or study with
  no source, or first-hand testing that never happened. Deterministic and free. Posts built from Matt's own
  rant are exempt for the experience rule, because those words are his.
*/
const OWN = /(^|\.)(vibrationofawesome\.com|lordshrrred\.github\.io)$/i;
const EXPERIENCE = /\bI (tested|tried|built|discovered|use daily|use this|spent \w+ (days|weeks|months|years|hours)|stumbled into|ran|uploaded|compared|measured|found that|made \$|earned \$)|\bI've been using|\b(my workflow|my stack|my clients|my customers|what I use|tools I actually use)\b/i;
const STATISTIC = /\b\d{1,3}(\.\d+)?\s?(%|percent\b)|\bstud(y|ies) (show|shows|found|prove|proves)\b|\bresearch (shows|found|proves)\b/i;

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
