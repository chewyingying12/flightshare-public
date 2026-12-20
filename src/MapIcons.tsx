// The small pictures drawn on the map. Icon shapes are from Google's Material Icons (Apache 2.0).

const HOUSE = "M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z"
const TAKE_OFF = "M2.5 19h19v2h-19zm19.57-9.36c-.21-.8-1.04-1.28-1.84-1.06L14.92 10l-6.9-6.43-1.93.51 4.14 7.17-4.97 1.33-1.97-1.54-1.45.39 1.82 3.16.77 1.33 1.6-.43 5.31-1.42 4.35-1.16L21 11.49c.81-.23 1.28-1.05 1.07-1.85z"
const LANDING = "M2.5 19h19v2h-19zm7.18-5.73l4.35 1.16 5.31 1.42c.8.21 1.62-.26 1.84-1.06.21-.8-.26-1.62-1.06-1.84l-5.31-1.42-2.76-9.02L10.12 2v8.28L5.15 8.95l-.93-2.32-1.45-.39v5.17l1.6.43 5.31 1.43z"

// A house in the home base's own colour.
export function HomeIcon({ name, color }: { name: string, color: string }) {
    return (
        <svg className="home-icon" viewBox="0 0 24 24" role="img" aria-label={name}>
            <title>{name}</title>
            <path d={HOUSE} fill={color} />
        </svg>
    )
}

// A big pin that says START or END, with the airport code. Its point touches the airport.
export function AirportPin({ kind, code }: { kind: "start" | "end", code: string }) {
    return (
        <div className={`airport-pin ${kind}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d={kind === "start" ? TAKE_OFF : LANDING} fill="currentColor" />
            </svg>
            <span>{kind === "start" ? "START" : "END"} {code}</span>
        </div>
    )
}
