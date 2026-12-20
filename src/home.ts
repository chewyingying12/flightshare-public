import CITIES from "./cities.json"
import type { FlightResponse } from "../worker/types"


export interface City {
  name: string
  country: string
  lat: number
  lon: number
}

function simplify(text: string): string {
    return text.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
}

export function searchCities(text: string): City[] {
    const search = simplify(text)
    if (search.length < 2) return []                  // fewer than 2 letters
    return CITIES.filter(city => simplify(city.name).startsWith(search)).slice(0, 8)
}

export interface Home {
    name: string
    lat: number
    lon: number
    color: string
  
}

export const COLORS = ["#e63946", "#1d6fd1", "#2a9d4b", "#0e7490", "#be185d", "#a16207", "#374151", "#65a30d"]


export const HOMES: Home[] = ["London", "Hong Kong", "Singapore"].map((name, i) => {
    const city = searchCities(name)[0]      // the biggest city with that name
    return { name: city.name, lat: city.lat, lon: city.lon, color: COLORS[i] }
})


export function addHome(homes: Home[], city: City): Home[] {
    if (homes.some(home => home.lat === city.lat && home.lon === city.lon)) return homes      // already there: same lat and lon
    const color = COLORS.find(color => !homes.some(home => home.color === color)) ?? COLORS[0]
    return [...homes, { name: city.name, lat: city.lat, lon: city.lon, color }]
}

//save the homes to local storage, so they are remembered across page reloads
const STORAGE_KEY = "homes"

export function saveHomes(homes: Home[]) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(homes))
}

export function loadHomes(): Home[] {
    try {
        const saved = localStorage.getItem(STORAGE_KEY)   // null if nothing is saved
        return saved ? JSON.parse(saved) : HOMES
    } catch {
        return HOMES      // the saved text was broken
    }
}

const KEEP_MS = 12 * 60 * 60 * 1000                        // 12 hours in ms

export function saveFlight(callsign: string, flight: FlightResponse) {
    localStorage.setItem(`flight:${callsign}`, JSON.stringify(flight))      // same idea as saveHomes
}

export function loadFlight(callsign: string): FlightResponse | null {
    try {
        const saved = localStorage.getItem(`flight:${callsign}`)          // same key as above
        if (!saved) return null
        const flight = JSON.parse(saved)
        return Date.now() - flight.updatedAt < KEEP_MS ? flight : null
    } catch {
        return null                                       // the saved text was broken
    }
}