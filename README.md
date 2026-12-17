# Quester

Quest planner for **MapleStory Classic World**. Tick the quests you still want to do and Quester shows:

- **Route** – the order with the fewest map changes. Every quest that needs a monster is accepted before you hunt it, so one hunting trip covers all of them and you never kill the same monsters twice. Quests unlock as you level ("Follow my level"), or you can ignore levels for the shortest possible route.
- **Supplies** – every item and monster the selected quests need, added up, with drop rates and the best maps.

The site is static (plain HTML, CSS and JavaScript) and runs on GitHub Pages.

## Data

`scripts/build-data.mjs` builds `data/quester.json` from:

| Source | What |
| --- | --- |
| [MeowDB](https://meowdb.com/msclassic) | quests, NPCs and where they stand, maps and portals, monster spawns, drop tables |
| [damagecheck.it](https://damagecheck.it) `drops.json` | confirmed in-game drop rates |
| [maplestory.io](https://maplestory.io) | NPC and item images |

The GitHub Action in `.github/workflows/update-and-deploy.yml` runs the script every day, commits the data when anything changed (for example after a game patch) and deploys the site. To refresh right after a patch, open **Actions → Update data and deploy → Run workflow**.

## Development

```sh
node scripts/build-data.mjs           # fetch fresh data (about 3 minutes)
node scripts/test-planner.mjs         # sanity checks for the route planner
python3 -m http.server 8000           # then open http://localhost:8000
```

## Setup on GitHub

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
2. For your own domain: add it under **Settings → Pages → Custom domain** and point a `CNAME` DNS record to `nilse1337.github.io`.

Fan-made tool, not affiliated with Nexon. MapleStory is a trademark of Nexon.
