import { useState, useEffect } from 'react'
import './App.css'
import FlightMap from './FlightMap'
import { Legend } from './Legend.tsx'
import { FlightInput } from './FlightInput.tsx'
import { FlightDetails } from './FlightDetails.tsx'
import type { Home } from './home.ts'
import { loadHomes, saveHomes, loadFlight, saveFlight } from './home.ts'
import { bestPosition, flightToSave, formatWait, isCurrent, isSameFlight, pastFlights, pickFlight, upcomingFlights } from './viewBounds.ts'
import { findAirport } from '../worker/airports.ts'
import type { FlightResponse, SavedFlight } from '../worker/types.ts'
import { FlightForm, FlightList } from './FlightForm.tsx'
import { WhereNow } from './WhereNow.tsx'
import { DEFAULT_NAME } from '../worker/person.ts'

const POLLTIME = 20000

function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function App() {
  const [typed, setTyped] = useState<string | null>(null)      // a number from the search box
  const [flight, setFlight] = useState<FlightResponse | null>(null)

  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 8000)
    return () => clearInterval(id)
  }, [])

  const [error, setError] = useState<string | null>(null)
  const [following, setFollowing] = useState<boolean>(true)

  const [homes, setHomes] = useState<Home[]>(loadHomes)
  useEffect(() => {
    saveHomes(homes)
  }, [homes])

  // whose flights these are (PERSON_NAME on the server)
  const [name, setName] = useState(DEFAULT_NAME)
  useEffect(() => {
    fetch("/api/config")
      .then(response => response.ok ? response.json() : null)
      .then(config => { if (config?.name) setName(config.name) })
      .catch(() => {})
  }, [])

  const [flights, setFlights] = useState<SavedFlight[]>([])
  const [reload, setReload] = useState(0)

  // what to track: the typed number, otherwise the saved flight if it is happening now
  const saved = pickFlight(flights, now)
  const current = saved && isCurrent(saved, now) ? saved : undefined
  const callsign = typed ?? current?.flightNo ?? null
  const tracked = typed ? undefined : current        // the saved flight, when that is what we show
  const route = tracked ? `&from=${tracked.origin}&to=${tracked.destination}` : ""
  const url = callsign ? `/api/flight?callsign=${callsign}${route}` : null

  const position = bestPosition(flight, tracked, now)
  const origin = flight?.route?.origin ?? (tracked && findAirport(tracked.origin))
  const destination = flight?.route?.destination ?? (tracked && findAirport(tracked.destination))

  const upcoming = upcomingFlights(flights, now)
  const past = pastFlights(flights, now)

  // tracking something else: start again with what we remember about it
  const [lastUrl, setLastUrl] = useState<string | null>(null)
  if (url !== lastUrl) {
    setLastUrl(url)
    const remembered = callsign ? loadFlight(callsign) : null
    setFlight(remembered && tracked && !isSameFlight(remembered, tracked) ? null : remembered)
    setError(null)
    setFollowing(true)
  }

  useEffect(() => {
    //setup: fetchData and setinterval
    if (callsign === null || url === null) return
    const controller = new AbortController()
    const fetchData = async () => {
      try {
        const response = await fetch(url, {signal: controller.signal})
        if (!response.ok) {
          throw new Error("HTTP error " + response.status)
        }
        const data = await response.json()
        setFlight(data)
        saveFlight(callsign, data)
        setError(null)
      } catch (err: unknown) {
        if (err instanceof DOMException && err.name === "AbortError") return
        setError(getErrorMessage(err))
      }
    }
    fetchData()
    const id = setInterval(fetchData, POLLTIME)

    return () => {
      //stop the interval and abort once the effect re-runs
      clearInterval(id)
      controller.abort()
    }
  }, [callsign, url])

  useEffect(() => {
    const fetchFlights = async () => {
      try {
        const response = await fetch("/api/flights")
        if (response.ok) setFlights(await response.json())
      } catch (err: unknown) {
        console.error(err)
      }
    }
    fetchFlights()
  }, [reload])
  const reloadFlights = () => setReload(count => count + 1)

  // a typed flight that is in the feed: he is flying it, so save it and track it
  const toSave = typed && flight && typed !== current?.flightNo ? flightToSave(typed, flight, now) : null
  const handleSave = async () => {
    if (!toSave) return
    try {
      const response = await fetch("/api/flights", { method: "POST", body: JSON.stringify(toSave) })
      if (!response.ok) {
        window.alert("Could not save: " + (await response.json()).error)
        return
      }
      setFlights(await (await fetch("/api/flights")).json())    // the new list first, so it tracks straight away
      setTyped(null)
    } catch {
      window.alert("Could not save. Check your connection.")
    }
  }

  return (
    <div className="app">
      <div className="map-layer">
        <FlightMap flight={flight} origin={origin} destination={destination} following={following} onFollowingChange={setFollowing} homes={homes} position={position} />
      </div>
      <div className="overlay">
        <div className="card search">
          <FlightInput onTrack={setTyped} />
        </div>
        <div className="cards">
          <div className="sheet">
            <div className="card">
              {typed && saved && (
                <div className="own-flight">
                  <p>{current ? `${name} is flying ${saved.flightNo}` : `${name}'s next flight: ${saved.flightNo} in ${formatWait((Date.parse(saved.depAt) - now) / 60000)}`}</p>
                  <button type="button" onClick={() => setTyped(null)}>Track this</button>
                </div>
              )}
              {toSave && (
                <div className="own-flight">
                  <p>Is {name} flying {toSave.flightNo}?</p>
                  <button type="button" onClick={handleSave}>Save and track</button>
                </div>
              )}
              <FlightDetails flight={flight} error={error} callsign={callsign} position={position} now={now} next={saved} origin={origin} destination = {destination} />
            </div>
            <div className="card">
              <WhereNow name={name} flights={flights} now={now} />
            </div>
            <div className="card">
              <details className="fold">
                <summary>Saved flights ({upcoming.length})</summary>
                <FlightForm onSaved={reloadFlights} />
                <FlightList flights={upcoming} onChange={reloadFlights} />
              </details>
              {past.length > 0 && (
                <details className="fold">
                  <summary>Past flights ({past.length})</summary>
                  <FlightList flights={past} onChange={reloadFlights} />
                </details>
              )}
            </div>

            <div className="card">
              <Legend position={position} homes={homes} onHomesChange={setHomes} now={now} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default App
