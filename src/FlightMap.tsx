import { Map, Marker, NavigationControl } from "@vis.gl/react-maplibre";
import { setWorkerUrl } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url";
import "maplibre-gl/dist/maplibre-gl.css";
import { FollowPlane } from "./FollowPlane.tsx";
import type { Home } from "./home";
import { HomeIcon, AirportPin } from "./MapIcons";
import {RouteLine} from "./DrawLines.tsx"
import { goesEast, type Position } from "./viewBounds"
import { distanceTwoPoints } from "../worker/derive"


setWorkerUrl(workerUrl);

import type { Airport, FlightResponse } from "../worker/types";
import planeIcon from './assets/planeIcon.png'

const MAP_STYLE = "https://tiles.openfreemap.org/styles/positron";

function FlightMap({ flight, origin, destination, following, homes, position, onFollowingChange }: { flight: FlightResponse | null, origin?: Airport, destination?: Airport, following: boolean, homes: Home[], position: Position | null, onFollowingChange: (following: boolean) => void }) {
    const bySchedule = position?.mode === "schedule"
    const heading = !bySchedule && flight?.heading ? flight.heading : destination && position && goesEast(position, destination) ? 90 : 270

    const closerToStart = origin && destination && position &&
        distanceTwoPoints(origin.lat, origin.lon, position.lat, position.lon) < distanceTwoPoints(position.lat, position.lon, destination.lat, destination.lon)
    
    const nearest = closerToStart ? origin : destination ?? origin

    return (
        
    <Map
        initialViewState={{ longitude: -0.13, latitude: 51.51, zoom: 1 }}
        mapStyle={MAP_STYLE}
        dragRotate={false}
        touchPitch={false}
        onLoad={(event) => event.target.touchZoomRotate.disableRotation()}
        onMoveStart={(event) => { if (event.originalEvent) onFollowingChange(false) }}
        onWheel={() => onFollowingChange(false)}
    >
        <NavigationControl position="top-right" showCompass={false} />
        {position && following && (
            <FollowPlane lat={position.lat} lon={position.lon} destination={nearest} />
        )}
        {position && !following && (
            <button type="button" className="recentre" onClick={() => onFollowingChange(true)}>Recentre</button>
        )}

        {flight && !bySchedule && origin && (
            <RouteLine from={origin} to={flight} color="#c2410c" dashed={false} />
        )}
        {flight && !bySchedule && destination && (
            <RouteLine from={flight} to={destination} color="#6d28d9" dashed={true} />
        )}

        {bySchedule && origin && destination && (
            <RouteLine from={origin} to={destination} color="#6d28d9" dashed={true} />
        )}

        {homes.map(home => (
            <Marker key={`${home.lat},${home.lon}`} longitude={home.lon} latitude={home.lat}>
                <HomeIcon name={home.name} color={home.color} />
            </Marker>
        ))}
        {origin && (
            <Marker longitude={origin.lon} latitude={origin.lat} anchor="bottom">
                <AirportPin kind="start" code={origin.iata} />
            </Marker>
        )}
        {destination && (
            <Marker longitude={destination.lon} latitude={destination.lat} anchor="bottom">
                <AirportPin kind="end" code={destination.iata} />
            </Marker>
        )}

        {/* last, so the plane is drawn on top of the other markers */}
        {flight && position?.mode === "estimated" && (
            <Marker longitude={flight.lon} latitude={flight.lat}>
                <span className="last-seen" />
            </Marker>
        )}
        {position && (
        <Marker longitude={position.lon} latitude={position.lat}>
            <img className={position.mode === "live" ? "" : "guess"} src={planeIcon}
                alt="Plane" style={{ width: "56px", transform: `scaleX(${heading > 0 && heading < 180 ? -1 : 1})` }} />
        </Marker>
        )}
    </Map>
  )
}

export default FlightMap
