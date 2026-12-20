import { Hono } from 'hono'
import { findAirport } from '../airports.ts'
import { distanceTwoPoints } from '../derive.ts'
import { latestPlace, listFlights } from '../flights.ts'
import { lookupFlight } from '../lookup.ts'
import { bestPosition, formatAgo, formatMinutes, formatWait, isCurrent, isSameFlight, minutesLeft, pickFlight, progressOf, toLocal, whereIs, type Position, type Whereabouts } from '../position.ts'
import type { FlightResponse, SavedFlight } from '../types.ts'
import { personName, type PersonEnv } from '../person.ts'

// what the ESP32 board gets: small, flat, every number rounded and every text ready to print
export interface Card {
    state: "flying" | "next" | "none"
    mode?: Position["mode"]     // only when flying and we know where the plane is
    flightNo?: string
    from?: string
    to?: string
    depLocal?: string           // "23:55", airport local time
    arrLocal?: string
    progress?: number           // 0 to 1, two decimals
    kmLeft?: number
    landsIn?: string            // "3 h 42 min"
    altFt?: number              // altitude, speed and phase only when live
    speedKmh?: number
    phase?: string
    seenAgo?: string            // only when estimated or lost
    startsIn?: string           // before departure
    here?: string               // where he is between flights (state "next" or "none"): airport code, "LHR"
    hereCity?: string           // "London", for the clock
    hereUtcOffsetMin?: number   // that clock is this many minutes ahead of UTC right now: 0, 60, 480, -540
    hereSource?: Whereabouts["source"]
    hereSetAgo?: string         // only when set by hand: "3 h"
    hereSetOn?: string          // only when set by hand: "3 Jan", the date there
    name?: string               // who is travelling, shown on the board; from PERSON_NAME
}

// UTC time -> "23:55" on the clocks at that airport
function clock(utcTime: string, timeZone?: string): string {
    return toLocal(utcTime, timeZone).slice(11)
}

// the saved flight + what the feed says (or null) -> the card. No network, so it can be tested
export function toCard(saved: SavedFlight | undefined, flight: FlightResponse | null, now: number): Card {
    // 1. nothing saved that is current or still to come
    if (!saved) return { state: "none" }

    const origin = findAirport(saved.origin)
    const destination = findAirport(saved.destination)
    const toDeparture = (Date.parse(saved.depAt) - now) / 60000         // minutes, negative once he has left
    const basics = {
        flightNo: saved.flightNo,
        from: saved.origin,
        to: saved.destination,
        depLocal: clock(saved.depAt, origin?.tz),
        arrLocal: saved.arrAt ? clock(saved.arrAt, destination?.tz) : undefined,
        startsIn: toDeparture > 0 ? formatWait(toDeparture) : undefined,
    }

    // 2. the next flight, more than an hour away
    if (!isCurrent(saved, now)) return { state: "next", ...basics }

    // 3. flying, but no signal and no arrival time: nothing to place the plane with
    const position = bestPosition(flight, saved, now)
    if (!position) return { state: "flying", ...basics }

    // 4. flying, and we know (or can estimate) where he is
    const card: Card = { state: "flying", mode: position.mode, ...basics }

    if (origin && destination) {
        card.progress = Math.round(progressOf(position, origin, destination) * 100) / 100
    }
    if (destination) {
        card.kmLeft = Math.round(distanceTwoPoints(position.lat, position.lon, destination.lat, destination.lon))
    }

    if (position.mode === "schedule" && saved.arrAt) {
        card.landsIn = formatMinutes(Math.max((Date.parse(saved.arrAt) - now) / 60000, 0))
    } else if (flight && position.mode !== "lost") {
        const left = minutesLeft(flight, now)
        if (left !== undefined) card.landsIn = formatMinutes(left)
    }

    if (flight && position.mode === "live") {
        card.altFt = flight.altitude
        if (flight.groundSpeed !== undefined) card.speedKmh = Math.round(flight.groundSpeed * 1.852)   // knots -> km/h
        card.phase = flight.derived.phase
    }
    if (flight && (position.mode === "estimated" || position.mode === "lost") && flight.updatedAt > 0) {
        card.seenAgo = formatMinutes((now - flight.updatedAt) / 60000)
    }

    return card
}

// how many minutes a clock in that time zone is ahead of UTC at this moment (summer time included)
export function utcOffsetMin(timeZone: string, now: number): number {
    const minute = now - now % 60000                                    // toLocal drops the seconds, so drop them here too
    const local = toLocal(new Date(minute).toISOString(), timeZone)     // "2026-12-20T15:00"
    return (Date.parse(local + "Z") - minute) / 60000
}

// where he is -> the here... fields of the card
export function hereFields(where: Whereabouts, now: number): Partial<Card> {
    const airport = findAirport(where.code)
    const fields: Partial<Card> = {
        here: where.code,
        hereCity: airport?.city ?? where.code,
        hereSource: where.source,
    }
    if (airport?.tz) fields.hereUtcOffsetMin = utcOffsetMin(airport.tz, now)
    if (where.source === "manual" && where.setAt !== undefined) {
        fields.hereSetAgo = formatAgo((now - where.setAt) / 60000)
        fields.hereSetOn = new Date(where.setAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: airport?.tz })
    }
    return fields
}

const card = new Hono<{ Bindings: Env & PersonEnv }>()

// GET /api/card: his current or next flight, for the desk screen
card.get("/", async (c) => {
    const now = Date.now()
    const flights = await listFlights(c.env.DB)
    const saved = pickFlight(flights, now)

    let flight: FlightResponse | null = null
    if (saved && isCurrent(saved, now)) {
        const result = await lookupFlight(saved.flightNo, saved.origin, saved.destination)
        // a plane seen on the same number last time he flew it is not this flight
        if (result.status === 200 && isSameFlight(result.body, saved)) flight = result.body
    }

    const shown = toCard(saved, flight, now)
    // on the ground: also say where he is, for the clock on the board
    if (shown.state !== "flying") {
        Object.assign(shown, hereFields(whereIs(flights, await latestPlace(c.env.DB), now), now))
    }
    shown.name = personName(c.env)
    return c.json(shown)
})

export default card
