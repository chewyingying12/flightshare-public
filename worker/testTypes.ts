import { toFlight, fetchFlight } from './adsblol.ts'
import { toICAOCallsign } from './airlines.ts'


console.log(toFlight({ hex: "4d23fc", flight: "RYR38LU ", lon: -0.916824,
alt_baro: "ground", gs: 469.2, track: 300.34, baro_rate: 0, seen_pos: 0.173
}, 1792453936000))

console.log("SQ322 test", toICAOCallsign("BA 3322"))
console.log("empty string test", toICAOCallsign(""))

console.log("test fetch", await fetchFlight("SIA726"))
console.log("not flying", await fetchFlight("SIA524"))
console.log("bad callsign", await fetchFlight("zzz726"))
//console.log("convert callsign", await fetchFlight("SQ726"))


