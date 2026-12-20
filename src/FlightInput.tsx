import { useState } from 'react'

const FLIGHT_PATTERN = /^(?=.*[A-Z])[A-Z0-9]{1,9}\d$/

export function FlightInput({ onTrack }: { onTrack: (callsign: string) => void }) {
    const [text, setText] = useState("")
    const [formError, setFormError] = useState<string | null>(null)

    const handleSubmit = (e: React.FormEvent<HTMLFormElement>) => {
        e.preventDefault()  //stops the browser's default behaviour of reloading the page
        const cleaned = text.replace(/\s/g, "").toUpperCase()
        if (!FLIGHT_PATTERN.test(cleaned)) {
            setFormError("Enter a valid flight number, e.g. SQ322 or CPA105")
            return
        }

        setFormError(null)
        onTrack(cleaned)
    }

    return (
        <form onSubmit={handleSubmit}>
            <label htmlFor="flight">Flight number</label>
            <input
                id="flight"
                value={text}
                onChange={(e) => {
                    setText(e.target.value)
                    setFormError(null)
                }}
                placeholder="e.g. CPA90"
            />
            <button type="submit">Track</button>
            {formError && <p role="alert">{formError}</p>}
        </form>
    )
}
