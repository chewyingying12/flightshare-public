import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import app from "./index.ts"

describe("/api/flight", () => {
    // stand-ins for the cache and both APIs, so no network is used
    const saved = new Map<string, Response>()
    const fakeFetch = vi.fn()
    let track: number | undefined   // the way the plane is pointing
    const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} }

    // like curl: ask our own API, get the status and the JSON back
    async function get(query: string) {
        const res = await app.request("/api/flight?" + query, {}, {}, ctx)
        return { status: res.status, body: await res.json() as any }  // eslint-disable-line @typescript-eslint/no-explicit-any
    }

    beforeEach(() => {
        saved.clear()
        track = undefined
        fakeFetch.mockReset()
        // adsb.fi: CPA090 is flying. adsbdb: it goes ANC -> DFW.
        fakeFetch.mockImplementation(async (url: string) => {
            if (url.includes("adsb.fi")) {
                const ac = url.endsWith("CPA090") ? [{ hex: "abc123", flight: "CPA090", lat: 50, lon: 170, track, seen_pos: 1 }] : []
                return Response.json({ ac, now: 1000 })
            }
            return Response.json({ response: { flightroute: {
                origin: { iata_code: "ANC", latitude: 61.1744, longitude: -149.996 },
                destination: { iata_code: "DFW", latitude: 32.8968, longitude: -97.038 }
            } } })
        })
        vi.stubGlobal("fetch", fakeFetch)
        vi.stubGlobal("caches", { default: {
            match: async (key: string) => saved.get(key)?.clone(),
            put: async (key: string, res: Response) => { saved.set(key, res) }
        } })
        vi.spyOn(console, "log").mockImplementation(() => {})
    })
    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
    })

    it("uses the adsbdb route when nothing is typed", async () => {
        const { status, body } = await get("callsign=CX90")
        expect(status).toBe(200)
        expect(body.callsign).toBe("CPA090")
        expect(body.route.origin.iata).toBe("ANC")
        expect(body.route.destination.iata).toBe("DFW")
        expect(body.route.source).toBe("lookup")
    })
    it("uses the typed airports instead", async () => {
        const { body } = await get("callsign=CX90&from=HKG&to=anc")
        expect(body.route.origin.iata).toBe("HKG")
        expect(body.route.destination.iata).toBe("ANC")
        expect(body.route.source).toBe("typed")
    })
    it("includes the trip, worked out from the typed route", async () => {
        const { body } = await get("callsign=CX90&from=HKG&to=ANC")
        expect(body.derived.phase).toBeDefined()
        expect(body.derived.trip.progress).toBeGreaterThan(0)
        expect(body.derived.trip.progress).toBeLessThan(1)
    })
    it("still sends the route when the plane is not found", async () => {
        const { status, body } = await get("callsign=CX91&from=HKG&to=ANC")
        expect(status).toBe(404)
        expect(body.route.origin.iata).toBe("HKG")
        expect(body.route.destination.iata).toBe("ANC")
    })
    it("swaps a looked-up route when the plane is flying the other way", async () => {
        track = 45      // over the Pacific, towards Anchorage and Dallas
        expect((await get("callsign=CX90")).body.route.origin.iata).toBe("ANC")
        saved.clear()
        fakeFetch.mockImplementation(async (url: string) => url.includes("adsb.fi")
            ? Response.json({ ac: [{ hex: "abc123", flight: "CPA090", lat: 32.58, lon: 133.48, track: 63.85, seen_pos: 1 }], now: 1000 })
            : Response.json({ response: { flightroute: {
                origin: { iata_code: "ANC", latitude: 61.1744, longitude: -149.996 },
                destination: { iata_code: "HKG", latitude: 22.3089, longitude: 113.915 }
            } } }))
        const { body } = await get("callsign=CX90")
        expect(body.route.origin.iata).toBe("HKG")
        expect(body.route.destination.iata).toBe("ANC")
        expect(body.route.source).toBe("lookup")
        expect(body.derived.trip.progress).toBeLessThan(0.5)     // worked out after the swap
    })
    it("uses the part of a longer trip that the plane is flying now", async () => {
        const trip = { _airports: [
            { iata: "HKG", lat: 22.3089, lon: 113.915 },
            { iata: "ANC", lat: 61.1744, lon: -149.996 },
            { iata: "MIA", lat: 25.7932, lon: -80.2906 }
        ] }
        let position = { lat: 32.58, lon: 133.48, track: 63.85 }    // south of Japan
        fakeFetch.mockImplementation(async (url: string) => url.includes("vrs-standing-data")
            ? Response.json(trip)
            : Response.json({ ac: [{ hex: "abc123", flight: "CPA3170", ...position, seen_pos: 1 }], now: 1000 }))
        const first = (await get("callsign=CX3170")).body.route
        expect([first.origin.iata, first.destination.iata]).toEqual(["HKG", "ANC"])

        saved.clear()
        position = { lat: 45, lon: -100, track: 135 }               // over the US
        const second = (await get("callsign=CX3170")).body.route
        expect([second.origin.iata, second.destination.iata]).toEqual(["ANC", "MIA"])

        saved.clear()
        position = { lat: 32.58, lon: 133.48, track: 245 }          // south of Japan, going back
        const back = (await get("callsign=CX3170")).body.route
        expect([back.origin.iata, back.destination.iata]).toEqual(["ANC", "HKG"])
    })
    it("never swaps typed airports", async () => {
        track = 45
        const { body } = await get("callsign=CX90&from=ANC&to=HKG")
        expect(body.route.origin.iata).toBe("ANC")
        expect(body.route.destination.iata).toBe("HKG")
    })
    it("rejects an airport code that is not in the table", async () => {
        expect((await get("callsign=CX90&from=XXX")).status).toBe(400)
        expect((await get("callsign=CX90&to=XXX")).status).toBe(400)
    })
    it("does not reuse a saved answer for a different route", async () => {
        await get("callsign=CX90")
        const { body } = await get("callsign=CX90&to=ANC")
        expect(body.route.destination.iata).toBe("ANC")
    })
    it("reuses the saved answer for the same question", async () => {
        await get("callsign=CX90&to=ANC")
        const calls = fakeFetch.mock.calls.length
        await get("callsign=CX90&to=anc")
        expect(fakeFetch).toHaveBeenCalledTimes(calls)
    })
})
