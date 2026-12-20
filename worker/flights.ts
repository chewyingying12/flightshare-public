import { findAirport } from "./airports.ts"
import type { ManualPlace } from "./position.ts"
import type { NewFlight, SavedFlight } from "./types.ts"




export function cleanTime(text: string): string | null {
    const time = new Date(text)
    if (!text.endsWith("Z") || isNaN(time.getTime())) return null
    return time.toISOString()
}

export function checkFlight(body: Partial<NewFlight>): NewFlight | string {
    const flightNo = String(body.flightNo ?? "").replaceAll(" ", "").toUpperCase()
    if (!flightNo) return "missing flight number"

    const origin = findAirport(String(body.origin ?? ""))
    if (!origin) return "unknown airport: " + body.origin
    
    const destination = findAirport(String(body.destination ?? ""))
    if (!destination) return "unknown airport: " + body.destination

    const depAt = cleanTime(String(body.depAt ?? ""))
    if (!depAt) return "departure time is missing or not in UTC"

    const arrAt = body.arrAt ? cleanTime(String(body.arrAt)) : null
    if (body.arrAt && !arrAt) return "arrival time is not in UTC"
    if (arrAt && arrAt <= depAt) return "arrival must be after departure"

    return { flightNo, origin: origin.iata, destination: destination.iata, depAt, arrAt }
}

export async function addFlight(db: D1Database, flight: NewFlight): Promise<number> {
    const result = await db
        .prepare("INSERT INTO flights (flight_no, origin, destination, dep_at, arr_at) VALUES (?, ?, ?, ?, ?)")
        .bind(flight.flightNo, flight.origin, flight.destination, flight.depAt, flight.arrAt)
        .run()
    return result.meta.last_row_id
}


export async function listFlights(db: D1Database): Promise<SavedFlight[]> {
    const { results } = await db
        .prepare("SELECT id, flight_no AS flightNo, origin, destination, dep_at AS depAt, arr_at AS arrAt FROM flights ORDER BY depAt")
        .all<SavedFlight>()
    return results
}


export async function updateFlight(db: D1Database, id: number, flight: NewFlight): Promise<boolean> {
    const result = await db
        .prepare("UPDATE flights SET flight_no = ?, origin = ?, destination = ?, dep_at = ?, arr_at = ? WHERE id = ?")
        .bind(flight.flightNo, flight.origin, flight.destination, flight.depAt, flight.arrAt, id)
        .run()
    return result.meta.changes > 0
}


export async function deleteFlight(db: D1Database, id: number): Promise<boolean> {
    const result = await db
        .prepare("DELETE FROM flights WHERE id = ?")
        .bind(id)
        .run()
    return result.meta.changes > 0
}


// ---- where he is, set by hand ----

// what the website sends -> a known airport code, or an error text
export function checkPlace(body: { code?: unknown }): string | { error: string } {
    const typed = String(body.code ?? "").trim().toUpperCase()
    const airport = findAirport(typed)
    if (!airport) return { error: "unknown airport: " + typed }
    return airport.iata
}

export async function addPlace(db: D1Database, code: string, setAt: string): Promise<void> {
    await db.prepare("INSERT INTO whereabouts (code, set_at) VALUES (?, ?)").bind(code, setAt).run()
}

// the newest setting, or null if nobody has set one
export async function latestPlace(db: D1Database): Promise<ManualPlace | null> {
    const row = await db
        .prepare("SELECT code, set_at AS setAt FROM whereabouts ORDER BY set_at DESC LIMIT 1")
        .first<{ code: string, setAt: string }>()
    return row ? { code: row.code, setAt: Date.parse(row.setAt) } : null
}
