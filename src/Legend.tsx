import { useState } from "react"
import type { Position } from "./viewBounds"
import type { Home, City } from "./home"
import { addHome, searchCities } from "./home"
import { distanceTwoPoints } from "../worker/derive"
import { clockNear } from "./where"

export function Legend ({position, homes, onHomesChange, now}: {position: Position | null, homes: Home[], onHomesChange: (homes: Home[]) => void, now: number}) {
    const [text, setText] = useState("")
    const matches = text ? searchCities(text) : []

    const handleAdd = (city: City) => {
        onHomesChange(addHome(homes, city))                  // the list with this city added
        setText("")                                         // empty the box
    }

    const handleRemove = (home: Home) => {
        onHomesChange(homes.filter(other => other !== home))    // the list with this home removed
    }

    return (
        <div>
            {homes.map(home => (
                <div key={`${home.lat},${home.lon}`} className="home-row">
                    <span className="swatch" style={{ background: home.color }} />
                    {home.name}
                    <span className="local-time">{clockNear(home.lat, home.lon, now)}</span>
                    {position && `: ${position.mode === "estimated" || position.mode === "schedule" ? "about " : ""}${Math.round(distanceTwoPoints(home.lat, home.lon, position.lat, position.lon))} km`}
                    <button type="button" aria-label={`Remove ${home.name}`} onClick={() => handleRemove(home)}>✕</button>
                </div>
            ))}

            <input
                className="add-home"
                aria-label="Add a home base"
                placeholder="Add a city, e.g. Tokyo"
                value={text}
                onChange={(e) => setText(e.target.value)}
            />
            <div className="matches">
                {matches.map(city => (
                    <button key={`${city.lat},${city.lon}`} type="button" onClick={() => handleAdd(city)}>
                        {city.name}, {city.country}
                    </button>
                ))}
            </div>
            <p className="credit">Cities from <a href="https://www.geonames.org">GeoNames</a> (<a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a>)</p>
            <p className="credit">Airports from <a href="https://ourairports.com">OurAirports</a> and <a href="https://github.com/mwgg/Airports">mwgg/Airports</a> (MIT)</p>
            <p className="credit">Live flights from <a href="https://adsb.fi">adsb.fi</a> and <a href="https://adsb.lol">adsb.lol</a></p>
        </div>
    )
}
