import { useEffect, useState } from "react"
import { formatAgo } from "./viewBounds"
import { clockAt, usualAirports } from "./where"
import { AirportInput } from "./AirportInput"
import type { SavedFlight } from "../worker/types"

// what GET /api/where answers
interface Where {
    code: string
    city: string
    source: "manual" | "flight" | "default"
    setAt?: string
}

// the grey line under the city: why we think he is there
function whyText(where: Where, now: number): string {
    if (where.source === "manual" && where.setAt) return `set by hand ${formatAgo((now - Date.parse(where.setAt)) / 60000)} ago`
    if (where.source === "flight") return "where his last flight landed"
    return "home base, not confirmed"
}

// "Where is he now?": the desk screen shows this city's clock between flights
export function WhereNow({ name, flights, now }: { name: string, flights: SavedFlight[], now: number }) {
    const [where, setWhere] = useState<Where | null>(null)
    const [message, setMessage] = useState("")

    // read it again whenever the flights change: a landing can move him
    useEffect(() => {
        fetch("/api/where")
            .then(response => response.ok ? response.json() : null)
            .then(setWhere)
            .catch(() => setWhere(null))
    }, [flights])

    // true when the server took it
    const setPlace = async (code: string): Promise<boolean> => {
        try {
            const response = await fetch("/api/where", { method: "PUT", body: JSON.stringify({ code }) })
            const reply = await response.json()
            if (!response.ok) {
                setMessage(reply.error)        // "unknown airport: XYZ"
                return false
            }
            setWhere(reply)
            setMessage("")
            return true
        } catch {
            setMessage("Could not save. Check your connection.")
            return false
        }
    }

    const handleSubmit = (e: React.SubmitEvent<HTMLFormElement>) => {
        e.preventDefault()
        const form = e.currentTarget
        const code = String(new FormData(form).get("code")).trim()
        if (code) setPlace(code).then(saved => { if (saved) form.reset() })
    }

    return (
        <details className="fold">
            <summary>
                {where ? <>{name} is in <strong>{where.city}</strong> ({where.code}){clockAt(where.code, now) && <span className="local-time">{clockAt(where.code, now)} local</span>}</> : `Where is ${name} now?`}
            </summary>
            {where && <p className="where-why">{whyText(where, now)}</p>}
            <div className="where-quick">
                {usualAirports(flights).map(code => (
                    <button key={code} type="button" aria-pressed={where?.code === code} onClick={() => setPlace(code)}>{code}</button>
                ))}
            </div>
            <form className="flight-form where-form" onSubmit={handleSubmit}>
                <div className="pair">
                    <AirportInput name="code" label="Other airport" placeholder="Gatwick, Tokyo or LGW" required
                        onPick={code => { setPlace(code) }} />
                    <button type="submit">Set</button>
                </div>
                {message && <p role="status">{message}</p>}
            </form>
        </details>
    )
}
