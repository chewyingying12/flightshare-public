import { describe, expect, it } from "vitest"
import { clockAt, clockNear, usualAirports } from "./where"
import type { SavedFlight } from "../worker/types"

const flight = (origin: string, destination: string): SavedFlight => ({
    id: 1, flightNo: "CX1", origin, destination, depAt: "2026-12-20T04:00:00.000Z", arrAt: null,
})

describe("usualAirports", () => {
    it("is just home base with no flights", () => {
        expect(usualAirports([])).toEqual(["HKG"])
    })
    it("puts home base first and lists each airport once", () => {
        expect(usualAirports([flight("HKG", "ANC"), flight("ANC", "ORD"), flight("ORD", "HKG")])).toEqual(["HKG", "ANC", "ORD"])
    })
    it("stops at 6", () => {
        const many = [flight("LHR", "ANC"), flight("ORD", "MIA"), flight("JFK", "LAX"), flight("SIN", "FRA")]
        expect(usualAirports(many)).toEqual(["HKG", "LHR", "ANC", "ORD", "MIA", "JFK"])
    })
})

describe("clocks", () => {
    const now = Date.parse("2026-12-19T14:05:30Z")
    it("gives the local time at an airport", () => {
        expect(clockAt("ANC", now)).toBe("05:05")
        expect(clockAt("HKG", now)).toBe("22:05")
        expect(clockAt("XQX", now)).toBe("")
    })
    it("gives the local time at a home on the map", () => {
        expect(clockNear(51.51, -0.13, now)).toBe("14:05")
        expect(clockNear(1.29, 103.85, now)).toBe("22:05")
    })
})
