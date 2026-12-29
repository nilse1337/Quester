// "Sync quests": work out which quests a character has finished from its level, job and quest log.
// Pure functions, so they can be tested in Node: scripts/test-inventory.mjs

// job -> class used by the job requirement of quests
export const JOBS = {
  Beginner: "Beginner",
  Warrior: "Warrior", Fighter: "Warrior", Page: "Warrior", Spearman: "Warrior",
  Magician: "Magician", "Wizard (Fire/Poison)": "Magician", "Wizard (Ice/Lightning)": "Magician", Cleric: "Magician",
  Bowman: "Bowman", Hunter: "Bowman", Crossbowman: "Bowman",
  Thief: "Thief", Assassin: "Thief", Bandit: "Thief",
};

const REPEATS = ["daily", "weekly", "repeatable", "event"];
// Daily, weekly and event quests come back or were never offered, so they are never assumed done.
export const isRecurring = (q) => q.flags.some((f) => REPEATS.includes(f));
// Quests that only show up in the game after something Quester can't see, so they are never assumed done either:
// "Mar" the Fairy and the Water of Life needs a pet that has turned back into a doll.
export const HIDDEN = ["80000"];
// Everyone starts as a Beginner, so Beginner quests are for every job.
export const forJob = (q, job) => !q.jobs.length || q.jobs.includes("Beginner") || q.jobs.includes(JOBS[job]);

// Map id -> {n, of}: which step of its chain a quest is. The game shows only the name of the chain.
export function stepsOf(quests) {
  const chains = new Map();
  for (const q of quests) if (q.chain) chains.set(q.chain, [...(chains.get(q.chain) || []), q.id]);
  return new Map([...chains.values()].filter((l) => l.length > 1).flatMap((l) => l.map((id, i) => [id, { n: i + 1, of: l.length }])));
}

// Returns Map id -> status:
//   "log"       in the quest log
//   "complete"  up to the level and not in the log
//   "level"     above the level: still open
//   "chain"     can't be finished yet, because a quest before it is still open
//   "recurring" / "hidden" / "job"   daily, weekly, event / see HIDDEN / for another job: left as it is
export function inventory(quests, { level, job, log }) {
  const byId = new Map(quests.map((q) => [q.id, q]));
  const inLog = new Set(log);
  // A quest in the log proves that every quest before it is finished.
  const proven = new Set();
  const back = (id) => {
    for (const p of byId.get(id)?.pre || [])
      if (byId.has(p) && !proven.has(p)) {
        proven.add(p);
        back(p);
      }
  };
  for (const id of inLog) back(id);

  const out = new Map();
  const visit = (q) => {
    if (out.has(q.id)) return out.get(q.id);
    let s;
    if (inLog.has(q.id)) s = "log";
    else if (isRecurring(q)) s = "recurring";
    else if (HIDDEN.includes(q.id)) s = "hidden";
    else if (!forJob(q, job)) s = "job";
    else if (proven.has(q.id)) s = "complete";
    else if (q.lv > level) s = "level";
    if (s) {
      out.set(q.id, s);
      return s;
    }
    out.set(q.id, "complete"); // guards against loops in the data
    const open = q.pre.some((p) => byId.has(p) && !["complete", "recurring"].includes(visit(byId.get(p))));
    out.set(q.id, open ? "chain" : "complete");
    return out.get(q.id);
  };
  for (const q of quests) visit(q);
  return out;
}

const JOB_WORDS = [
  [/\b(?:fire[^a-z]{0,3}pois\w*|f\s*\/\s*p)\b/i, "Wizard (Fire/Poison)"],
  [/\b(?:ice[^a-z]{0,3}light\w*|i\s*\/\s*l)\b/i, "Wizard (Ice/Lightning)"],
  ...Object.keys(JOBS).filter((j) => !j.includes("(")).map((j) => [new RegExp(`\\b${j}\\b`, "i"), j]),
];
const LEVEL = /\b(?:lv|lvl|level)\b\s*[.:]?\s*(\d{1,3})\b/i;

// Level and job from the text of the character's stat window: {job, level}, each null if not found.
// The quest log shows levels and job names too, so a job only counts on a line of its own
// (or after "Job"), and a level only counts close to that job.
export function readCharacter(text) {
  const lines = String(text || "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const hit = JOB_WORDS.find(([re]) => re.test(lines[i]));
    if (!hit) continue;
    const rest = lines[i].replace(hit[0], " ").replace(LEVEL, " ").replace(/\b(?:job|class|wizard)\b/gi, " ").replace(/[^a-z0-9]/gi, "");
    if (!/\b(?:job|class)\b/i.test(lines[i]) && rest.length > 2) continue;
    let level = null;
    for (const j of [i, i - 1, i + 1, i - 2, i + 2, i - 3, i + 3]) {
      const n = Number(LEVEL.exec(lines[j] || "")?.[1]);
      if (n >= 1 && n <= 200) {
        level = n;
        break;
      }
    }
    return { job: hit[1], level };
  }
  return { job: null, level: null };
}
