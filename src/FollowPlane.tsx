import { useEffect } from "react"
import { useMap } from "@vis.gl/react-maplibre"
import { viewBounds } from "./viewBounds";
import type { Airport } from "../worker/types.ts"

export function FollowPlane ({lat, lon, destination}: {lat: number, lon: number, destination?: Airport}) {
    const { current: map } = useMap()
    useEffect( ()=>{
        const isPhone = window.innerWidth <= 700
        map?.fitBounds(viewBounds({ lat, lon }, destination), {
            padding: isPhone
                // leave room for the sheet at its middle height, so it never covers the plane there
                ? { top: Math.min(160, window.innerHeight * 0.2), bottom: window.innerHeight * 0.55, left: 70, right: 70 }
                : { top: 80, bottom: 80, left: 420, right: 80 },
            maxZoom: 5,
            duration: 1500,
        })
    },[map, lat, lon, destination]) 

    return null
}