import { pointAlong, type Point } from "../worker/position"

// the flight rules moved to worker/position.ts; this line passes them on, so imports from "./viewBounds" still work
export * from "../worker/position"


export function viewBounds(plane: Point, destination?: Point): [[number, number], [number, number]] {
    //use plane as a point if there is no destination    
    const end = destination ?? plane

    let endLon = end.lon
    if (end.lon - plane.lon > 180) endLon -= 360
    if (end.lon - plane.lon < -180) endLon += 360
    
    const west = Math.min(plane.lon, endLon)
    const east = Math.max(plane.lon, endLon)
    const south = Math.min(plane.lat, end.lat)
    const north = Math.max(plane.lat, end.lat)
    
    return [[west, south], [east, north]]

}


// is it shorter to fly east? Across the Pacific too
export function goesEast(from: Point, to: Point): boolean {
    return (to.lon - from.lon + 360) % 360 < 180
}

const STEPS = 100

/*
greatCircle: the whole path as a list of [lon, lat] points, ready for MapLibre.

Formula: point i is pointAlong(from, to, i / STEPS), for i = 0 to 100 (so 101 points).
Longitude jumps between -180 and 180 in the Pacific. If a point is more than 180 degrees
from the previous one, add or subtract 360 so the line carries on without a jump.
*/
export function greatCircle(from: Point, to: Point): [number, number][] {
    const line: [number, number][] = []
    let previousLon = from.lon

    for (let i = 0; i <= STEPS; i++) {
        const point = pointAlong(from, to, i / STEPS)
        let lon = point.lon
        if (lon - previousLon > 180) lon -= 360
        if (lon - previousLon < -180) lon += 360
        line.push([lon, point.lat])
        previousLon = lon
    }
    return line
}
