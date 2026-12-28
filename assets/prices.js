// Usual Free Market prices of quest items, from Cozy Markets. Damage Check fetches them four times a day
// (nilse1337/Mob-Filer, scripts/fetch_prices.py) and puts them in quest_prices.json, so no key is needed here.
//   { updated_at, w: { windia: { name: [mesos, sales this week, listings this week, Cozy item id, "s"old | "l"isted] } } }
const URLS = ["https://damagecheck.it/quest_prices.json"];
export const WORLDS = { windia: "Windia", zenith: "Zenith" };

export const priceKey = (name) => String(name).toLowerCase().replace(/[^a-z0-9]/g, "");
// Quest items (4031xxx) cannot be traded, whatever another item with the same name costs.
export const tradeable = (id) => !String(id).startsWith("4031");

export function priceOf(prices, world, id, name) {
  const r = tradeable(id) && prices?.w?.[world]?.[priceKey(name)];
  // Nothing sold this week: only someone's asking price (Apples were listed for 90,000).
  if (!r || !(r[0] > 0) || !(r[1] > 0)) return null;
  const [each, sales, listings, cozyId, basis] = r;
  return {
    each, sales, listings,
    sold: basis === "s",
    url: `https://cozy.markets/items/${encodeURIComponent(cozyId)}${world === "windia" ? "" : `?world=${world}`}`,
  };
}

export async function loadPrices() {
  for (const url of URLS)
    try {
      const res = await fetch(url, { cache: "no-cache" });
      if (!res.ok) continue;
      const d = await res.json();
      if (d?.w) return d;
    } catch {}
  return null;
}
