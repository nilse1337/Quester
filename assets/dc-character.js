// Reads the characters out of what damagecheck.it saves for an account ({S: current character,
// H: {snaps: history, pics}}). Pure functions, so they can be tested in Node: scripts/test-damagecheck.mjs

// damagecheck job -> [its name, the job Quester knows it as (3rd jobs count as their 2nd job)]
const JOB = {
  beginner: ["Beginner"],
  warrior: ["Warrior"], fighter: ["Fighter"], page: ["Page"], spearman: ["Spearman"],
  crusader: ["Crusader", "Fighter"], whiteknight: ["White Knight", "Page"], dragonknight: ["Dragon Knight", "Spearman"],
  magician: ["Magician"], fpwizard: ["Wizard (Fire/Poison)"], ilwizard: ["Wizard (Ice/Lightning)"], cleric: ["Cleric"],
  fpmage: ["Mage (Fire/Poison)", "Wizard (Fire/Poison)"], ilmage: ["Mage (Ice/Lightning)", "Wizard (Ice/Lightning)"], priest: ["Priest", "Cleric"],
  bowman: ["Bowman"], hunter: ["Hunter"], crossbowman: ["Crossbowman"], ranger: ["Ranger", "Hunter"], sniper: ["Sniper", "Crossbowman"],
  thief: ["Thief"], assassin: ["Assassin"], bandit: ["Bandit"], hermit: ["Hermit", "Assassin"], chiefbandit: ["Chief Bandit", "Bandit"],
};
const SLOTS = { weapon: "Weapon", hat: "Hat", overall: "Overall", top: "Top", bottom: "Bottom", gloves: "Gloves", shoes: "Shoes", cape: "Cape", shield: "Shield", earrings: "Earrings" };
const STATS = { str: "STR", dex: "DEX", int: "INT", luk: "LUK", watk: "W.ATK", matk: "M.ATK", acc: "Accuracy", critRate: "Crit rate", critDamage: "Crit damage" };

const num = (v) => (v === null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const level = (v) => (num(v) >= 1 && num(v) <= 200 ? Math.floor(num(v)) : null);
const picture = (s) => (typeof s === "string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(s) ? s : null);
const keyOf = (name) => String(name || "").trim().toLowerCase() || "?";

function character({ name, world, lv, job, fame, pic, exp, st = {}, gear, at }) {
  const [jobName, questJob] = (Object.hasOwn(JOB, job || "") && JOB[job]) || [null];
  return {
    key: keyOf(name),
    name: String(name || "").trim() || "No name",
    world: world ? world[0].toUpperCase() + world.slice(1) : "",
    level: level(lv),
    job: jobName,
    questJob: questJob || jobName,
    fame: num(fame),
    pic: picture(pic),
    exp: num(exp),
    stats: Object.fromEntries(["str", "dex", "int", "luk", "atkMin", "atkMax", "magic", "acc", "critRate", "critDmg"].map((k) => [k, num(st[k])])),
    gear: Object.keys(SLOTS)
      .filter((k) => gear?.[k]?.name)
      .map((k) => ({
        slot: SLOTS[k],
        name: String(gear[k].name),
        plus: num(gear[k].plus) || 0,
        stats: Object.keys(STATS).filter((s) => num(gear[k].st?.[s])).map((s) => `${STATS[s]} ${num(gear[k].st[s])}`).join(", "),
      })),
    at: num(at) || 0,
  };
}

// Every character of the account, the one open on damagecheck.it first.
export function characters(data) {
  const S = data?.S || {}, H = data?.H || {}, c = S.char || {};
  const out = new Map();
  // Without charImported it is the example that everyone starts with, or a random template.
  if (S.charImported) {
    const world = typeof S.cozyWorld === "string" ? S.cozyWorld : "";
    // The level that damagecheck.it follows on ClassicRank can be newer than the last scan.
    const seen = S.crLv?.[`${world || "windia"}/${keyOf(S.charName)}`]?.L;
    const lv = Math.max(level(S.level) || 0, level(Array.isArray(seen) ? seen.at(-1)?.[1] : null) || 0);
    const cur = character({
      name: S.charName, world, lv, job: c.job, fame: S.fame, pic: S.charPic, st: { ...c, acc: S.baseAcc }, gear: S.gear, at: data.t || S.charImported,
      exp: lv === S.level && (!S.expOf || S.expOf === lv) ? S.expPct ?? null : null,
    });
    out.set(cur.key, cur);
  }
  for (const s of [...(H.snaps || [])].filter(Boolean).sort((a, b) => (b.t || 0) - (a.t || 0))) {
    if (!s.name || s.name === "Random template" || out.has(keyOf(s.name))) continue;
    const snap = character({ name: s.name, world: typeof s.world === "string" ? s.world : "", lv: s.lv, job: s.job, fame: s.fame, pic: H.pics?.[s.pic], exp: s.exp?.lv === s.lv ? s.exp.pct ?? null : null, st: s.st || {}, gear: s.gear, at: s.t });
    out.set(snap.key, snap);
  }
  return [...out.values()];
}

// What to take over from the character into the quest profile: {level, job}, only what must change.
// prev = {key, lv, job} from the last time, so a level or job set by hand stays until the
// character itself changes. A level never goes down by itself; picking a character sets it.
export function takeOver(char, prev, mine, picked) {
  const out = {};
  if (char.level && char.level !== mine.level && (picked || (char.level !== prev?.lv && char.level > mine.level))) out.level = char.level;
  if (char.questJob && char.questJob !== mine.job && (picked || !mine.job || char.job !== prev?.job)) out.job = char.questJob;
  return out;
}
