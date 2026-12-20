import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { pickNewest, findFlight } from "./adsblol.ts"
import type { RawAircraft } from "./adsblol.ts"

// made-up aircraft: hex is just a label so we can tell which one came back
const fresh: RawAircraft = { hex: "fresh", lat: 1, lon: 1, seen_pos: 5 }
const stale: RawAircraft = { hex: "stale", lat: 2, lon: 2, seen_pos: 30 }
const noSeen: RawAircraft = { hex: "noSeen", lat: 3, lon: 3 }                  // seen_pos missing
const noPos: RawAircraft = { hex: "noPos", seen_pos: 2 }                       // freshest, but no lat/lon
const noPos2: RawAircraft = { hex: "noPos2", seen_pos: 9 }                     // also no lat/lon

describe("pickNewest", () => {
    it("returns undefined for an empty list", () => {
        expect(pickNewest([])).toBeUndefined()
    })
    it("returns the only aircraft", () => {
        expect(pickNewest([stale])).toBe(stale)
    })
    it("picks the smaller seen_pos, whatever the input order", () => {
        expect(pickNewest([stale, fresh])).toBe(fresh)
        expect(pickNewest([fresh, stale])).toBe(fresh)
    })
    it("ranks a missing seen_pos last", () => {
        expect(pickNewest([noSeen, stale])).toBe(stale)
    })
    it("skips a fresher aircraft that has no position", () => {
        expect(pickNewest([noPos, stale])).toBe(stale)
    })
    it("falls back to the freshest when none has a position", () => {
        expect(pickNewest([noPos2, noPos])).toBe(noPos)
    })
    it("does not reorder the input array", () => {
        const input = [stale, fresh]
        pickNewest(input)
        expect(input).toEqual([stale, fresh])
    })
})

describe("findFlight", () => {
    // stand-in for the feeds: only the callsigns in `flying` have an aircraft
    let flying: string[] = []
    const fakeFetch = vi.fn(async (url: string) => {
        const callsign = url.split("/").pop() ?? ""
        const ac = flying.includes(callsign) ? [{ hex: "abc123", flight: callsign, lat: 1, lon: 1, seen_pos: 1 }] : []
        return Response.json({ ac, now: 1000 })
    })

    beforeEach(() => {
        flying = []
        fakeFetch.mockClear()
        vi.stubGlobal("fetch", fakeFetch)
    })
    afterEach(() => { vi.unstubAllGlobals() })

    it("stops at the first candidate that is flying", async () => {
        flying = ["CPA090", "CPA90"]
        const flight = await findFlight(["CPA090", "CPA90"])
        expect(flight?.callsign).toBe("CPA090")
        expect(fakeFetch).toHaveBeenCalledTimes(1)
    })
    it("tries the next candidate when the first is not flying", async () => {
        flying = ["CPA90"]
        const flight = await findFlight(["CPA090", "CPA90"])
        expect(flight?.callsign).toBe("CPA90")
        expect(fakeFetch).toHaveBeenCalledTimes(2)
    })
    it("returns null when none is flying", async () => {
        expect(await findFlight(["CPA090", "CPA90"])).toBeNull()
    })
    it("returns null for an empty list, without asking", async () => {
        expect(await findFlight([])).toBeNull()
        expect(fakeFetch).not.toHaveBeenCalled()
    })
    it("asks the second feed when the first refuses or cannot be reached", async () => {
        flying = ["CPA090"]
        fakeFetch.mockImplementationOnce(async () => new Response(null, { status: 429 }))
        expect((await findFlight(["CPA090"]))?.callsign).toBe("CPA090")
        fakeFetch.mockImplementationOnce(async () => { throw new Error("no connection") })
        expect((await findFlight(["CPA090"]))?.callsign).toBe("CPA090")
        expect(fakeFetch.mock.calls.map(([url]) => new URL(url).host)).toEqual([
            "opendata.adsb.fi", "api.adsb.lol", "opendata.adsb.fi", "api.adsb.lol",
        ])
    })
    it("gives an error when both feeds refuse", async () => {
        fakeFetch.mockImplementationOnce(async () => new Response(null, { status: 429 }))
        fakeFetch.mockImplementationOnce(async () => new Response(null, { status: 429 }))
        await expect(findFlight(["CPA090"])).rejects.toThrow("no flight feed answered")
    })
})
