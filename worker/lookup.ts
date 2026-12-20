import { callsignCandidates } from './airlines.ts'
import { findFlight } from './adsblol.ts'
import { deriveAll, deriveTrip, isBackwards, pickLeg } from './derive.ts'
import { resolveRoute } from './adsbdb.ts'
import { findAirport } from './airports.ts'
import type { FlightResponse, FlightRoute } from './types.ts'

// what a lookup gives back: the HTTP status and the JSON body, without a Response around it.
// A 200 always carries a flight, so after `if (result.status === 200)` TypeScript knows body is a FlightResponse
export type Lookup =
    | { status: 200, body: FlightResponse }
    | { status: 400 | 404 | 502, body: { error: string, route?: FlightRoute } }

// one flight number (+ optional typed airports) -> where the plane is, its route and trip.
// Used by GET /api/flight (the page) and GET /api/card (the ESP32).
export async function lookupFlight(callsign: string | undefined, from?: string, to?: string): Promise<Lookup> {
    if (!callsign) return { status: 400, body: {error: "missing callsign parameter"} }
    const candidates = callsignCandidates(callsign)
    if (candidates.length === 0) return { status: 400, body: {error: "missing callsign parameter"} }

    const origin = from ? findAirport(from) : undefined
    if (from && !origin) return { status: 400, body: {error: "unknown airport: " + from} }

    const destination = to ? findAirport(to) : undefined
    if (to && !destination) return { status: 400, body: {error: "unknown airport: " + to} }

    try {
        let route = await resolveRoute(candidates[0], origin, destination)

        const userAircraft = await findFlight(candidates)
        if (!userAircraft) {
            return { status: 404, body: {error: "aircraft not found", route: route ?? undefined} }
        }

        if (route?.stops) {
            route = { ...route, ...pickLeg(userAircraft, route.stops) }
        }

        if (route?.source === "lookup" && isBackwards(userAircraft, route)) {
            route = { ...route, origin: route.destination, destination: route.origin }
        }

        const derived = {...deriveAll(userAircraft), trip: deriveTrip(userAircraft, route)}
        const body: FlightResponse = {...userAircraft, derived, route: route ?? undefined}
        return { status: 200, body }

    } catch (err: unknown) {
        console.error(err)
        return { status: 502, body: {error: "upstream error"} }
    }
}
