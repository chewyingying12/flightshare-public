import { describe, expect, it } from "vitest"
import { findAirport, nearestAirport, searchAirports } from "./airports.ts"

const codes = (text: string) => searchAirports(text).map(airport => airport.iata)

describe("findAirport", () => {
    it("knows airports beyond the hand-picked ones, with city and time zone", () => {
        expect(findAirport(" lgw")).toMatchObject({ iata: "LGW", city: "London", tz: "Europe/London" })
    })
    it("keeps the hand-picked version where we have one", () => {
        expect(findAirport("NMI")?.city).toBe("Mumbai")
        expect(findAirport("DWC")?.city).toBe("Dubai")
    })
    it("has no accents in names or cities (the board's font)", () => {
        expect(findAirport("ZRH")?.city).toBe("Zurich")
    })
    it("does not know made-up codes", () => {
        expect(findAirport("XQX")).toBeUndefined()
    })
})

describe("searchAirports", () => {
    it("finds an airport by a word of its name", () => {
        expect(codes("gatwick")).toEqual(["LGW"])
    })
    it("finds by city, big airports first", () => {
        expect(codes("london").slice(0, 2)).toEqual(["LGW", "LHR"])
        expect(codes("london")).toContain("STN")
    })
    it("puts an exact code first", () => {
        expect(codes("hkg")[0]).toBe("HKG")
    })
    it("ignores capitals, spaces and accents", () => {
        expect(codes("  ZÜRICH ")[0]).toBe("ZRH")
    })
    it("needs 2 letters and stops at the limit", () => {
        expect(codes("l")).toEqual([])
        expect(searchAirports("new", 3)).toHaveLength(3)
    })
})

describe("nearestAirport", () => {
    it("gives a city's time zone from its position", () => {
        expect(nearestAirport(51.51, -0.13).tz).toBe("Europe/London")       // central London
        expect(nearestAirport(22.32, 114.17).tz).toBe("Asia/Hong_Kong")     // Kowloon
        expect(nearestAirport(1.29, 103.85).tz).toBe("Asia/Singapore")
        expect(nearestAirport(35.68, 139.69).tz).toBe("Asia/Tokyo")
    })
})
