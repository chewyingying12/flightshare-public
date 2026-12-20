import type {Flight} from "./types.ts"

export interface RawAircraft { //format from the api
    hex?: string
    flight?: string
    r?: string
    t?: string
    squawk?: string
    lat?: number
    lon?: number
    gs?: number
    track?: number
    baro_rate?: number
    seen_pos?: number
    alt_baro?: number | "ground"
}

export function toFlight(aircraft: RawAircraft, now:number): Flight | null {
    //if these doesnt exist, cannot ID the flight and cannot plot the plane
    if (aircraft.hex == undefined || aircraft.lat == undefined || aircraft.lon == undefined) {
        return null
    }

    //format callsign
    const callsign = aircraft.flight ? aircraft.flight.trim() : ""

    //format onGround
    const onGround = aircraft.alt_baro === "ground"

    //format altitude
    const altitude = onGround ? 0
                   : typeof aircraft.alt_baro === "number" ? aircraft.alt_baro
                   : 0  //if alt_baro is missing. that is also not on ground nor has a value.

    //format the update time
    const updatedAt = aircraft.seen_pos !== undefined ? now - aircraft.seen_pos * 1000  : 0   //0 means no seen_pos

    return {
        hex: aircraft.hex,
        callsign,
        registration: aircraft.r,
        lat: aircraft.lat,
        lon: aircraft.lon,
        altitude,                   //feet, 0 if ground, used barometric
        groundSpeed: aircraft.gs,   //knots
        heading: aircraft.track,   //degrees
        verticalRate: aircraft.baro_rate,       //feet per min
        onGround,
        aircraftType: aircraft.t,
        squawk: aircraft.squawk,
        updatedAt
    }

}

// where to ask, in order: the second is only used when the first one fails
const FEEDS = [
    "https://opendata.adsb.fi/api/v2/callsign/",
    "https://api.adsb.lol/v2/callsign/",       // only 500 requests a day
]

async function askFeeds(callsign: string): Promise<Response> {
    for (const feed of FEEDS) {
        try {
            const response = await fetch(feed + encodeURIComponent(callsign), {
                headers: {"User-Agent":"flightshare/0.1"}
            })
            if (response.ok) return response
            console.error(feed, response.status)
        } catch (err: unknown) {
            console.error(feed, err)
        }
    }
    throw new Error("no flight feed answered")
}

export async function fetchFlight(icaoCallsign: string): Promise<Flight | null> {
    const response = await askFeeds(icaoCallsign)
    const data = await response.json() as {ac?: RawAircraft[]; now?: number }

    if (!data.ac || data.ac.length === 0) return null

    const chosenAircraft = pickNewest(data.ac)

    if (chosenAircraft === undefined) return null

    return toFlight(chosenAircraft, data.now ?? Date.now())
}

export function pickNewest (aircraft: RawAircraft[]): RawAircraft | undefined {
    if (aircraft.length === 0) return undefined

    const ordered = [...aircraft].sort((a, b) => {
        const ageA = a.seen_pos ?? Number.MAX_SAFE_INTEGER
        const ageB = b.seen_pos ?? Number.MAX_SAFE_INTEGER
        return ageA - ageB
    })

    return ordered.find(a => a.hex !== undefined && a.lat !== undefined && a.lon !== undefined) ?? ordered[0]
}

export async function findFlight(candidates: string[]): Promise<Flight | null> {
    for (const callsign of candidates) {
        const flight = await fetchFlight(callsign)
        if (flight !== null) return flight
    }
    return null
}
