import { findAirport } from "./airports.ts"
import { distanceTwoPoints, EARTHRADIUS, toRad } from "./derive.ts"
import type { FlightResponse, NewFlight, SavedFlight } from "./types.ts"

// the flight rules, shared by the page (src/) and the Worker (the ESP32 card)


export interface Point { lat: number, lon: number }


/*
pointAlong: the point part of the way along the shortest path between two places.
fraction is 0 at the start, 1 at the end, 0.25 a quarter of the way.

Formula (great circle interpolation, also called "slerp"):
    angle = distance / earth radius         angle between the two places, seen from the earth's centre (radians)
    a = sin((1 - fraction) * angle) / sin(angle)    how much of "from" to use
    b = sin(fraction * angle) / sin(angle)          how much of "to" to use

    Each place as x, y, z on a ball of radius 1:
        x = cos(lat) * cos(lon)
        y = cos(lat) * sin(lon)
        z = sin(lat)
    Mix them: x = a * x_from + b * x_to, and the same for y and z

    Back to lat and lon:
        lat = atan2(z, sqrt(x^2 + y^2))
        lon = atan2(y, x)
*/
export function pointAlong(from: Point, to: Point, fraction: number): Point {
    const angle = distanceTwoPoints(from.lat, from.lon, to.lat, to.lon) / EARTHRADIUS
    if (angle === 0) return from    // same place, avoids dividing by 0

    const a = Math.sin((1 - fraction) * angle) / Math.sin(angle)
    const b = Math.sin(fraction * angle) / Math.sin(angle)

    const x = a * Math.cos(toRad(from.lat)) * Math.cos(toRad(from.lon)) + b * Math.cos(toRad(to.lat)) * Math.cos(toRad(to.lon))
    const y = a * Math.cos(toRad(from.lat)) * Math.sin(toRad(from.lon)) + b * Math.cos(toRad(to.lat)) * Math.sin(toRad(to.lon))
    const z = a * Math.sin(toRad(from.lat)) + b * Math.sin(toRad(to.lat))

    return {
        lat: Math.atan2(z, Math.hypot(x, y)) * 180 / Math.PI,   // hypot(x, y) = sqrt(x^2 + y^2)
        lon: Math.atan2(y, x) * 180 / Math.PI,                  // * 180 / PI = radians to degrees
    }
}

export const STALE_MS = 3 * 60 * 1000      // 3 minutes

export interface Position extends Point { mode: "live" | "estimated" | "schedule" | "lost" }

export function positionFor(flight: FlightResponse, now: number): Position {
    const { lat, lon, groundSpeed, onGround, updatedAt } = flight
    const destination = flight.route?.destination
    const ageMs = now - updatedAt

    // seen recently: the real position
    if (ageMs < STALE_MS) return { lat, lon, mode: "live" }
    // we can't work it out: where it was last seen
    if (!destination || !groundSpeed || onGround || updatedAt === 0) return { lat, lon, mode: "lost" }

    const hours = ageMs / (60 * 60 * 1000)
    const flownKm = groundSpeed * hours * 1.852      // knots to km/h to km
    const totalKm = distanceTwoPoints(flight.lat, flight.lon, destination.lat, destination.lon)
    const fraction = Math.min(flownKm / totalKm, 1)

    return { ...pointAlong(flight, destination, fraction), mode: "estimated" }
}

// how far along he is: 0 at the start, 1 at the end
export function progressOf(position: Point, origin: Point, destination: Point): number {
    const flown = distanceTwoPoints(origin.lat, origin.lon, position.lat, position.lon)
    const left = distanceTwoPoints(position.lat, position.lon, destination.lat, destination.lon)
    return flown / (flown + left)
}

// when he lands, as a UTC time like the ones in the database
export function landingTime(minutes: number, now: number): string {
    return new Date(now + minutes * 60000).toISOString()
}

// a flight found in the feed -> a flight to save. He is already flying, so it departs now
export function flightToSave(flightNo: string, flight: FlightResponse, now: number): NewFlight | null {
    const origin = flight.route?.origin?.iata
    const destination = flight.route?.destination?.iata
    if (!origin || !destination) return null

    const left = minutesLeft(flight, now)
    return {
        flightNo,
        origin,
        destination,
        depAt: new Date(now).toISOString(),
        arrAt: left ? landingTime(left, now) : null,
    }
}

export function minutesLeft(flight: FlightResponse, now: number): number | undefined {
    const etaMin = flight.derived.trip?.etaMin
    if (etaMin === undefined || flight.onGround) return undefined
    const ageMin = (now - flight.updatedAt)  / 60000                          // ms since it was seen, / 60000
    return Math.max(etaMin - ageMin, 0)                     // time left then, minus the age
}

export function formatMinutes(minutes: number): string {
    const total = Math.round(minutes)
    if (total < 60) return `${total} min`
    return `${Math.floor(total / 60)} h ${total % 60} min`    // 312 -> 5 h 12 min, % works like Python
}

// UTC -> what a clock in that time zone shows: "2026-12-22T03:10". No time zone means this device's.
export function toLocal(utcTime: string, timeZone?: string): string {
    // Sweden writes times as "2026-12-22 03:10:00", almost what we need
    return new Date(utcTime).toLocaleString("sv-SE", { timeZone }).slice(0, 16).replace(" ", "T")
}

// what the form gives us ("2026-12-22", "03:10") -> UTC for the database. No time zone means this device's.
export function toUtc(date: string, time: string, timeZone?: string): string {
    const typed = Date.parse(`${date}T${time.slice(0, 2)}:${time.slice(-2)}Z`)       // as if it was UTC
    if (isNaN(typed)) return ""

    // how far that time zone's clock is ahead of UTC at a moment, in ms
    const ahead = (ms: number) => Date.parse(toLocal(new Date(ms).toISOString(), timeZone) + "Z") - ms
    const guess = typed - ahead(typed)
    return new Date(typed - ahead(guess)).toISOString()      // again, in case the clocks changed in between
}

// UTC from the database -> "Tue 22 Dec, 03:10" in the time zone of whoever is looking
export function formatTime(utcTime: string, timeZone?: string): string {
    return new Date(utcTime).toLocaleString("en-GB", {
        weekday: "short", day: "numeric", month: "short",
        hour: "2-digit", minute: "2-digit", timeZone
    })
}


const HOUR_MS = 60 * 60 * 1000

// when a flight is over: 2 h after arrival, or 16 h after departure if there is no arrival
function flightEnd(flight: SavedFlight): number {
    return flight.arrAt ? Date.parse(flight.arrAt) + 2 * HOUR_MS : Date.parse(flight.depAt) + 16 * HOUR_MS
}

export function isCurrent(flight: SavedFlight, now: number): boolean {
    return now >= Date.parse(flight.depAt) - HOUR_MS && now <= flightEnd(flight)
}

// no signal: where he should be by now, going by his times
export function schedulePosition(saved: SavedFlight, now: number): Position | null {
    const origin = findAirport(saved.origin)
    const destination = findAirport(saved.destination)
    if (!origin || !destination || !saved.arrAt) return null

    const departure = Date.parse(saved.depAt)
    const arrival = Date.parse(saved.arrAt)
    const fraction = Math.min(Math.max((now - departure) / (arrival - departure), 0), 1)
    return { ...pointAlong(origin, destination, fraction), mode: "schedule" }
}

// the best position we have: the feed first, his times when the feed can't help
export function bestPosition(flight: FlightResponse | null, saved: SavedFlight | undefined, now: number): Position | null {
    const seen = flight ? positionFor(flight, now) : null
    const landed = flight?.onGround && (flight.derived.trip?.progress ?? 0) > 0.5
    if (seen && (seen.mode !== "lost" || landed)) return seen
    return (saved && schedulePosition(saved, now)) ?? seen
}

// was this plane seen on this flight, and not the last time he flew the same number?
export function isSameFlight(flight: FlightResponse, saved: SavedFlight): boolean {
    return flight.updatedAt >= Date.parse(saved.depAt) - HOUR_MS
}

export function upcomingFlights(flights: SavedFlight[], now: number): SavedFlight[] {
    return flights.filter(flight => flightEnd(flight) >= now)
}

export function pastFlights(flights: SavedFlight[], now: number): SavedFlight[] {
    const monthAgo = now - 31 * 24 * HOUR_MS
    return flights.filter(flight => flightEnd(flight) < now && flightEnd(flight) >= monthAgo).reverse()
}

// the flight to show: the current one, otherwise the next one. The list is sorted by departure.
export function pickFlight(flights: SavedFlight[], now: number): SavedFlight | undefined {
    const current = flights.filter(flight => isCurrent(flight, now))
    return current.at(-1) ?? flights.find(flight => Date.parse(flight.depAt) > now)
}

// how long until departure: "40 min", "5 h 20 min", "1 day", "3 days"
export function formatWait(minutes: number): string {
    if (minutes < 24 * 60) return formatMinutes(minutes)
    const days = Math.round(minutes / (24 * 60))
    return days === 1 ? "1 day" : `${days} days`
}

// "set 3 h ago": minutes under an hour, hours under a day, days after that
export function formatAgo(minutes: number): string {
    if (minutes < 60) return `${Math.max(Math.round(minutes), 0)} min`
    if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h`
    const days = Math.floor(minutes / (24 * 60))
    return days === 1 ? "1 day" : `${days} days`
}


// ---- where is he between flights? ----

const DAY_MS = 24 * HOUR_MS
export const HOME_BASE = "HKG"
export const WHERE_MAX_AGE_MS = 14 * DAY_MS     // a landing or a manual setting older than this is not trusted

// set by hand on the website: an airport code and when it was set (ms, like Date.now())
export interface ManualPlace { code: string, setAt: number }

export interface Whereabouts {
    code: string                                // airport code, "LHR"
    source: "manual" | "flight" | "default"
    setAt?: number                              // only when manual
}

// when he was on the ground at the other end: the arrival time, or 16 h after departure if we don't have one
function landedAt(flight: SavedFlight): number {
    return flight.arrAt ? Date.parse(flight.arrAt) : Date.parse(flight.depAt) + 16 * HOUR_MS
}

// First match wins: 1. a manual setting made after his last landing, less than 14 days old;
// 2. where his last flight landed, less than 14 days ago; 3. home base. The list is sorted by departure.
export function whereIs(flights: SavedFlight[], manual: ManualPlace | null, now: number): Whereabouts {
    const last = flights.filter(flight => landedAt(flight) <= now).at(-1)
    const lastLanding = last ? landedAt(last) : -Infinity

    if (manual && manual.setAt > lastLanding && now - manual.setAt < WHERE_MAX_AGE_MS) {
        return { code: manual.code, source: "manual", setAt: manual.setAt }
    }
    if (last && now - lastLanding < WHERE_MAX_AGE_MS) {
        return { code: last.destination, source: "flight" }
    }
    return { code: HOME_BASE, source: "default" }
}
