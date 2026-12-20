import type { Flight, Derived, Route, Trip, Airport } from "./types.ts"

export const EARTHRADIUS = 6371 //km

//take in lat1, lon1, lat2, lon2 and derive distance in KM out
export function distanceTwoPoints (lat1: number, lon1: number, lat2: number, lon2: number): number {
    
    const latDiff = toRad(lat2) - toRad(lat1)
    const lonDiff = toRad(lon2) - toRad(lon1)
    const a = Math.sin(latDiff/2)**2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(lonDiff/2)**2
    const c = 2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a))
    const distance = EARTHRADIUS * c
    return distance
}   

export function toRad (deg:number): number {
    return deg*Math.PI/180
}

export function kmToNm (km: number): number {
    return km/1.852
}

export type FlightPhase = "parked" | "taxi" | "on ground" | "climb" | "descent" | "cruise" | "on air"

export const LEVEL_RATE_FPM = 500       // |vertical rate| within this = level
export const CRUISE_MIN_ALT_FT = 10000  // level flight above this = cruise
export const STOP_SPEED_KT = 2          // on ground, below this = parked
export const TAXI_SPEED_KT = 30         // on ground, below this = taxi

// "on ground" = on ground, speed unknown or too fast to be taxiing
// "on air" = airborne but unclear (vertical rate unknown, or level below cruise altitude)
export function derivePhase (onGround: boolean, altitude: number, groundSpeed?: number, verticalRate?: number): FlightPhase {
    if (onGround) {
        if (groundSpeed === undefined) return "on ground"
        if (groundSpeed < STOP_SPEED_KT) return "parked"
        if (groundSpeed < TAXI_SPEED_KT) return "taxi"
        return "on ground"
    }

    if (verticalRate === undefined) return "on air"
    if (verticalRate > LEVEL_RATE_FPM) return "climb"
    if (verticalRate < -LEVEL_RATE_FPM) return "descent"
    if (altitude > CRUISE_MIN_ALT_FT) return "cruise"
    return "on air"
}

export function deriveEtaMinutes(distanceKm: number, groundSpeed?: number): number | undefined {
    /*
    Function: Derive the ETA to destination by dividing distance to destination by ground speed.
    Inputs: 
        1. ground speed in knots
        2. distance in km  
    Operation: time = distanceNm/ ground speed (in knots)
    Returns ETA in minutes, or undefined if speed is missing or not positive, or distance is negative
    */

    if (groundSpeed === undefined) {
        return undefined
    }
    if (distanceKm >= 0 && groundSpeed > 0)
        return  (kmToNm(distanceKm)/groundSpeed)*60 //return in minutes

    return undefined
}

export function deriveAll(flightAPI: Flight): Derived {
    const phase = derivePhase(flightAPI.onGround, flightAPI.altitude, flightAPI.groundSpeed, flightAPI.verticalRate)
    return {phase}
}

export function deriveTrip(flight: Flight, route: Route | null): Trip | undefined {
    const origin = route?.origin
    const destination = route?.destination
    if (!destination) return undefined

    const remainingkm = distanceTwoPoints(flight.lat, flight.lon, destination.lat, destination.lon)
    const etaMin = deriveEtaMinutes(remainingkm, flight.groundSpeed)
    if (!origin) return {remainingKm: remainingkm, etaMin}

    const flownKm = distanceTwoPoints(origin.lat, origin.lon, flight.lat, flight.lon)
    const progress = flownKm/(flownKm + remainingkm)

    return {remainingKm: remainingkm, etaMin, flownKm, progress}
}

// the direction from place 1 to place 2, in degrees: 0 north, 90 east, 180 south, 270 west
export function bearingTwoPoints(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const lonDiff = toRad(lon2 - lon1)
    const y = Math.sin(lonDiff) * Math.cos(toRad(lat2))
    const x = Math.cos(toRad(lat1)) * Math.sin(toRad(lat2)) - Math.sin(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.cos(lonDiff)
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360
}

// the angle between two directions, never more than 180. 350 and 10 are 20 apart, not 340
export function angleBetween(a: number, b: number): number {
    const diff = Math.abs(a - b)
    return diff > 180 ? 360 - diff : diff
}

// true if the plane is flying towards the origin and away from the destination
export function isBackwards(flight: Flight, route: Route): boolean {
    const { origin, destination } = route
    if (!origin || !destination || flight.heading === undefined || flight.onGround) return false

    const toOrigin = bearingTwoPoints(flight.lat, flight.lon, origin.lat, origin.lon)
    const toDestination = bearingTwoPoints(flight.lat, flight.lon, destination.lat, destination.lon)
    return angleBetween(flight.heading, toOrigin) < 90 && angleBetween(flight.heading, toDestination) > 90
}

// how many extra km it is to go from origin to destination through the plane
function detourKm(flight: Flight, origin: Airport, destination: Airport): number {
    const toPlane = distanceTwoPoints(origin.lat, origin.lon, flight.lat, flight.lon)
    const fromPlane = distanceTwoPoints(flight.lat, flight.lon, destination.lat, destination.lon)
    const direct = distanceTwoPoints(origin.lat, origin.lon, destination.lat, destination.lon)
    return toPlane + fromPlane - direct
}

export function pickLeg(flight: Flight, stops: Airport[]): { origin: Airport, destination: Airport } {
    const legs = stops.slice(1).map((destination, i) => ({ origin: stops[i], destination }))
    return legs.sort((a, b) => detourKm(flight, a.origin, a.destination) - detourKm(flight, b.origin, b.destination))[0]
}