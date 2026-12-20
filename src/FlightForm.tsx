import { useState } from "react"
import { formatTime, toLocal, toUtc } from "./viewBounds"
import { findAirport } from "../worker/airports"
import { AirportInput } from "./AirportInput"
import type { SavedFlight } from "../worker/types"

// 00:00 to 23:59, with or without the colon
const TIME_PATTERN = "([01][0-9]|2[0-3]):?[0-5][0-9]"

export function FlightList({ flights, onChange }: { flights: SavedFlight[], onChange: () => void }) {
    const [editing, setEditing] = useState<number | null>(null)      // the id of the flight being edited

    const handleDelete = async (flight: SavedFlight) => {
        if (!window.confirm(`Delete ${flight.flightNo}?`)) return
        try {
            await fetch(`/api/flights/${flight.id}`, { method: "DELETE" })
        } catch {
            window.alert("Could not delete. Check your connection.")
        }
        onChange()
    }

    return (
        <div>
            {flights.map(flight => flight.id === editing ? (
                <FlightForm key={flight.id} flight={flight} onSaved={onChange} onClose={() => setEditing(null)} />
            ) : (
                <div key={flight.id} className="saved-flight">
                    <div>
                        <strong>{flight.flightNo}</strong> {flight.origin} → {flight.destination}
                        <p>{formatTime(flight.depAt)} (your time)</p>
                    </div>
                    <button type="button" aria-label={`Edit ${flight.flightNo}`} onClick={() => setEditing(flight.id)}>Edit</button>
                    <button type="button" aria-label={`Delete ${flight.flightNo}`} onClick={() => handleDelete(flight)}>✕</button>
                </div>
            ))}
        </div>
    )
}


// the time zone to use at one airport: "airport" takes the airport's own. undefined means this device's
function zoneAt(zone: string, code: string): string | undefined {
    if (zone === "utc") return "UTC"
    if (zone === "device") return undefined
    return findAirport(code)?.tz
}

// with a flight: edit that one. Without: add a new one.
export function FlightForm({ flight: saved, onSaved, onClose }: { flight?: SavedFlight, onSaved: () => void, onClose?: () => void }) {
    const [open, setOpen] = useState(saved !== undefined)
    const [zone, setZone] = useState(() => localStorage.getItem("formZone") ?? "airport")      // what you picked last time
    const [message, setMessage] = useState("")

    // the saved times, as the clock shows them in the chosen time zone
    const dep = saved ? toLocal(saved.depAt, zoneAt(zone, saved.origin)) : ""
    const arr = saved?.arrAt ? toLocal(saved.arrAt, zoneAt(zone, saved.destination)) : ""

    const handleZone = (e: React.ChangeEvent<HTMLSelectElement>) => {
        const newZone = e.target.value
        const form = e.target.form
        // editing: the boxes hold a real time, so show that same moment in the new time zone
        if (saved && form) {
            const box = (name: string) => form.elements.namedItem(name) as HTMLInputElement
            const unknown = [box("origin").value, box("destination").value].find(code => !findAirport(code))
            if (unknown !== undefined) {
                setMessage(`unknown airport: ${unknown}. Type a city or name and pick from the list`)
                return
            }
            for (const [time, airport] of [["dep", "origin"], ["arr", "destination"]]) {
                const code = box(airport).value
                const utcTime = toUtc(box(time + "Date").value, box(time + "Time").value, zoneAt(zone, code))
                if (!utcTime) continue
                const local = toLocal(utcTime, zoneAt(newZone, code))
                box(time + "Date").value = local.slice(0, 10)
                box(time + "Time").value = local.slice(11, 16)
            }
        }
        setMessage("")
        setZone(newZone)
        localStorage.setItem("formZone", newZone)
    }

    const handleSubmit = async (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        const form = e.currentTarget
        const data = new FormData(form)

        const get = (name: string) => String(data.get(name))
        if (!get("arrDate") !== !get("arrTime")) {
            setMessage("Fill in both the arrival date and time, or neither")
            return
        }

        const unknown = [get("origin"), get("destination")].find(code => !findAirport(code))
        if (unknown !== undefined) {
            setMessage(`unknown airport: ${unknown}. Type a city or name and pick from the list`)      // without the airport we don't know its time zone
            return
        }

        const flight = {
            flightNo: data.get("flightNo"),
            origin: data.get("origin"),
            destination: data.get("destination"),
            depAt: toUtc(get("depDate"), get("depTime"), zoneAt(zone, get("origin"))),
            arrAt: toUtc(get("arrDate"), get("arrTime"), zoneAt(zone, get("destination"))),
        }
        try {
            const response = await fetch(saved ? `/api/flights/${saved.id}` : "/api/flights", {
                method: saved ? "PUT" : "POST",
                body: JSON.stringify(flight),
            })
            const reply = await response.json()
            if (!response.ok) {
                setMessage(reply.error)            // what your route sends when it refuses
                return
            }
            onSaved()
            if (saved) {
                onClose?.()
                return
            }
            setMessage("Saved")
            form.reset()
        } catch {
            setMessage("Could not save. Check your connection.")
        }
    }

    if (!open) return <button type="button" className="wide-button" onClick={() => setOpen(true)}>Add a flight</button>

    return (
        <form className="flight-form" onSubmit={handleSubmit}>
            <label>Flight number <input name="flightNo" placeholder="CX3170" defaultValue={saved?.flightNo} required /></label>
            <div className="pair">
                <AirportInput name="origin" label="From" placeholder="HKG or city" defaultValue={saved?.origin} required />
                <AirportInput name="destination" label="To" placeholder="ANC or city" defaultValue={saved?.destination} required />
            </div>
            <div className="pair">
                <label>Departure date <input name="depDate" type="date" defaultValue={dep.slice(0, 10)} required /></label>
                <label>Time (24 h) <input name="depTime" placeholder="14:30" defaultValue={dep.slice(11, 16)} inputMode="numeric" pattern={TIME_PATTERN} title="24-hour time, such as 14:30 or 1430" required /></label>
            </div>
            <div className="pair">
                <label>Arrival (optional) <input name="arrDate" type="date" defaultValue={arr.slice(0, 10)} /></label>
                <label>Time (24 h) <input name="arrTime" placeholder="06:15" defaultValue={arr.slice(11, 16)} inputMode="numeric" pattern={TIME_PATTERN} title="24-hour time, such as 14:30 or 1430" /></label>
            </div>
            <label>Times are in
                <select value={zone} onChange={handleZone}>
                    <option value="airport">Airport local time</option>
                    <option value="utc">UTC (roster)</option>
                    <option value="device">This device's time zone</option>
                </select>
            </label>
            <div className="pair">
                <button type="submit">Save</button>
                <button type="button" onClick={onClose ?? (() => setOpen(false))}>{saved ? "Cancel" : "Close"}</button>
            </div>
            {message && <p role="status">{message}</p>}
        </form>
    )
}