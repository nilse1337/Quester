# Quester

Quest planner for **MapleStory Classic World**. Tick the quests you still want to do and Quester shows:

- **Route** – the order with the fewest map changes. Every quest that needs a monster is accepted before you hunt it, so one hunting trip covers all of them and you never kill the same monsters twice. Quests unlock as you level ("Follow my level"), or you can ignore levels for the shortest possible route.
- **Supplies** – every item and monster the selected quests need, added up, with drop rates and the best maps.
- **Where am I?** – enter your current map to see which monsters there are wanted by quests, and quests you can accept and finish without coming back.
- **Scan game** – share your MapleStory window; Quester reads the quest names from your quest log (OCR with [Tesseract.js](https://tesseract.projectnaptha.com/), in the browser) and records them so you can add them to the route.
- **Sync quests** – already playing? Open your Discord name → **My Profile** → **Sync quests**, enter your level and job pick the shortest tab of your quest log (Available, In Progress or Completed) and tick what is on it (by hand, from screenshots or by sharing the game window), at the step you are on. The window shows one step at a time, with **Next**. **Show me how** opens a tutorial for all three ways (`assets/tutorial.js`). What is done and what is open is worked out from the tabs you did, the order of the quests and your level (`assets/inventory.js`). While sharing, a pop-up stays on top of the game (`assets/popup.js`, Chrome and Edge): how many quests are recorded, the last one, and which step you are on. With only In Progress, every other quest up to your level is marked as done; quests above your level, quests that follow one in your log, daily/weekly/event quests and quests for other jobs are not. **Reset ticks** starts over when the wrong quest log tab was read.
- **First time** – a welcome, shown once, (as on damagecheck.it) leads straight to logging in with Discord and **Sync quests**. Until you have synced, the header has a glowing **Get started!**; after that the same button is **Sync quests**.
- **Damage Check character** – after logging in with Discord, Quester takes your character over from [damagecheck.it](https://damagecheck.it): level and job are filled in, and **My Profile** shows its picture, stats and equipment. With several characters you pick which one Quester follows.
- **Character block** – on top of Pick quests, when there is a character: the block of damagecheck.it with your border, guild, medals and gear score (`assets/dchead.js`, that site in a frame). A click in it goes to Damage Check.
- **Feedback** – the button on the left asks which part of the website it is about and what the problem is. It is kept with the damagecheck.it login Worker and read in its admin panel under **Requests → Quester**.
- **Map cards** – hover any map name for its picture, the way there from the nearest town and the NPCs along the way. Click it for the map window of damagecheck.it: the whole map with your NPC lit up, the connected maps around it, the monsters and their spawns, the NPCs, and the EXP and mesos per hour.

Tick several quests and press **Mark done** in the bottom bar to finish them all at once. Done quests move to **Quests done** at the bottom of the list; undo them one by one under ⚙️ **Settings**.

Quests can be sorted by level, quest name or NPC name and filtered by level, region and type.

The site is static (plain HTML, CSS and JavaScript) and runs at **[damagecheck.it/quester](https://damagecheck.it/quester/)**. That is a copy of `index.html`, `assets/` and `data/` in nilse1337/Mob-Filer (folder `quester/`), refreshed from `main` by its Action **Copy Quester** (`quester.yml`: every 15 minutes, or run it by hand). The old address, nilse1337.github.io/Quester, sends visitors on with their quests and login (`assets/move.js`), so keep GitHub Pages on in this repository.

## Data

Everything is in `data/quester.json`:

| What | Where it comes from |
| --- | --- |
| quests, NPCs and where they stand, maps and portals, monsters | fixed in the file, collected from [MeowDB](https://meowdb.com/msclassic) in December 2026. Nothing downloads them again; change them by hand after a game patch |
| drops | [damagecheck.it](https://damagecheck.it): `drops.json` (which monster drops what) and `mctdrops.json` (kills per drop, from Maple Classic Tracker), on top of the fixed chances in `data/drop-rates.json`. A drop without a known chance is shown without a percentage |
| map window (`data/maps.json`) | taken over from damagecheck.it by `scripts/build-maps.mjs`; run it again when the maps change there. The map pictures and the numbers per hour ([Maple Classic Tracker](https://mapleclassictracker.app)) are loaded from damagecheck.it by the browser. Maps it lacks, such as Ossyria, use Quester's own data |
| item window (`data/items.json`) | stats of the quest rewards, worked out by `scripts/build-items.mjs` from damagecheck.it's own code; run it again when items or quests change |
| side windows (`assets/side.js`) | an item, monster, map or NPC opens damagecheck.it's own window over Quester, through its `../dcwin.js`; what it does not know (`dc` in `data/items.json`, same script) opens in Quester's own window |
| other pictures | [maplestory.io](https://maplestory.io) (Classic World data), loaded by the browser. The maps it lacks, mostly shops and Ossyria, are in `assets/maps/` |

Items that no drop table covers (objects to break, jump quests, crafting, shops) are listed by hand in `assets/gather.js` with the maps to go to. Sources: [Hidden Street](https://www.hidden-street.net/classic) and [henesys.gg](https://henesys.gg).

Free Market prices come from [Cozy Markets](https://cozy.markets) through damagecheck.it: its price Action writes `quest_prices.json` for the names in `quest_price_names.json` (both in nilse1337/Mob-Filer). Without that file Quester simply shows no prices (`assets/prices.js`).

Quests of a region that is not open in the game yet (Ossyria in December 2026) stay in the data but are hidden on the site: see `CLOSED` in `assets/closed.js`.

The GitHub Action in `.github/workflows/update-and-deploy.yml` runs `scripts/build-data.mjs` every day, which only refreshes the drops, commits them when anything changed and deploys the site.

## Discord login

Logging in with Discord keeps your selected quests, done quests, done route steps, scanned quests, level, job and quest log in sync between devices. Without logging in, everything is still saved in the browser.

It runs on a small Cloudflare Worker in `worker/` (the same idea as on damagecheck.it): Discord OAuth plus Workers KV storage. `.github/workflows/deploy-worker.yml` deploys it whenever `worker/` changes, and it creates the KV namespace the first time.

Everything is stored under the user's Discord id. The damagecheck.it admin panel has a **Quester** tab that lists these accounts and the quests each one finished: it calls `/admin/users` and `/admin/user?id=` with its own admin login, which this Worker checks at damagecheck-auth's `/me` (`DC_AUTH_URL`, `ADMIN_ORIGINS` in `worker/wrangler.toml`).

The damagecheck.it character is read by the browser straight from `damagecheck-auth` (`assets/damagecheck.js`): Quester's login is followed by damagecheck's own login with the same Discord account, which sends its token back as `#dcauth=`. Quester only reads `/me` and `/data` there. `damagecheck-auth` must therefore allow the site Quester runs on; `https://damagecheck.it` is.

One-time setup:

1. **Discord:** in the [Developer Portal](https://discord.com/developers/applications), create an application (or reuse one). Under **OAuth2**, add the redirect `https://quester-auth.<your-subdomain>.workers.dev/callback`. Copy the **Client ID** and **Client Secret**.
2. **Cloudflare:** create an API token with the template **Edit Cloudflare Workers** and note your **Account ID**.
3. **GitHub:** under **Settings → Secrets and variables → Actions**, add `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DISCORD_CLIENT_ID` and `DISCORD_CLIENT_SECRET`, then run **Actions → Deploy login worker**.

The site expects the worker at `https://quester-auth.damagecheck.workers.dev` (`AUTH_URL` in `assets/account.js`). The sites that may log in are listed in `ALLOWED_ORIGINS` in `worker/wrangler.toml`.

## Development

```sh
node scripts/build-data.mjs           # fetch the latest drops from damagecheck.it
node scripts/test-drops.mjs           # checks for the drops and the data file
node scripts/build-maps.mjs ../Damagecheck-test   # take the maps over from a checkout of Damagecheck-test
node scripts/build-items.mjs ../Damagecheck-test  # the same for the stats in the item window
node scripts/test-maps.mjs            # checks for the map window
node scripts/test-items.mjs           # checks for the item window
node scripts/test-planner.mjs         # sanity checks for the route planner
node scripts/test-ocr-match.mjs       # checks for the quest-name matcher of the game scan
node scripts/test-inventory.mjs       # checks for Sync quests
node scripts/test-damagecheck.mjs     # checks for taking the character over from damagecheck.it
node scripts/test-gameui.mjs          # checks for finding the quest window in a screenshot
python3 -m http.server 8765           # then open http://localhost:8765
cd worker && npx wrangler dev --port 8787   # login worker; in the browser console:
                                            # localStorage.setItem("quester.authUrl", "http://localhost:8787")
```

## Setup on GitHub

1. **Settings → Pages → Build and deployment → Source: GitHub Actions.**
2. The site itself: the Action **Copy Quester** in nilse1337/Mob-Filer.

Fan-made tool, not affiliated with Nexon. MapleStory is a trademark of Nexon.
