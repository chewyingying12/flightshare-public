import { HOME_BASE, toLocal } from "../worker/position"
import { findAirport, nearestAirport } from "../worker/airports"
import type { SavedFlight } from "../worker/types"

// the airports he uses: home base first, then every airport in his saved flights, at most 6
export function usualAirports(flights: SavedFlight[]): string[] {
    const codes = [HOME_BASE, ...flights.flatMap(flight => [flight.origin, flight.destination])]
    return [...new Set(codes)].slice(0, 6)
}

// what a clock in that time zone shows now: "05:05"
export function clockIn(timeZone: string | undefined, now: number): string {
    return toLocal(new Date(now).toISOString(), timeZone).slice(11, 16)
}

// local time at an airport code ("ANC" -> "05:05"), or "" when we don't know its time zone
export function clockAt(code: string, now: number): string {
    const tz = findAirport(code)?.tz
    return tz ? clockIn(tz, now) : ""
}

// local time at a point on the map (a home), using the nearest airport's time zone
export function clockNear(lat: number, lon: number, now: number): string {
    return clockIn(nearestAirport(lat, lon).tz, now)
}
