import { describe, it, expect, beforeEach, vi, afterEach } from "vitest"
// @ts-expect-error the worker's types don't include Node, but the tests run in Node
import { DatabaseSync } from "node:sqlite"
import createTable from "../migrations/0001_init.sql?raw"
import createWhereabouts from "../migrations/0002_whereabouts.sql?raw"
import app from "./index.ts"
import { addFlight, addPlace, checkFlight, checkPlace, cleanTime, deleteFlight, latestPlace, listFlights, updateFlight } from "./flights.ts"

// a real, empty database in memory, with the same three calls as D1
function makeDb() {
    const sqlite = new DatabaseSync(":memory:")
    sqlite.exec(createTable)
    sqlite.exec(createWhereabouts)
    const db = {
        prepare: (sql: string) => {
            let values: unknown[] = []
            const statement = {
                bind: (...given: unknown[]) => { values = given; return statement },
                run: async () => {
                    const { lastInsertRowid, changes } = sqlite.prepare(sql).run(...values)
                    return { meta: { last_row_id: Number(lastInsertRowid), changes: Number(changes) } }
                },
                all: async () => ({ results: sqlite.prepare(sql).all(...values) }),
                first: async () => sqlite.prepare(sql).get(...values) ?? null,
            }
            return statement
        }
    } as unknown as D1Database
    return { db, rows: () => sqlite.prepare("SELECT * FROM flights").all() }
}

const typed = { flightNo: "CX3170", origin: "HKG", destination: "ANC", depAt: "2026-12-20T14:30Z" }
const clean = { ...typed, depAt: "2026-12-20T14:30:00.000Z", arrAt: null }

describe("cleanTime", () => {
    it("writes every time the same way", () => {
        expect(cleanTime("2026-12-20T14:30Z")).toBe("2026-12-20T14:30:00.000Z")
        expect(cleanTime("2026-12-20T14:30:00Z")).toBe("2026-12-20T14:30:00.000Z")
    })
    it("refuses a time without Z, because we can't tell the time zone", () => {
        expect(cleanTime("2026-12-20T14:30")).toBeNull()
    })
    it("refuses something that is not a time", () => {
        expect(cleanTime("")).toBeNull()
        expect(cleanTime("bananaZ")).toBeNull()
    })
})

describe("checkFlight", () => {
    it("accepts a flight without an arrival time", () => {
        expect(checkFlight(typed)).toEqual(clean)
    })
    it("accepts a flight with an arrival time", () => {
        expect(checkFlight({ ...typed, arrAt: "2026-12-21T00:45Z" })).toEqual({ ...clean, arrAt: "2026-12-21T00:45:00.000Z" })
    })
    it("tidies the flight number and the airport codes", () => {
        expect(checkFlight({ ...typed, flightNo: " cx 3170 ", origin: "hkg", destination: " anc" })).toEqual(clean)
    })
    it("refuses a missing flight number", () => {
        expect(checkFlight({ ...typed, flightNo: "  " })).toBe("missing flight number")
        expect(checkFlight({ ...typed, flightNo: undefined })).toBe("missing flight number")
    })
    it("refuses an airport it doesn't know", () => {
        expect(checkFlight({ ...typed, origin: "banana" })).toBe("unknown airport: banana")
        expect(checkFlight({ ...typed, destination: "XXX" })).toBe("unknown airport: XXX")
    })
    it("refuses a bad departure time", () => {
        expect(checkFlight({ ...typed, depAt: "2026-12-20T14:30" })).toBe("departure time is missing or not in UTC")
        expect(checkFlight({ ...typed, depAt: undefined })).toBe("departure time is missing or not in UTC")
    })
    it("refuses a bad arrival time", () => {
        expect(checkFlight({ ...typed, arrAt: "2026-12-21T00:45" })).toBe("arrival time is not in UTC")
    })
    it("refuses an arrival at the same minute as the departure", () => {
        expect(checkFlight({ ...typed, arrAt: typed.depAt })).toBe("arrival must be after departure")
    })
    it("refuses an arrival before the departure", () => {
        expect(checkFlight({ ...typed, arrAt: "2026-12-20T10:00Z" })).toBe("arrival must be after departure")
    })
})

describe("addFlight", () => {
    it("saves every value in the right column and gives back the id", async () => {
        const { db, rows } = makeDb()
        expect(await addFlight(db, { ...clean, arrAt: "2026-12-21T00:45:00.000Z" })).toBe(1)
        expect(rows()).toMatchObject([{
            id: 1, flight_no: "CX3170", origin: "HKG", destination: "ANC",
            dep_at: "2026-12-20T14:30:00.000Z", arr_at: "2026-12-21T00:45:00.000Z"
        }])
    })
    it("gives the next flight the next id", async () => {
        const { db } = makeDb()
        await addFlight(db, clean)
        expect(await addFlight(db, clean)).toBe(2)
    })
    it("treats nasty text as plain text", async () => {
        const { db, rows } = makeDb()
        const nasty = "x'); DROP TABLE flights; --"
        await addFlight(db, { ...clean, flightNo: nasty })
        expect(rows()).toMatchObject([{ flight_no: nasty }])
    })
})

describe("POST /api/flights", () => {
    let test: ReturnType<typeof makeDb>
    beforeEach(() => { test = makeDb() })
    afterEach(() => { vi.restoreAllMocks() })

    async function post(body: string) {
        const res = await app.request("/api/flights", { method: "POST", body }, { DB: test.db })
        return { status: res.status, body: await res.json() }
    }

    it("saves a good flight", async () => {
        expect(await post(JSON.stringify(typed))).toEqual({ status: 201, body: { id: 1 } })
        expect(test.rows()).toHaveLength(1)
    })
    it("refuses a bad flight and saves nothing", async () => {
        expect(await post(JSON.stringify({ ...typed, origin: "banana" }))).toEqual({ status: 400, body: { error: "unknown airport: banana" } })
        expect(test.rows()).toHaveLength(0)
    })
    it("refuses something that is not JSON", async () => {
        expect((await post("hello")).status).toBe(400)
    })
})

describe("listFlights", () => {
    it("gives an empty list when nothing is saved", async () => {
        expect(await listFlights(makeDb().db)).toEqual([])
    })
    it("gives back the flights with our own names, not the column names", async () => {
        const { db } = makeDb()
        await addFlight(db, clean)
        expect(await listFlights(db)).toEqual([{ id: 1, ...clean }])
    })
    it("puts the earliest departure first", async () => {
        const { db } = makeDb()
        await addFlight(db, { ...clean, flightNo: "LATER", depAt: "2026-12-25T10:00:00.000Z" })
        await addFlight(db, { ...clean, flightNo: "SOONER", depAt: "2026-12-19T10:00:00.000Z" })
        expect((await listFlights(db)).map(flight => flight.flightNo)).toEqual(["SOONER", "LATER"])
    })
})

describe("deleteFlight", () => {
    it("deletes only the flight with that id", async () => {
        const { db } = makeDb()
        await addFlight(db, clean)
        await addFlight(db, clean)
        expect(await deleteFlight(db, 1)).toBe(true)
        expect((await listFlights(db)).map(flight => flight.id)).toEqual([2])
    })
    it("says false when there is no such flight", async () => {
        const { db } = makeDb()
        await addFlight(db, clean)
        expect(await deleteFlight(db, 99)).toBe(false)
        expect(await listFlights(db)).toHaveLength(1)
    })
})

describe("GET and DELETE /api/flights", () => {
    async function ask(db: D1Database, method: string, path: string) {
        const res = await app.request(path, { method }, { DB: db })
        return { status: res.status, body: await res.json() }
    }

    it("lists the saved flights", async () => {
        const { db } = makeDb()
        await addFlight(db, clean)
        expect(await ask(db, "GET", "/api/flights")).toEqual({ status: 200, body: [{ id: 1, ...clean }] })
    })
    it("deletes a flight", async () => {
        const { db } = makeDb()
        await addFlight(db, clean)
        expect((await ask(db, "DELETE", "/api/flights/1")).status).toBe(200)
        expect(await listFlights(db)).toEqual([])
    })
    it("answers 404 when the flight does not exist", async () => {
        const { db } = makeDb()
        expect(await ask(db, "DELETE", "/api/flights/99")).toEqual({ status: 404, body: { error: "flight not found" } })
        expect((await ask(db, "DELETE", "/api/flights/banana")).status).toBe(404)
    })
})

describe("updateFlight", () => {
    it("changes only the flight with that id", async () => {
        const { db } = makeDb()
        await addFlight(db, clean)
        await addFlight(db, clean)
        const changed = { flightNo: "CX238", origin: "LHR", destination: "HKG", depAt: "2026-12-21T16:50:00.000Z", arrAt: "2026-12-22T05:20:00.000Z" }
        expect(await updateFlight(db, 2, changed)).toBe(true)
        expect(await listFlights(db)).toEqual([{ id: 1, ...clean }, { id: 2, ...changed }])
    })
    it("says false when there is no such flight", async () => {
        expect(await updateFlight(makeDb().db, 99, clean)).toBe(false)
    })
})

describe("PUT /api/flights/:id", () => {
    async function put(db: D1Database, id: number, body: string) {
        const res = await app.request(`/api/flights/${id}`, { method: "PUT", body }, { DB: db })
        return { status: res.status, body: await res.json() }
    }

    it("adds an arrival time to a saved flight", async () => {
        const { db } = makeDb()
        await addFlight(db, clean)
        expect(await put(db, 1, JSON.stringify({ ...typed, arrAt: "2026-12-21T00:45Z" }))).toEqual({ status: 200, body: { id: 1 } })
        expect(await listFlights(db)).toEqual([{ id: 1, ...clean, arrAt: "2026-12-21T00:45:00.000Z" }])
    })
    it("refuses a bad flight and changes nothing", async () => {
        const { db } = makeDb()
        await addFlight(db, clean)
        expect((await put(db, 1, JSON.stringify({ ...typed, origin: "banana" }))).status).toBe(400)
        expect((await put(db, 1, "hello")).status).toBe(400)
        expect(await listFlights(db)).toEqual([{ id: 1, ...clean }])
    })
    it("answers 404 when the flight does not exist", async () => {
        expect(await put(makeDb().db, 99, JSON.stringify(typed))).toEqual({ status: 404, body: { error: "flight not found" } })
    })
})

describe("checkPlace", () => {
    it("tidies a known airport code", () => {
        expect(checkPlace({ code: " lhr" })).toBe("LHR")
    })
    it("refuses an airport it doesn't know, or none", () => {
        expect(checkPlace({ code: " xyz" })).toEqual({ error: "unknown airport: XYZ" })
        expect(checkPlace({})).toEqual({ error: "unknown airport: " })
    })
})

describe("latestPlace", () => {
    it("is null when nobody has set one", async () => {
        expect(await latestPlace(makeDb().db)).toBeNull()
    })
    it("gives the newest setting", async () => {
        const { db } = makeDb()
        await addPlace(db, "LHR", "2026-12-20T10:00:00.000Z")
        await addPlace(db, "SIN", "2026-12-20T12:00:00.000Z")
        expect(await latestPlace(db)).toEqual({ code: "SIN", setAt: Date.parse("2026-12-20T12:00:00.000Z") })
    })
})

describe("GET and PUT /api/where", () => {
    let test: ReturnType<typeof makeDb>
    beforeEach(() => {
        test = makeDb()
        vi.useFakeTimers()
        vi.setSystemTime(new Date("2026-12-20T15:00:00.000Z"))
    })
    afterEach(() => { vi.useRealTimers() })

    async function call(method: string, body?: string) {
        const res = await app.request("/api/where", { method, body }, { DB: test.db })
        return { status: res.status, body: await res.json() }
    }

    it("says home base, with its city, when nothing is known", async () => {
        expect(await call("GET")).toEqual({ status: 200, body: { code: "HKG", city: "Hong Kong", source: "default" } })
    })
    it("saves a place set by hand and answers with it", async () => {
        const answer = { code: "LHR", city: "London", source: "manual", setAt: "2026-12-20T15:00:00.000Z" }
        expect(await call("PUT", JSON.stringify({ code: "lhr" }))).toEqual({ status: 200, body: answer })
        expect(await call("GET")).toEqual({ status: 200, body: answer })
    })
    it("refuses an unknown airport and saves nothing", async () => {
        expect(await call("PUT", JSON.stringify({ code: "XXX" }))).toEqual({ status: 400, body: { error: "unknown airport: XXX" } })
        expect((await call("PUT", "hello")).status).toBe(400)
        expect(await latestPlace(test.db)).toBeNull()
    })
    it("lets a flight that landed later beat the setting", async () => {
        await addPlace(test.db, "LHR", "2026-12-20T01:00:00.000Z")
        await addFlight(test.db, { ...clean, depAt: "2026-12-20T02:00:00.000Z", arrAt: "2026-12-20T12:00:00.000Z" })
        expect((await call("GET")).body).toEqual({ code: "ANC", city: "Anchorage", source: "flight" })
    })
    it("puts the place on the board's card when he is on the ground", async () => {
        await addPlace(test.db, "LHR", "2026-12-20T12:00:00.000Z")
        const res = await app.request("/api/card", {}, { DB: test.db })
        expect(await res.json()).toEqual({
            state: "none", here: "LHR", hereCity: "London", hereUtcOffsetMin: 0, hereSource: "manual", hereSetAgo: "3 h", hereSetOn: "20 Dec", name: "Pilot",
        })
    })
})
