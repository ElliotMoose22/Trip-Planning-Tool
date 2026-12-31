# Trip Planning Tool ✈️

Planning tool for Elliot's part of our 2027 trip, **June 6 – July 12**: Japan → Thailand → Indonesia →
Vietnam, then home to Toronto (Cat carries on to Greece and Croatia). Change the window in `trip.yaml`.

**Our Google Sheet is the plan**, in two tabs:

- **Places**: every stop with its country, priority (Must / Want / Maybe), min–max nights, fixed
  dates, and the planned Arrive / Leave. Countries go in order: Japan → Thailand → Indonesia → Vietnam.
- **Legs**: every bookable trip (flight, train, bus, ferry, car) with its mode, date or search window
  (Earliest / Latest), status (Idea → Planned → Booked), price and booking ref.

Rows are colour-coded by country to match the calendar. Every Sunday the tool reads the latest version of the sheet,
prices every flight and hotel in it, and writes a report that says:

- **BUY / WATCH / WAIT** for each flight and stay, with price history
- **Cheaper swaps**: the same flight a day or two earlier or later, or from a nearby airport
- **Things to fix in the sheet**: flights in the calendar but not the flights tab, days where the
  calendar has you in a different city from where the flight leaves, vague stops ("THAILAND"), notes
  that don't match where you'll be
- **Option A vs B** when the flights tab lists an alternative (the "OR" table)

**The Legs tab is the weekly tracker.** Every Sunday the tool fills in each unbooked flight's Price,
Length and Flight no. with the best current price for that date and route (searching its Earliest /
Latest window), and writes a Notes line: BUY / WATCH / WAIT, the change since last week, and up to two
better options. It also writes each stop's checks into the Places tab's Notes column (nights outside
your range, a Must without dates, gaps or overlaps, a move with no leg).
It never changes Date / Depart / Arrive (to take a suggestion, edit the row yourself, and the next
run tracks the new flight), and it leaves Booked rows alone. Demo prices are never written to the sheet.

Dates and cities are treated loosely: anything the sheet doesn't spell out is filled in with a best
guess, marked *assumed*, and listed so you can fix it in the sheet.

**Also:** a 3D globe of the route ([live map](https://elliotmoose22.github.io/Trip-Planning-Tool/)) and an Instagram reels inbox (below).

## Status (Dec 30, 2026)

| Piece | Where | State |
|---|---|---|
| Sheet as the plan | SUMMER TRIP sheet: **Places**, **Legs**, **Recommendations**, **Reels**, **Ideas** tabs | Working. Your notes go in "Notes (yours)"; the tool writes only in "Trip tool says (weekly)". |
| Weekly price check | `weekly-report.yml`, Sundays ~8am Toronto | Working with real prices |
| Reels inbox | trip Instagram account → Apps Script in the sheet (`instagram/Code.gs`) → Reels tab | Working, one row per reel |
| Nightly reel placement | `daily-reels.yml`, after midnight Toronto (GitHub often starts it hours late) | Working |
| Shared map | [GitHub Pages map](https://elliotmoose22.github.io/Trip-Planning-Tool/) | Globe, 3D street map, trip timeline, reels, to-do list |
| Live dashboard | [claude.ai dashboard](https://claude.ai/artifact/E3RwsDk8yCQNBTz4Pdi53U) | Reads the sheet live; globe only |

**Next ideas:** a Sunday "what changed" message to your phone or inbox · auto-reply from the trip Instagram account
(needs the saved token as an Apps Script property called `IG_TOKEN`, never in the repo) · day-by-day plans from the
reels · where to stay, based on where the reels cluster.

### Good to know
- **"Publish route map" emails.** GitHub sometimes can't find the upload it was just given, or has a short Pages outage.
  Publishing now tries three times, and only runs when the map data changed. If you still get an email, all
  three tries failed: check [githubstatus.com](https://www.githubstatus.com), then re-run it from the Actions tab.
- **Reels must be sent 1:1** to the trip account; Instagram's API doesn't deliver group chats. The Meta app stays in
  **Development mode**, and every sender must be an Instagram Tester. New senders can land in **Requests**: accept them.
- **A reel that can't be placed is tried once.** Its Status says so. Type (or correct) its Place and it's tried again that night.
- **Claude sees the caption and up to 4 frames**, not the whole video or the audio. Instagram sometimes blocks the video; then only the cover is used.
- **Day trip = 2.5 hrs each way** (~115 km straight line), a rough estimate that ignores ferries and mountains.

## Setup (GitHub secrets)

**Settings → Secrets and variables → Actions → New repository secret**

| Secret | What |
|---|---|
| `TRIP_SHEET_URL` | The Google Sheet link. The sheet must be shared as *Anyone with the link → Viewer*. |
| `SERPAPI_KEY` | From [serpapi.com](https://serpapi.com), for real Google Flights / Hotels prices. Without it you get demo prices. |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Lets the job write prices into your table. See below. |
| `CLAUDE_CODE_OAUTH_TOKEN` | Optional. From `claude setup-token`; lets the reels job read captions on your Claude plan. |

### Letting the weekly job edit the sheet

1. Go to [console.cloud.google.com](https://console.cloud.google.com), create a project (any name).
2. **APIs & Services → Library → Google Sheets API → Enable.**
3. **IAM & Admin → Service Accounts → Create service account** (any name, no roles needed).
4. Open it → **Keys → Add key → Create new key → JSON**. A `.json` file downloads.
5. In the Google Sheet: **Share** → paste the service account's email (`…@….iam.gserviceaccount.com`)
   → **Editor**.
6. In GitHub, add a secret `GOOGLE_SERVICE_ACCOUNT_JSON` and paste the whole contents of the JSON file.
   Then delete the file from your computer.

Then **Actions → Weekly price report → Run workflow** to run it now. After that it runs every Sunday
morning and saves `reports/latest.html` (the report) and `reports/plan.json` (data for the globe).

## Instagram reels → trip ideas

DM reels to the trip Instagram account and send a rating (1–10) after each one. An Apps Script in the
sheet (`instagram/Code.gs`) adds each reel to the **Reels** tab. Every night at midnight `daily-reels.yml` runs
`python -m triptool reels`, which:

0. **watches the reel**: downloads it and takes 4 frames (or just its cover image when Instagram blocks the
   download); the first frame becomes the photo on the map card,
1. reads the caption **and the frames** with Claude to work out every place it shows or names, plus a one-line
   **About** for the map card (or uses the places you sent after the
   rating, like `8 Kamakura, Enoshima`); a reel with several places stays **one row** (main place in Place,
   the rest in **Other spots**) but every spot gets its own pin on the map,
2. finds it on the map and grabs a photo from Wikipedia,
3. sorts it against your stops: **green** = day trip (≤ 2.5 hrs, about 115 km) from a stop,
   **yellow** = needs a night (on the way between two stops, or a short overnight from one),
   **red** = off the route,
4. lists it under its country and stop in the **Ideas** tab, and adds an *Idea* recommendation when a
   yellow reel deserves a night in between (e.g. Hua Hin between Bangkok and Phuket).

On the shared map, the **Reels** tab shows every reel as a photo, best rated first; filter by day trip / needs a night / off the
route, and click one to fly to its spot. Crowded reels become a count bubble. City level is a **3D street map** (MapLibre +
OpenFreeMap; right-drag or two fingers to rotate, **2D/3D** to flatten), with a flat street map as the fallback.
The claude.ai dashboard stays at globe level. Setup: [instagram/SETUP.md](instagram/SETUP.md).
Change the day-trip limit with `reels: daytrip_hours` in `trip.yaml`.

## How the sheet is read

- **Places + Legs tabs** (preferred): read as-is. If they're missing, the tool falls back to:
- **Calendar tab**: weekly blocks. A row of dates, then *where you are* ("JAPAN - TOKYO",
  "THAILAND to INDONESIA"), then notes. City names in the notes count too ("Fukuoka to Kagoshima"
  = you end the day in Kagoshima). The year comes from which weekday column the dates are in.
- **flights tab**: tables of Date / Depart / Arrive / Cost / Length / Flight Number / Booked. The tool
  uses the one titled "Elliot Flights" (set in `trip.yaml`); if it's missing it falls back to the first
  table. Tick `Booked` to stop tracking a flight.
- New city? Add it to `triptool/places.py` (airports + coordinates).

## Settings

[`trip.yaml`](trip.yaml): how many days of flexibility to search, the weekly search cap (fit it to
your SerpApi plan), hotel budgets by country, and which neighbourhood to look in for each city.

## Run locally

```bash
pip install -r requirements.txt
export TRIP_SHEET_URL="https://docs.google.com/spreadsheets/d/…"
python -m triptool plan     # how the sheet was read + the checks, no searches
python -m triptool demo     # full report with fake prices → reports/demo/latest.html
python -m triptool run      # real thing (needs SERPAPI_KEY)
python -m pytest -q

python -m triptool.site _site && python -m http.server -d _site     # the shared map at http://localhost:8000
```

## Layout

```
triptool/sheet.py       download + read the Google Sheet
triptool/plan.py        nights, stops, legs, checks
triptool/places.py      city → airports + coordinates, nearby alternatives
triptool/recommend.py   what to search each week, and the swaps worth suggesting
triptool/providers.py   prices (demo, SerpApi)
triptool/signals.py     BUY / WATCH / WAIT rules
triptool/report.py      HTML / Markdown report + plan.json
triptool/writeback.py   write prices + notes into your table in the sheet
triptool/reels.py       reels → place, map colour, photo, Ideas tab
triptool/site.py        builds the shared map (photos become small files that load when shown)
site/                   the shared map: js/data.js (plan → timeline), globe.js, city.js, panel.js
.github/save.sh         commit new data and republish, only if something changed
instagram/              Apps Script inbox + setup steps


 ## OVERVIEW + IDEAS

Current set up is using the Google Sheets calendar as a reference to determine flight path and search for best flights and possible alternatives.
Need to find a clear way to determine how Claude can best search for other flights and options, without making the scope too large.
Should create a "key cities" log, that has places that we want included in the trip no matter what. Can also define the amount of time we are willing to schange for each flight, I am thinking +/- two days to give best price reccomendation. Also want it to suggest alternative routes and options of travel, can do this by allowing Claude to pick amongst other travel hubs that are on route, whihc we may not mention in the Google Sheets.

```
