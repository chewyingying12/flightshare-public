import { describe, it, expect, vi, beforeEach, afterEach } from "vitest"
import { parseRoute, parseStops, getRoute, resolveRoute } from "./adsbdb.ts"
import { findAirport } from "./airports.ts"

// raw airports, as adsbdb sends them
const rawANC = { iata_code: "ANC", icao_code: "PANC", name: "Ted Stevens Anchorage International Airport", latitude: 61.1744, longitude: -149.996 }
const rawDFW = { iata_code: "DFW", icao_code: "KDFW", name: "Dallas Fort Worth International Airport", latitude: 32.8968, longitude: -97.038 }

// the same airports, in our shape
const ANC = { iata: "ANC", icao: "PANC", name: "Ted Stevens Anchorage International Airport", lat: 61.1744, lon: -149.996 }
const ANC_IN_LIST = { ...ANC, city: "Anchorage", tz: "America/Anchorage" }
const DFW = { iata: "DFW", icao: "KDFW", name: "Dallas Fort Worth International Airport", lat: 32.8968, lon: -97.038 }

describe("parseRoute", () => {
    it("returns both airports in our shape", () => {
        expect(parseRoute({ response: { flightroute: { origin: rawANC, destination: rawDFW } } }))
            .toEqual({ origin: ANC, destination: DFW })
    })
    it("returns null for an unknown callsign", () => {
        expect(parseRoute({ response: "unknown callsign" })).toBeNull()
    })
    it("returns null when response or flightroute is missing", () => {
        expect(parseRoute({})).toBeNull()
        expect(parseRoute({ response: {} })).toBeNull()
    })
    it("keeps a single known end", () => {
        expect(parseRoute({ response: { flightroute: { destination: rawDFW } } })).toEqual({ destination: DFW })
        expect(parseRoute({ response: { flightroute: { origin: rawANC } } })).toEqual({ origin: ANC })
    })
    it.each(["iata_code", "latitude", "longitude"])("drops an airport with no %s", (field) => {
        const broken = { ...rawANC, [field]: undefined }
        expect(parseRoute({ response: { flightroute: { origin: broken, destination: rawDFW } } })).toEqual({ destination: DFW })
    })
    it("returns null when both airports are unusable", () => {
        expect(parseRoute({ response: { flightroute: { origin: {}, destination: {} } } })).toBeNull()
    })
    it("accepts a latitude and longitude of 0", () => {
        const route = parseRoute({ response: { flightroute: { origin: { ...rawANC, latitude: 0, longitude: 0 } } } })
        expect(route?.origin).toEqual({ ...ANC, lat: 0, lon: 0 })
    })
})

// a whole trip, as the second source (adsb.lol's route files) sends it
const rawTrip = { callsign: "CPA3170", _airports: [
    { iata: "HKG", icao: "VHHH", name: "Chek Lap Kok International Airport", lat: 22.3089, lon: 113.915, location: "Hong Kong" },
    { iata: "ANC", icao: "PANC", name: "Ted Stevens Anchorage International Airport", lat: 61.1744, lon: -149.996, location: "Anchorage" },
    { iata: "MIA", icao: "KMIA", name: "Miami International Airport", lat: 25.7932, lon: -80.2906, location: "Miami" }
] }

describe("parseStops", () => {
    it("returns every stop, with the first as origin and the last as destination", () => {
        const route = parseStops(rawTrip)
        expect(route?.stops?.map(stop => stop.iata)).toEqual(["HKG", "ANC", "MIA"])
        expect(route?.origin?.iata).toBe("HKG")
        expect(route?.destination?.iata).toBe("MIA")
    })
    it("keeps only our airport fields", () => {
        expect(parseStops(rawTrip)?.stops?.[1]).toEqual(ANC)
    })
    it("returns null with fewer than 2 stops", () => {
        expect(parseStops({})).toBeNull()
        expect(parseStops({ _airports: [rawTrip._airports[0]] })).toBeNull()
    })
    it("returns null when a stop has no code or position, instead of skipping it", () => {
        const [hkg, anc, mia] = rawTrip._airports
        expect(parseStops({ _airports: [hkg, { ...anc, iata: undefined }, mia] })).toBeNull()
        expect(parseStops({ _airports: [hkg, { ...anc, lat: undefined }, mia] })).toBeNull()
    })
})

describe("getRoute", () => {
    // stand-ins for Cloudflare's cache and for adsbdb, so no network is used
    const saved = new Map<string, Response>()
    const fakeFetch = vi.fn()       // adsbdb
    const fakeStops = vi.fn()       // the route files. They know nothing unless a test changes it

    beforeEach(() => {
        saved.clear()
        fakeFetch.mockReset()
        fakeStops.mockReset()
        fakeStops.mockImplementation(async () => new Response("not found", { status: 404 }))
        vi.stubGlobal("fetch", (url: string) => url.includes("vrs-standing-data") ? fakeStops(url) : fakeFetch(url))
        vi.stubGlobal("caches", {
            default: {
                match: async (key: string) => saved.get(key)?.clone(),
                put: async (key: string, res: Response) => { saved.set(key, res) }
            }
        })
    })
    afterEach(() => { vi.unstubAllGlobals() })

    const knownReply = () => Response.json({ response: { flightroute: { origin: rawANC, destination: rawDFW } } })
    const unknownReply = () => Response.json({ response: "unknown callsign" }, { status: 404 })

    it("asks adsbdb the first time", async () => {
        fakeFetch.mockImplementation(async () => knownReply())
        expect(await getRoute("CPA090")).toEqual({ origin: ANC, destination: DFW })
        expect(fakeFetch).toHaveBeenCalledTimes(1)
    })
    it("uses the route files first, and doesn't ask adsbdb", async () => {
        fakeStops.mockImplementation(async () => Response.json(rawTrip))
        expect((await getRoute("CPA3170"))?.stops).toHaveLength(3)
        expect(fakeStops).toHaveBeenCalledWith("https://vrs-standing-data.adsb.lol/routes/CP/CPA3170.json")
        expect(fakeFetch).not.toHaveBeenCalled()
    })
    it("uses adsbdb when the route files can't be reached", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {})     // keep the test output clean
        fakeStops.mockImplementation(async () => { throw new Error("no connection") })
        fakeFetch.mockImplementation(async () => knownReply())
        expect(await getRoute("CPA090")).toEqual({ origin: ANC, destination: DFW })
    })
    it("uses the saved route the second time", async () => {
        fakeFetch.mockImplementation(async () => knownReply())
        await getRoute("CPA090")
        expect(await getRoute("CPA090")).toEqual({ origin: ANC, destination: DFW })
        expect(fakeFetch).toHaveBeenCalledTimes(1)
    })
    it("remembers an unknown flight too", async () => {
        fakeFetch.mockImplementation(async () => unknownReply())
        expect(await getRoute("ZZZ999")).toBeNull()
        expect(await getRoute("ZZZ999")).toBeNull()
        expect(fakeFetch).toHaveBeenCalledTimes(1)
    })
    it("keeps different callsigns apart", async () => {
        fakeFetch.mockImplementationOnce(async () => knownReply())
        fakeFetch.mockImplementationOnce(async () => unknownReply())
        expect(await getRoute("CPA090")).not.toBeNull()
        expect(await getRoute("ZZZ999")).toBeNull()
    })
    it("saves for 24 hours", async () => {
        fakeFetch.mockImplementation(async () => knownReply())
        await getRoute("CPA090")
        expect([...saved.values()][0]?.headers.get("Cache-Control")).toBe("max-age=86400")
    })
    it("does not save a failure", async () => {
        fakeFetch.mockImplementation(async () => new Response("broken", { status: 500 }))
        await expect(getRoute("CPA090")).rejects.toThrow("500")
        expect(saved.size).toBe(0)
    })
})

describe("findAirport", () => {
    it("finds an airport by its code", () => {
        expect(findAirport("ANC")).toEqual(ANC_IN_LIST)
    })
    it("handles lowercase and spaces", () => {
        expect(findAirport(" anc ")).toEqual(ANC_IN_LIST)
    })
    it("returns undefined for a code not in the table", () => {
        expect(findAirport("ZZZ")).toBeUndefined()
        expect(findAirport("")).toBeUndefined()
    })
})

describe("resolveRoute", () => {
    const fakeFetch = vi.fn()

    beforeEach(() => {
        fakeFetch.mockReset()
        // adsbdb says ANC -> DFW unless a test changes it
        fakeFetch.mockImplementation(async () => Response.json({ response: { flightroute: { origin: rawANC, destination: rawDFW } } }))
        vi.stubGlobal("fetch", async (url: string) => url.includes("vrs-standing-data") ? new Response("", { status: 404 }) : fakeFetch(url))
        // an always-empty cache
        vi.stubGlobal("caches", { default: { match: async () => undefined, put: async () => {} } })
    })
    afterEach(() => {
        vi.unstubAllGlobals()
        vi.restoreAllMocks()
    })

    it("uses both typed airports, without asking adsbdb", async () => {
        expect(await resolveRoute("CPA090", DFW, ANC)).toEqual({ origin: DFW, destination: ANC, source: "typed" })
        expect(fakeFetch).not.toHaveBeenCalled()
    })
    it("leaves the origin unknown when only the destination is typed", async () => {
        const route = await resolveRoute("CPA090", undefined, ANC)
        expect(route).toEqual({ destination: ANC, source: "typed" })
        expect(fakeFetch).not.toHaveBeenCalled()
    })
    it("leaves the destination unknown when only the origin is typed", async () => {
        expect(await resolveRoute("CPA090", DFW, undefined)).toEqual({ origin: DFW, source: "typed" })
    })
    it("uses adsbdb when nothing is typed", async () => {
        expect(await resolveRoute("CPA090")).toEqual({ origin: ANC, destination: DFW, source: "lookup" })
    })
    it("returns null when nothing is typed and adsbdb does not know the flight", async () => {
        fakeFetch.mockImplementation(async () => new Response("", { status: 404 }))
        expect(await resolveRoute("ZZZ999")).toBeNull()
    })
    it("returns null when adsbdb is broken, instead of throwing", async () => {
        vi.spyOn(console, "error").mockImplementation(() => {})     // keep the test output clean
        fakeFetch.mockImplementation(async () => new Response("", { status: 500 }))
        expect(await resolveRoute("CPA090")).toBeNull()
    })
})
