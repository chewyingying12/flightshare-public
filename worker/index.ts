import { Hono } from 'hono'
import { findAirport } from './airports.ts'
import { addFlight, addPlace, checkFlight, checkPlace, deleteFlight, latestPlace, listFlights, updateFlight } from './flights.ts'
import { whereIs } from './position.ts'
import { lookupFlight } from './lookup.ts'
import card from './routes/card.ts'
import { personName, type PersonEnv } from './person.ts'


const app = new Hono<{ Bindings: Env & PersonEnv }>()

app.get('/api/hello', (c) => c.json({ message: "Hello everyone!! flightshare here"}))

// what the page needs to know before anything else: whose flights these are
app.get('/api/config', (c) => c.json({ name: personName(c.env) }))

// the page asks: where is this flight? The answer is kept for 15 s
app.get("/api/flight", async (c) => {
    const callsign = c.req.query("callsign")
    const from = c.req.query("from")
    const to = c.req.query("to")

    const cache = caches.default
    const cacheKey = `https://flightshare.internal/flight/${callsign?.toUpperCase()}?from=${from?.toUpperCase() ?? ""}&to=${to?.toUpperCase() ?? ""}`
    const cached = await cache.match(cacheKey)
    if (cached) {
        console.log("cache hit")
        return cached
    }
    console.log("cache miss")

    const result = await lookupFlight(callsign, from, to)
    const res = c.json(result.body, result.status)
    if (result.status === 200) {
        res.headers.set("Cache-Control", "max-age=15")
        c.executionCtx.waitUntil(cache.put(cacheKey, res.clone()))
    }
    return res
})

app.post("/api/flights", async (c) => {
    const body = await c.req.json().catch(() => null)
    if (!body) return c.json({error: "not valid JSON"}, 400)

    const flight = checkFlight(body)
    if (typeof flight === "string") return c.json({error: flight}, 400)

    const id = await addFlight(c.env.DB, flight)
    return c.json({id}, 201)
})

app.get("/api/flights", async (c) => {
    const flights = await listFlights(c.env.DB)
    return c.json(flights)
})

app.put("/api/flights/:id", async (c) => {
    const body = await c.req.json().catch(() => null)
    if (!body) return c.json({error: "not valid JSON"}, 400)

    const flight = checkFlight(body)
    if (typeof flight === "string") return c.json({error: flight}, 400)

    const id = Number(c.req.param("id"))
    const updated = await updateFlight(c.env.DB, id, flight)
    if (!updated) return c.json({error: "flight not found"}, 404)
    return c.json({id})
})

app.delete("/api/flights/:id", async (c) => {
    const id = Number(c.req.param("id"))
    const deleted = await deleteFlight(c.env.DB, id)
    if (!deleted) return c.json({error: "flight not found"}, 404)
    return c.json({id})
})

// where he is between flights: the rule from whereIs, plus the city name for showing it
async function where(db: D1Database) {
    const found = whereIs(await listFlights(db), await latestPlace(db), Date.now())
    return {
        code: found.code,
        city: findAirport(found.code)?.city ?? found.code,
        source: found.source,
        setAt: found.setAt ? new Date(found.setAt).toISOString() : undefined,
    }
}

app.get("/api/where", async (c) => c.json(await where(c.env.DB)))

// set by hand on the website (anyone with the Access login): { "code": "LHR" }
app.put("/api/where", async (c) => {
    const body = await c.req.json().catch(() => null)
    if (!body) return c.json({error: "not valid JSON"}, 400)

    const code = checkPlace(body)
    if (typeof code !== "string") return c.json(code, 400)

    await addPlace(c.env.DB, code, new Date().toISOString())
    return c.json(await where(c.env.DB))
})

app.route("/api/card", card)

export default app