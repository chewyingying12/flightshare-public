import type { FlightPhase } from "./derive.ts"

export interface Flight {
    hex: string
    callsign: string
    registration?: string
    lat: number
    lon: number
    altitude: number            //feet, 0 if ground, used barometric
    groundSpeed?: number        //knots
    heading?: number            //degrees
    verticalRate?: number       //feet per min
    onGround: boolean
    aircraftType?: string
    squawk?: string
    updatedAt: number           //in ms since 1970, time of last position
}

export interface Derived {
    phase: FlightPhase
    trip?: Trip                 //only when the destination is known
}

export interface Trip {
    remainingKm: number         //plane to destination, straight line
    etaMin?: number             //needs the ground speed
    flownKm?: number            //origin to plane, straight line. Needs the origin
    progress?: number           //0 to 1. Needs the origin
}

export type FlightResponse = Flight & {derived: Derived, route?: FlightRoute}

export interface Airport {
    iata: string
    icao?: string
    name?: string
    city?: string               // "London": only for the airports in our list
    lat: number
    lon: number
    tz?: string                 //time zone, such as "Asia/Hong_Kong". Only for the airports in our list
}

export interface Route {
    origin?: Airport
    destination?: Airport
    stops?: Airport[]     //every stop of the whole trip, when we know them

}

// the route we send to the page, and where it came from
export type FlightRoute = Route & { source: "typed" | "lookup" }

export interface NewFlight {
    flightNo: string
    origin: string
    destination: string
    depAt: string
    arrAt: string | null      // like Optional[str]
}

export interface SavedFlight extends NewFlight {
    id: number
}