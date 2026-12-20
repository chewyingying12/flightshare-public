import { Layer, Source } from "@vis.gl/react-maplibre"
import { greatCircle, type Point } from "./viewBounds"

export function RouteLine({ from, to, color, dashed }: { from: Point, to: Point, color: string, dashed: boolean }) {
    return (
        <Source type="geojson" data={{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: greatCircle(from, to) } }}>
            <Layer type="line" paint={{ "line-color": color, "line-width": 3, "line-dasharray": dashed ? [2, 2] : [1] }} />
        </Source>
    )
}