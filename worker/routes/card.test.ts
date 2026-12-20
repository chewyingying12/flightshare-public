import { describe, expect, it } from "vitest"
import { hereFields, toCard, utcOffsetMin } from "./card.ts"
import { findAirport } from "../airports.ts"
import { formatAgo, pointAlong } from "../position.ts"
import { distanceTwoPoints } from "../derive.ts"
import type { FlightResponse, SavedFlight } from "../types.ts"

const HKG = findAirport("HKG")!
const ANC = findAirport("ANC")!
const at = (time: string) => Date.parse(time)
const MIN = 60 * 1000

// CX90 Hong Kong to Anchorage: leaves 12:00 Hong Kong time, lands 05:00 Anchorage time (10 h)
const cx90: SavedFlight = {
    id: 1, flightNo: "CX90", origin: "HKG", destination: "ANC",
    depAt: "2026-12-20T04:00:00.000Z", arrAt: "2026-12-20T14:00:00.000Z",
}
const noArrival: SavedFlight = { ...cx90, arrAt: null }

// the plane halfway, seen at `seen`, 5 h to go when it was seen
const halfway = pointAlong(HKG, ANC, 0.5)
const found = (seen: number, change: Partial<FlightResponse> = {}): FlightResponse => ({
    hex: "780abc", callsign: "CPA090", lat: halfway.lat, lon: halfway.lon,
    altitude: 37000, groundSpeed: 480, onGround: false, updatedAt: seen,
    derived: { phase: "cruise", trip: { remainingKm: 3000, etaMin: 300 } },
    route: { source: "typed", origin: HKG, destination: ANC },
    ...change,
})

describe("toCard", () => {
    it("is empty when nothing is saved", () => {
        expect(toCard(undefined, null, at("2026-12-20T09:00:00Z"))).toEqual({ state: "none" })
    })

    it("shows the next flight with local times and how long until it leaves", () => {
        expect(toCard(cx90, null, at("2026-12-19T22:40:00Z"))).toEqual({
            state: "next", flightNo: "CX90", from: "HKG", to: "ANC",
            depLocal: "12:00", arrLocal: "05:00", startsIn: "5 h 20 min",
        })
    })

    it("has no mode when there is no signal and no arrival time", () => {
        const card = toCard(noArrival, null, at("2026-12-20T06:00:00Z"))
        expect(card.state).toBe("flying")
        expect(card.mode).toBeUndefined()
        expect(card.progress).toBeUndefined()
        expect(card.arrLocal).toBeUndefined()
    })

    it("is live with altitude, speed in km/h and phase", () => {
        const now = at("2026-12-20T09:00:00Z")
        const card = toCard(cx90, found(now - 10_000), now)
        expect(card).toMatchObject({ state: "flying", mode: "live", progress: 0.5, landsIn: "5 h 0 min",
            altFt: 37000, speedKmh: 889, phase: "cruise" })
        expect(card.kmLeft).toBe(Math.round(distanceTwoPoints(halfway.lat, halfway.lon, ANC.lat, ANC.lon)))
        expect(card.seenAgo).toBeUndefined()
        expect(card.startsIn).toBeUndefined()
    })

    it("is estimated after the feed goes quiet, without altitude or speed", () => {
        const now = at("2026-12-20T09:00:00Z")
        const card = toCard(cx90, found(now - 42 * MIN), now)
        expect(card).toMatchObject({ state: "flying", mode: "estimated", seenAgo: "42 min", landsIn: "4 h 18 min" })
        expect(card.progress).toBeGreaterThan(0.5)
        expect(card.altFt).toBeUndefined()
        expect(card.speedKmh).toBeUndefined()
        expect(card.phase).toBeUndefined()
    })

    it("goes by his times when the feed has nothing", () => {
        const card = toCard(cx90, null, at("2026-12-20T09:00:00Z"))
        expect(card).toMatchObject({ state: "flying", mode: "schedule", progress: 0.5, landsIn: "5 h 0 min" })
        expect(card.seenAgo).toBeUndefined()
    })

    it("counts as flying from an hour before departure, still saying when it leaves", () => {
        const card = toCard(cx90, null, at("2026-12-20T03:30:00Z"))
        expect(card).toMatchObject({ state: "flying", mode: "schedule", progress: 0, startsIn: "30 min" })
    })

    it("is lost when it can't be estimated: last seen, no landing time", () => {
        const now = at("2026-12-20T09:00:00Z")
        const card = toCard(noArrival, found(now - 42 * MIN, { groundSpeed: undefined }), now)
        expect(card).toMatchObject({ state: "flying", mode: "lost", seenAgo: "42 min" })
        expect(card.landsIn).toBeUndefined()
        expect(card.altFt).toBeUndefined()
    })
})

describe("utcOffsetMin", () => {
    it("knows summer time and places with no summer time", () => {
        expect(utcOffsetMin("Europe/London", at("2026-12-20T15:00:30Z"))).toBe(0)
        expect(utcOffsetMin("Europe/London", at("2026-07-01T15:00:30Z"))).toBe(60)
        expect(utcOffsetMin("Asia/Hong_Kong", at("2026-07-01T15:00:30Z"))).toBe(480)
        expect(utcOffsetMin("America/Anchorage", at("2026-12-20T15:00:30Z"))).toBe(-540)
    })

    it("works across midnight UTC", () => {
        expect(utcOffsetMin("Asia/Hong_Kong", at("2026-12-20T20:00:00Z"))).toBe(480)    // 04:00 the next day there
        expect(utcOffsetMin("America/Anchorage", at("2026-12-20T03:00:00Z"))).toBe(-540) // 18:00 the day before
    })
})

describe("formatAgo", () => {
    it("says minutes, then hours, then days", () => {
        expect(formatAgo(12.4)).toBe("12 min")
        expect(formatAgo(185)).toBe("3 h")
        expect(formatAgo(26 * 60)).toBe("1 day")
        expect(formatAgo(3 * 24 * 60 + 5)).toBe("3 days")
    })
})

describe("hereFields", () => {
    const now = at("2026-12-20T15:00:00Z")

    it("set by hand: city, clock offset and how long ago", () => {
        expect(hereFields({ code: "LHR", source: "manual", setAt: now - 185 * MIN }, now)).toEqual({
            here: "LHR", hereCity: "London", hereUtcOffsetMin: 0, hereSource: "manual", hereSetAgo: "3 h", hereSetOn: "20 Dec",
        })
    })

    it("dates a setting by the calendar there", () => {
        // 20 Dec 23:30 UTC is already 21 Dec in Hong Kong
        const late = at("2026-12-20T23:30:00Z")
        expect(hereFields({ code: "HKG", source: "manual", setAt: late }, late).hereSetOn).toBe("21 Dec")
    })

    it("from his last flight or home base: no 'ago'", () => {
        expect(hereFields({ code: "ANC", source: "flight" }, now)).toEqual({
            here: "ANC", hereCity: "Anchorage", hereUtcOffsetMin: -540, hereSource: "flight",
        })
        expect(hereFields({ code: "HKG", source: "default" }, now)).toEqual({
            here: "HKG", hereCity: "Hong Kong", hereUtcOffsetMin: 480, hereSource: "default",
        })
    })

    it("an airport not in our list: the code as the city, and no clock", () => {
        expect(hereFields({ code: "XYZ", source: "flight" }, now)).toEqual({
            here: "XYZ", hereCity: "XYZ", hereSource: "flight",
        })
    })
})
