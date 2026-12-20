import type { Airport, Route, FlightRoute } from "./types.ts"

// One airport, exactly as adsbdb sends it. All optional: we don't control their data.
interface AdsbdbAirport {
    iata_code?: string
    icao_code?: string
    name?: string
    latitude?: number
    longitude?: number
}

// The whole adsbdb reply. response is text for an unknown flight, an object for a known one.
export interface AdsbdbResponse {
    response?: string | { flightroute?: { origin?: AdsbdbAirport, destination?: AdsbdbAirport } }
}

// Converts one raw airport into our Airport shape.
// Returns: Airport, or undefined if the code or position is missing.
function toAirport(raw?: AdsbdbAirport): Airport | undefined {
    // without a code and a position we cannot label it or plot it
    if (raw === undefined || raw.iata_code === undefined || raw.latitude === undefined || raw.longitude === undefined) {
        return undefined
    }

    return {
        iata: raw.iata_code,
        icao: raw.icao_code,
        name: raw.name,
        lat: raw.latitude,
        lon: raw.longitude
    }
}

// Picks the origin and destination out of the adsbdb reply. No network call.
// Returns: Route (one end may be missing), or null if neither end is known.
export function parseRoute(raw: AdsbdbResponse): Route | null {
    const response = raw.response

    // unknown flight: adsbdb sends the text "unknown callsign" instead of an object
    if (response === undefined || typeof response === "string") return null

    const origin = toAirport(response.flightroute?.origin)
    const destination = toAirport(response.flightroute?.destination)

    // one known end is still useful, so only give up when both are missing
    if (origin === undefined && destination === undefined) return null

    return { origin, destination }
}

// Asks adsbdb for a callsign's route, over the network.
// Returns: Route, or null if adsbdb doesn't know the flight. Throws if adsbdb fails.
export async function fetchRoute(callsign: string): Promise<Route | null> {
    const response = await fetch("https://api.adsbdb.com/v0/callsign/" + encodeURIComponent(callsign), {
        headers: { "User-Agent": "flightshare/0.1" }
    })

    if (response.status === 404) return null
    if (!response.ok) throw new Error("adsbdb fetch error " + response.status)

    const data = await response.json() as AdsbdbResponse
    return parseRoute(data)
}

// The whole trip, exactly as adsb.lol's route files send it.
interface StopsResponse {
    _airports?: { iata?: string, icao?: string, name?: string, lat?: number, lon?: number }[]
}

export function parseStops(raw: StopsResponse): Route | null {
    const stops: Airport[] = []
    for (const { iata, icao, name, lat, lon } of raw._airports ?? []) {
        if (iata === undefined || lat === undefined || lon === undefined) return null                            // no iata, lat or lon
        stops.push({ iata, icao, name, lat, lon })
    }
    if (stops.length<2) return null                                // fewer than 2 stops
    return { origin: stops[0], destination: stops[stops.length - 1], stops }
}

export async function fetchStops(callsign: string): Promise<Route | null> {
    try {
        const response = await fetch(`https://vrs-standing-data.adsb.lol/routes/${callsign.slice(0, 2)}/${callsign}.json`)
        if (!response.ok) return null
        return parseStops(await response.json() as StopsResponse)
    } catch (err: unknown) {
        console.error(err)
        return null             // can't reach it, so adsbdb gets a turn
    }
}


export async function getRoute(callsign: string): Promise<Route | null> {

    const cache = caches.default
    const cacheKey = `https://flightshare.internal/trip/${callsign}`        // was /route/
    const cached = await cache.match(cacheKey)

    if (cached) {
        return await cached.json() as Route | null
    }
    const route = await fetchStops(callsign) ?? await fetchRoute(callsign)
    await cache.put(cacheKey, Response.json(route, { headers: { "Cache-Control": "max-age=86400" } }))
    return route
  
}

export async function resolveRoute(callsign: string, origin?: Airport, destination?: Airport): Promise<FlightRoute | null> {
    if (origin || destination) {
        return { origin, destination, source: "typed" }
    }

    try {
        const lookup = await getRoute(callsign)
        if (!lookup) return null
        return { ...lookup, source: "lookup"}
    } catch (err: unknown) {
        console.error(err)
        return null
    }
}