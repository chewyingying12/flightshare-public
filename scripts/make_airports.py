"""Build worker/airports.json: every airport with scheduled flights, an IATA code and a time zone.

Sources (download both, then run: python scripts/make_airports.py <folder with both files>):
  https://davidmegginson.github.io/ourairports-data/airports.csv   OurAirports, public domain
      -> which airports have scheduled service, their size, name, city, position
  https://raw.githubusercontent.com/mwgg/Airports/master/airports.json   mwgg/Airports, MIT (c) 2014 mwgg
      -> the time zone ("Europe/London")

Output: one row per airport, [iata, icao, name, city, lat, lon, tz], big airports first
(so a search lists Heathrow before a small field). Rows not tuples-of-keys to keep the file small.
"""
import csv
import json
import re
import sys
import unicodedata

SIZE_ORDER = {"large_airport": 0, "medium_airport": 1, "small_airport": 2}

# Time zones the mwgg data gets wrong, found by tests (the clock was right, the zone name was not)
TZ_FIXES = {
    "XSP": "Asia/Singapore",     # Seletar is in Singapore, not Malaysia
}


def ascii_text(text: str) -> str:
    # "Zürich" -> "Zurich": the board's built-in font has no accents
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().strip()


def clean_city(municipality: str, name: str) -> str:
    # "London, Essex" -> "London"; "Dubai(Jebel Ali)" -> "Dubai"; no city -> the airport name
    city = re.split(r"[,(/]", municipality)[0]
    city = ascii_text(city)
    return city or ascii_text(name)


def main(folder: str) -> None:
    with open(folder + "/ourairports.csv", encoding="utf-8") as f:
        ours = list(csv.DictReader(f))
    with open(folder + "/mwgg.json", encoding="utf-8") as f:
        mwgg = json.load(f)
    by_iata = {a["iata"]: a for a in mwgg.values() if a.get("iata")}

    rows = []
    for a in ours:
        iata = a["iata_code"]
        if a["scheduled_service"] != "yes" or not re.fullmatch(r"[A-Z]{3}", iata or ""):
            continue
        match = mwgg.get(a["icao_code"] or a["ident"]) or by_iata.get(iata)
        tz = TZ_FIXES.get(iata) or (match.get("tz") if match else None)
        if not tz:
            continue                     # no time zone: no local times, so leave it out
        rows.append((
            SIZE_ORDER.get(a["type"], 3),
            [iata, a["icao_code"] or "", ascii_text(a["name"]), clean_city(a["municipality"], a["name"]),
             round(float(a["latitude_deg"]), 4), round(float(a["longitude_deg"]), 4), tz],
        ))

    rows.sort(key=lambda row: (row[0], row[1][0]))
    seen = set()
    out = []
    for _, row in rows:
        if row[0] in seen:
            continue
        seen.add(row[0])
        out.append(row)

    with open("worker/airports.json", "w", encoding="utf-8", newline="\n") as f:
        f.write("[\n" + ",\n".join(json.dumps(row, ensure_ascii=True) for row in out) + "\n]\n")
    print(len(out), "airports")


if __name__ == "__main__":
    main(sys.argv[1])
