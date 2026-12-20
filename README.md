# flightshare

A live tracker for a pilot or anyone that travels a lot: a web page with a map, and a small desk screen (ESP32) that shows the same flight. Between flights both show where he is, the local time there, and his next flight.

Runs on Cloudflare: one Worker serves the React page and the API, flights are stored in D1, and the whole site sits behind Cloudflare Access: user sign in with an emailed one-time code, and only allowed addresses get in.

<p align="center">
  <img src="esp32/demo.jpg" alt="The ESP32 desk card during a flight: CX257 from HKG to LHR, an amber progress bar, 2721 km left, lands in 4 h 14 min, with London and Singapore clocks along the bottom" width="480">
</p>
<p align="center"><em>The desk card mid-flight. Amber "EST" and "from his schedule": no tracker sees the plane right now,
so the position is estimated from his times.</em></p>

## How it works

```
adsb.lol / adsb.fi (live positions)  ─┐
adsbdb, adsb.lol routes (route info) ─┼─> Worker (Hono, worker/) ──> React page (src/, MapLibre map)
D1 database (flights, whereabouts)   ─┘           │
                                                  └─> GET /api/card ──> ESP32 desk card (esp32/flightcard/)
```

- **Position:** live when a tracker sees the plane; otherwise estimated from the last position or from the scheduled
  times. Estimates are always labelled as estimates (amber "EST", "last seen ...", "Estimated from his times").
- **Where he is between flights** (first match wins): a manual "Where is he now?" setting made after his last landing
  and less than 14 days old; else the airport of his last landing (within 14 days); else home base, marked "not confirmed".
- **No home coordinates** are stored on the device or in the repo; locations are airport-level only.

## Folders

| Folder | What is in it |
|---|---|
| `src/` | React page: map, flight form, airport search, "Where is he now?" box |
| `worker/` | API (Hono): flights, position lookup, where-is rule, airports; tests next to each file |
| `worker/routes/card.ts` | `GET /api/card`: small flat JSON for the ESP32 (all display logic lives here, not on the board) |
| `migrations/` | D1 schema (`0001_init.sql`, `0002_whereabouts.sql`) |
| `scripts/make_airports.py` | Builds `worker/airports.json` (~3,800 airports with time zones) from OurAirports + mwgg/Airports |
| `esp32/flightcard/` | Arduino sketch for the desk card |

## API

| Route | Does |
|---|---|
| `GET /api/flights`, `POST /api/flights`, `PUT/DELETE /api/flights/:id` | List, add, edit, delete flights |
| `GET /api/flight?callsign=&from=&to=` | Where is this flight now (cached 15 s) |
| `GET /api/where`, `PUT /api/where` | Where he is between flights; set it by hand |
| `GET /api/config` | `{ name }`: whose flights these are (`PERSON_NAME`) |
| `GET /api/card` | The desk card's JSON (`state`: `flying` / `next` / `none`, plus flight, progress, `here...` fields and `name`) |

All routes need a Cloudflare Access sign-in (emailed one-time code). `/api/card` also accepts an Access service token
(headers `CF-Access-Client-Id` and `CF-Access-Client-Secret`), which is how the board gets in; that token works on
`/api/card` only. Setup is in [Deploy on Cloudflare](#deploy-on-cloudflare).

## Deploy on Cloudflare

You need a Cloudflare account (the free plan is enough) and Node.js.

1. **Install and sign in:**
   ```
   npm install
   npx wrangler login
   ```
2. **Create the database:** `npx wrangler d1 create flightshare`. Put the `database_id` it prints into
   `wrangler.jsonc` (under `d1_databases`) in place of the one there, then create the tables:
   `npx wrangler d1 migrations apply flightshare --remote`.
3. **Set the traveller's name:** `npx wrangler secret put PERSON_NAME` (without it the page and the card say "Pilot").
4. **Deploy:** `npm run deploy`. It prints the address, `https://flightshare.<your-subdomain>.workers.dev`.
   Until step 5 is done that address is open to anyone, so do step 5 straight away.
5. **Lock it with Cloudflare Access** (Cloudflare dashboard):
   - **The site:** open the Worker (Compute > Workers & Pages > flightshare) > **Domains** tab, and turn on Cloudflare
     Access for the workers.dev address. That creates an Access application covering the Worker's production and
     preview addresses; find it under Zero Trust > Access controls > **Applications**.
   - **Who may sign in:** in that application, under **Policies** create a policy with action **Allow** that includes
     the email addresses that may sign in, and under **Login methods** choose **One-time PIN** (a code is emailed).
   - **The board's token:** Zero Trust > Access controls > **Service credentials** > Service Tokens >
     **Create Service Token**. Choose how long it lasts, and copy the Client ID and Client Secret straight away (the
     secret is shown only once). They go in the board's `secrets.h`.
   - **Let the token into `/api/card` only:** Applications > **Create new application** > Self-hosted. Public hostname:
     subdomain `flightshare`, domain `<your-subdomain>.workers.dev`, path `api/card`. Policies: a new one with action
     **Service Auth** that includes the token, plus your email Allow policy (Add existing policy) so you can still open
     it in a browser. Access uses the most specific path, so the token gets nowhere else.
   - The Worker does not check the Access token itself, so Access must cover every address it answers on.
     `wrangler.jsonc` sets `"preview_urls": false`, so there are no preview addresses to forget.
6. Open the address: you get the Cloudflare sign-in, then the map.

Later deploys are just `npm run deploy`; run the migrations command again when a new file appears in `migrations/`.

**Make it yours:** the home base (shown when nothing better is known) is `HOME_BASE` in `worker/position.ts`; the
default homes on the map are `HOMES` in `src/home.ts`; the board's two fixed clocks (London and Singapore) are at
the top of `flightcard.ino`.

## Develop

```
npm run dev        # local page + Worker, with a local D1 database
npm test           # vitest
npm run lint
```

First time: create the local tables with `npx wrangler d1 migrations apply flightshare` (no `--remote`), and put
`PERSON_NAME=...` in `.dev.vars` (git-ignored). Local runs have no Access sign-in.

## ESP32 desk card

Board: Waveshare ESP32-S3 2-inch LCD (ST7789, 240x320), used in landscape.

1. **Arduino IDE settings** (they reset when you change board, so check them):
   Board **ESP32S3 Dev Module** (not "Octal (WROOM2)": it uploads but never boots), USB CDC On Boot **Enabled**,
   Flash Mode **QIO 80MHz**, Flash Size **16MB**, PSRAM **OPI PSRAM**.
2. **Libraries:** Arduino_GFX_Library, ArduinoJson (v7).
3. **Secrets:** copy `secrets.example.h` to `secrets.h` (git-ignored) and fill in the Wi-Fi network, the optional
   phone hotspot (2.4 GHz only), your Worker's `/api/card` address and the Access service token. Never commit `secrets.h`.
4. **Upload:** hold BOOT, tap RST, release; Upload; press RST when it says `Hard resetting via RTS pin...`.

On the card: polls every 60 s while flying and every 10 min otherwise; redraws only when something changes; on failure
it keeps the last card with a grey "Offline since ..." line. Hold BOOT 1 s for test mode (BOOT then cycles fake cards);
hold 3 s for the next colour theme (saved in flash). The server certificate is checked against the Let's Encrypt
roots in `root_cas.h`.

**Service tokens expire** (you pick how long when you create one). After that the board can no longer fetch the card
and shows "Offline since ...". Create a new token (or refresh the old one) in Zero Trust > Access > Service credentials,
put the new values in `secrets.h` and re-flash the board.

## Data sources

Live positions: [adsb.lol](https://adsb.lol) and [adsb.fi](https://adsb.fi). Routes: [adsbdb](https://www.adsbdb.com)
and adsb.lol route data. Airports: [OurAirports](https://ourairports.com/data/) (public domain) and
[mwgg/Airports](https://github.com/mwgg/Airports) (MIT, time zones).
