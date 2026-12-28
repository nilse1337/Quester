// EXP and mesos per hour that players really get on a map, as in the map window of damagecheck.it
// (mapExpRate / mapMesoRate there). The numbers come from Maple Classic Tracker; damagecheck.it refreshes them daily.
//   { r: { "All" | class: { level in steps of 5: { map id without zeros: [exp/h, players, mesos/h] } } } }   mesos only per class
const URL = "https://damagecheck.it/exprates.json";
const CLASSES = { Warrior: "Warriors", Magician: "Magicians", Bowman: "Bowmen", Thief: "Thieves" };

export const loadRates = () => fetch(URL, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).then((d) => d?.r || null).catch(() => null);

// what: "exp" or "mesos". The level closest to yours that has numbers:
// {lv, far: not your level, own: your class when it is known there, rows: [[label, per hour or null, players, shown]]} or null.
export function mapRate(rates, what, id, level, cls) {
  if (!rates) return null;
  const col = what === "exp" ? 0 : 2, near = Math.round(level / 5) * 5;
  const at = (k, lv) => {
    const x = rates[k]?.[lv]?.[Number(id)];
    return x?.[col] != null ? x : null;
  };
  const levels = [...new Set(Object.values(rates).flatMap((o) => Object.keys(o).map(Number)))].sort((a, b) => Math.abs(a - near) - Math.abs(b - near) || Math.abs(a - level) - Math.abs(b - level));
  for (const lv of levels) {
    const per = Object.keys(CLASSES).map((k) => [k, at(k, lv)]);
    let avg = at("All", lv);
    if (what === "mesos") {
      // no number for all classes together: average them by the number of players
      const known = per.map((p) => p[1]).filter(Boolean), players = known.reduce((t, x) => t + x[1], 0);
      avg = players ? [0, players, Math.round(known.reduce((t, x) => t + x[2] * x[1], 0) / players / 100) * 100] : null;
    }
    const own = Math.abs(lv - near) <= 5 && at(cls, lv) ? cls : null;
    if (!avg && !own) continue;
    return { lv, far: lv !== near, own, rows: [...per.map(([k, x]) => [CLASSES[k], x?.[col] ?? null, x?.[1], k === own]), ["Map average", avg?.[col] ?? null, avg?.[1], !own]] };
  }
  return null;
}
