import type { Airport, FlightResponse, SavedFlight } from "../worker/types"
import type { Position } from "./viewBounds"
import { formatMinutes, formatTime, formatWait, minutesLeft, landingTime, progressOf } from "./viewBounds"

export function FlightDetails({ flight, error, callsign, position, now, next, origin, destination }: {
    flight: FlightResponse | null
    error: string | null
    callsign: string | null
    position: Position | null
    now: number
    next: SavedFlight | undefined
    origin: Airport | undefined
    destination: Airport | undefined
}) {
    // 1. nothing searched yet
    if (callsign === null) {
        if (!next) return <p>No upcoming flight. Add one below, or enter a flight number above.</p>
        const wait = (Date.parse(next.depAt) - now) / 60000
        return (
            <div>
                <p>{next.flightNo} to {next.destination} departs in {formatWait(wait)}</p>
                <p>{formatTime(next.depAt)} (your time)</p>
            </div>
        )
    }

    const progress = position && origin && destination ? progressOf(position, origin, destination) : undefined

    // 2. no signal: worked out from his times
    if (position?.mode === "schedule" && next?.arrAt) {
        const toDeparture = (Date.parse(next.depAt) - now) / 60000
        const toArrival = (Date.parse(next.arrAt) - now) / 60000
        return (
            <div>
                <p><strong>{callsign}</strong></p>
                <RouteBar origin={origin} destination={destination} progress={progress} />
                <p>Estimated from his times, no signal</p>
                {toDeparture > 0 && <p>Departs in {formatWait(toDeparture)}</p>}
                {toDeparture <= 0 && <p>{toArrival > 0 ? `About ${formatMinutes(toArrival)} to ${next.destination}` : `Should have landed at ${next.destination}`}</p>}
                {toArrival > 0 && <p>Lands {formatTime(next.arrAt)} (your time)</p>}
            </div>
        )
    }

    // 3. searched, no data yet
    if (flight === null || position === null) {
        if (error && !error.includes("404")) return <p>Could not reach the flight feed. Trying again.</p>
        if (error) return (
            <div>
                <p>{callsign} is not in the feed right now. It may be out of coverage.</p>
                {next?.flightNo === callsign && !next.arrAt && <p>Add an arrival time to see an estimate.</p>}
            </div>
        )
        return <p>Looking for {callsign}...</p>
    }

    const age = flight.updatedAt === 0 ? "unknown" : formatAge(now - flight.updatedAt) + " ago"
    const left = position.mode === "lost" ? undefined : minutesLeft(flight, now)
    const code = flight.route?.destination?.iata

    // 4. live data: flight is non-null from here on
    return (
        <div>
            <p><strong>{callsign}</strong></p>
            <RouteBar origin={origin} destination={destination} progress={progress} />
            {position.mode === "live" && <p>Live, {age}</p>}
            {position.mode === "estimated" && <p>Estimated, last seen {age}</p>}
            {position.mode === "lost" && <p>Signal lost, last seen {age}</p>}
            {left !== undefined && <p>{left === 0 ? `Should have landed at ${code}` : `About ${formatMinutes(left)} to ${code}`}</p>}
            {left !== undefined && left > 0 && <p>Lands about {formatTime(landingTime(left, now))} (your time)</p>}
            {position.mode !== "live" && <p>When last seen:</p>}
            <p>Phase: {flight.derived.phase}</p>
            <p>Altitude: {flight.altitude.toLocaleString()} ft</p>
            <p>Speed: {flight.groundSpeed !== undefined ? Math.round(flight.groundSpeed) + " kt" : "unknown"}</p>
        </div>
    )
}

// LHR ----- HKG, filled up to where he is
function RouteBar({ origin, destination, progress }: {
    origin: Airport | undefined
    destination: Airport | undefined
    progress: number | undefined
}) {
    if (!origin || !destination) return null
    return (
        <div className="route">
            <strong>{origin.iata}</strong>
            <progress value={progress ?? 0} aria-label="How far along the flight is" />
            <strong>{destination.iata}</strong>
        </div>
    )
}

//format helper
function formatAge(ms: number): string {
    // under 60 s → seconds, otherwise minutes
    const noneg = Math.max(0, ms)
    if (noneg < 60 * 1000) {
        return Math.floor(noneg / 1000) + " sec"
    }
    return formatMinutes(noneg / 60000)
}
