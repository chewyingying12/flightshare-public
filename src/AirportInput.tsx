import { useEffect, useRef, useState } from "react"
import { searchAirports } from "../worker/airports"

// A box for one airport: type a code, a city or part of the name ("gatwick"), then tap a suggestion.
// The box keeps the code, so forms read it like a plain input (FormData, form.elements).
export function AirportInput({ name, label, placeholder, defaultValue, required, onPick }: {
    name: string
    label: string
    placeholder?: string
    defaultValue?: string
    required?: boolean
    onPick?: (code: string) => void       // given: tapping a suggestion also does this (the "where" box saves at once)
}) {
    const box = useRef<HTMLInputElement>(null)
    const [text, setText] = useState("")
    const matches = searchAirports(text)

    // form.reset() empties the box without telling React, so empty the suggestions too
    useEffect(() => {
        const form = box.current?.form
        const clear = () => setText("")
        form?.addEventListener("reset", clear)
        return () => form?.removeEventListener("reset", clear)
    }, [])

    const pick = (code: string) => {
        // with onPick the tap already did the job, so empty the box; otherwise keep the code for the form
        if (box.current) box.current.value = onPick ? "" : code
        setText("")
        onPick?.(code)
    }

    return (
        <div className="airport-input">
            <label>{label}
                <input ref={box} name={name} placeholder={placeholder} defaultValue={defaultValue} required={required}
                    autoComplete="off" onChange={e => setText(e.target.value)} />
            </label>
            {matches.length > 0 && (
                <div className="matches">
                    {matches.map(airport => (
                        <button key={airport.iata} type="button" onClick={() => pick(airport.iata)}>
                            <strong>{airport.iata}</strong> {airport.name}{airport.city && !airport.name?.includes(airport.city) ? `, ${airport.city}` : ""}
                        </button>
                    ))}
                </div>
            )}
        </div>
    )
}
