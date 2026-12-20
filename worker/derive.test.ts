import { describe, it, expect} from "vitest"
import { distanceTwoPoints, deriveEtaMinutes, derivePhase, STOP_SPEED_KT, TAXI_SPEED_KT,LEVEL_RATE_FPM, CRUISE_MIN_ALT_FT, deriveAll, deriveTrip, bearingTwoPoints, angleBetween, isBackwards, pickLeg} from "./derive.ts"
import type { Flight, Airport } from "./types.ts"

const LONDON_LAT = 51.51
const LONDON_LON = -0.13
const HK_LAT = 22.32
const HK_LON = 114.17
const SG_LAT = 1.35
const SG_LON = 103.82

describe("distanceTwoPoints", ()=>{
    it("check distance between London and Singapore",()=>{
        expect(distanceTwoPoints(SG_LAT,SG_LON,LONDON_LAT,LONDON_LON)).toBeCloseTo(10850,-2)
    })
    it("check that pointing to itself is zero",()=>{
        expect(distanceTwoPoints(SG_LAT,SG_LON,SG_LAT,SG_LON)).toBeCloseTo(0)
    })
    it("check A to B is same as B to A",()=>{
        expect(distanceTwoPoints(SG_LAT,SG_LON,HK_LAT,HK_LON)).toBeCloseTo(distanceTwoPoints(HK_LAT,HK_LON,SG_LAT,SG_LON))
    })
})

describe ("derivePhase",()=>{
    //derivePhase(onGround, altitude, groundSpeed?, verticalRate?)
    //on ground cases
    it("check stop case",()=>{
        expect(derivePhase(true,0,0)).toBe("parked")
    })
    it("check taxi case",()=>{
        expect(derivePhase(true,0,15)).toBe("taxi")
    })
    it("check Fast roll beyond taxi speed",()=>{
        expect(derivePhase(true,0,100)).toBe("on ground")
    })
    it("check undefined speed",()=>{
        expect(derivePhase(true,0,undefined)).toBe("on ground")
    })
    it("check just below stop limit",()=>{
        expect(derivePhase(true,0,STOP_SPEED_KT - 1)).toBe("parked")
    })
    it("check exactly at stop speed",()=>{
        expect(derivePhase(true,0,STOP_SPEED_KT)).toBe("taxi")
    })
    it("check exactly at taxi limit",()=>{
        expect(derivePhase(true,0,TAXI_SPEED_KT)).toBe("on ground")
    })
    
    //airborne case where on ground === false
    it("check undefined vertical rate",()=>{
        expect(derivePhase(false,37000,480,undefined)).toBe("on air")
    })
    it("check climbing",()=>{
        expect(derivePhase(false,20000,350,2000)).toBe("climb")
    })
    it("check descent",()=>{
        expect(derivePhase(false,20000,350,-2000)).toBe("descent")
    })
    it("check real cruise",()=>{
        expect(derivePhase(false,37000,480,0)).toBe("cruise")
    })
    it("check low and level case where vertical speed is 0 but altitude is lower than cruise",()=>{
        expect(derivePhase(false,3000,200,0)).toBe("on air")
    })
    it("check vertical rate high but altitude also high considered climb",()=>{
        expect(derivePhase(false,25000,450,2000)).toBe("climb")
    })

    //boundary cases
    it("check exactly at level rate is still level (cruise at high altitude)",()=>{
        expect(derivePhase(false,37000,480,LEVEL_RATE_FPM)).toBe("cruise")
    })
    it("check exactly at negative level rate is still level",()=>{
        expect(derivePhase(false,37000,480,-LEVEL_RATE_FPM)).toBe("cruise")
    })
    it("check just above level rate is climb",()=>{
        expect(derivePhase(false,37000,480,LEVEL_RATE_FPM + 1)).toBe("climb")
    })
    it("check just below negative level rate is descent",()=>{
        expect(derivePhase(false,37000,480,-LEVEL_RATE_FPM - 1)).toBe("descent")
    })
    it("check exactly at cruise altitude while level is on air",()=>{
        expect(derivePhase(false,CRUISE_MIN_ALT_FT,480,0)).toBe("on air")
    })
    it("check just above cruise altitude while level is cruise",()=>{
        expect(derivePhase(false,CRUISE_MIN_ALT_FT + 1,480,0)).toBe("cruise")
    })
})

describe("deriveEtaMinutes",()=>{
    it("check both known values",()=>{
        expect(deriveEtaMinutes(1852,500)).toBe(120)
    })
    it("check if distance is zero",()=>{
        expect(deriveEtaMinutes(0,450)).toBe(0)
    })
    it("check if speed is zero",()=>{
        expect(deriveEtaMinutes(1000,0)).toBe(undefined)
    })
    it("check if speed is undefined",()=>{
        expect(deriveEtaMinutes(1000,undefined)).toBe(undefined)
    })
    it("check if speed is negative",()=>{
        expect(deriveEtaMinutes(1000,-10)).toBe(undefined)
    })
    it("check distance is negative",()=>{
        expect(deriveEtaMinutes(-1000,10)).toBe(undefined)
    })
    it("check faster speed is shorter time",()=>{
        const fast = deriveEtaMinutes(1000,500)
        const slow = deriveEtaMinutes(1000,450)
        if (fast === undefined || slow === undefined) throw new Error("expected an ETA")
        expect(fast).toBeLessThan(slow)
    })
})


describe("deriveAll", ()=>{
    const baseFlight: Flight = {
        hex: "abc123",
        callsign: "TEST123",
        lat: 0,
        lon: 0,
        altitude: 35000,
        groundSpeed: 450,
        verticalRate: 0,
        onGround: false,
        updatedAt: 0
    }

    it("phase passes through", ()=>{
        const f = {...baseFlight, onGround: true, groundSpeed: 0, altitude: 0}
        const derived = deriveAll(f)
        expect(derived.phase).toBe("parked")
    })
})

describe("deriveTrip", ()=>{
    // everything sits on the equator, so a third of the degrees is a third of the distance
    const start: Airport = { iata: "AAA", lat: 0, lon: 0 }
    const end: Airport = { iata: "BBB", lat: 0, lon: 90 }
    const plane: Flight = {
        hex: "abc123",
        callsign: "TEST123",
        lat: 0,
        lon: 30,
        altitude: 35000,
        groundSpeed: 500,
        onGround: false,
        updatedAt: 0
    }

    it("a third of the way along", ()=>{
        const trip = deriveTrip(plane, { origin: start, destination: end })
        expect(trip?.flownKm).toBeCloseTo(3336, 0)
        expect(trip?.remainingKm).toBeCloseTo(6672, 0)
        expect(trip?.progress).toBeCloseTo(1/3)
    })
    it("time to land uses the distance left", ()=>{
        const trip = deriveTrip(plane, { origin: start, destination: end })
        expect(trip?.etaMin).toBeCloseTo(432.3, 0)
    })
    it("progress is 0 at the origin and 1 at the destination", ()=>{
        const route = { origin: start, destination: end }
        expect(deriveTrip({ ...plane, lon: 0 }, route)?.progress).toBeCloseTo(0)
        expect(deriveTrip({ ...plane, lon: 90 }, route)?.progress).toBeCloseTo(1)
    })
    it("only the destination known: distance left, but no progress", ()=>{
        const trip = deriveTrip(plane, { destination: end })
        expect(trip?.remainingKm).toBeCloseTo(6672, 0)
        expect(trip?.etaMin).toBeDefined()
        expect(trip?.flownKm).toBeUndefined()
        expect(trip?.progress).toBeUndefined()
    })
    it("no speed: everything except the time to land", ()=>{
        const trip = deriveTrip({ ...plane, groundSpeed: undefined }, { origin: start, destination: end })
        expect(trip?.etaMin).toBeUndefined()
        expect(trip?.progress).toBeCloseTo(1/3)
    })
    it("no destination or no route gives undefined", ()=>{
        expect(deriveTrip(plane, { origin: start })).toBeUndefined()
        expect(deriveTrip(plane, null)).toBeUndefined()
    })
})

describe("bearingTwoPoints", ()=>{
    it("north is 0, east is 90, south is 180, west is 270", ()=>{
        expect(bearingTwoPoints(0, 0, 10, 0)).toBeCloseTo(0)
        expect(bearingTwoPoints(0, 0, 0, 10)).toBeCloseTo(90)
        expect(bearingTwoPoints(10, 0, 0, 0)).toBeCloseTo(180)
        expect(bearingTwoPoints(0, 10, 0, 0)).toBeCloseTo(270)
    })
    it("goes the short way over the Pacific", ()=>{
        expect(bearingTwoPoints(0, 170, 0, -170)).toBeCloseTo(90)
    })
})

describe("angleBetween", ()=>{
    it("is never more than 180", ()=>{
        expect(angleBetween(90, 60)).toBe(30)
        expect(angleBetween(60, 90)).toBe(30)
        expect(angleBetween(350, 10)).toBe(20)
        expect(angleBetween(0, 180)).toBe(180)
    })
})

describe("isBackwards", ()=>{
    const ANC: Airport = { iata: "ANC", lat: 61.1744, lon: -149.996 }
    const HKG: Airport = { iata: "HKG", lat: 22.3089, lon: 113.915 }
    const route = { origin: ANC, destination: HKG }
    // the real CX3170 on 17 Dec 2026, south of Japan. adsbdb said ANC -> HKG.
    const cx3170: Flight = {
        hex: "780231",
        callsign: "CPA3170",
        lat: 32.58,
        lon: 133.48,
        altitude: 31000,
        groundSpeed: 615,
        heading: 63.85,
        verticalRate: 0,
        onGround: false,
        updatedAt: 0
    }

    it("CX3170 was flying away from its destination", ()=>{
        expect(isBackwards(cx3170, route)).toBe(true)
    })
    it("the swapped route is fine", ()=>{
        expect(isBackwards(cx3170, { origin: HKG, destination: ANC })).toBe(false)
    })
    it("pointing at the destination is fine", ()=>{
        expect(isBackwards({ ...cx3170, heading: 245 }, route)).toBe(false)
    })
    it("pointing away from both airports is not a swap", ()=>{
        expect(isBackwards({ ...cx3170, heading: 150 }, route)).toBe(false)
    })
    it("can't tell without a heading", ()=>{
        expect(isBackwards({ ...cx3170, heading: undefined }, route)).toBe(false)
    })
    it("can't tell on the ground", ()=>{
        expect(isBackwards({ ...cx3170, onGround: true }, route)).toBe(false)
    })
    it("can't tell with only one airport", ()=>{
        expect(isBackwards(cx3170, { destination: HKG })).toBe(false)
        expect(isBackwards(cx3170, { origin: ANC })).toBe(false)
    })
})

describe("pickLeg", ()=>{
    const HKG: Airport = { iata: "HKG", lat: 22.3089, lon: 113.915 }
    const ANC: Airport = { iata: "ANC", lat: 61.1744, lon: -149.996 }
    const MIA: Airport = { iata: "MIA", lat: 25.7932, lon: -80.2906 }
    const plane = (lat: number, lon: number, heading?: number): Flight =>
        ({ hex: "780231", callsign: "CPA3170", lat, lon, heading, altitude: 31000, onGround: false, updatedAt: 0 })

    it("south of Japan: Hong Kong to Anchorage", ()=>{
        expect(pickLeg(plane(32.58, 133.48, 63.85), [HKG, ANC, MIA])).toEqual({ origin: HKG, destination: ANC })
    })
    it("over the middle of the US: Anchorage to Miami", ()=>{
        expect(pickLeg(plane(45, -100, 135), [HKG, ANC, MIA])).toEqual({ origin: ANC, destination: MIA })
    })
    it("works without a heading", ()=>{
        expect(pickLeg(plane(45, -100), [HKG, ANC, MIA])).toEqual({ origin: ANC, destination: MIA })
    })
    it("landing in Anchorage: still the first part", ()=>{
        expect(pickLeg(plane(60.5, -152.5, 60), [HKG, ANC, MIA])).toEqual({ origin: HKG, destination: ANC })
    })
    it("just after leaving Anchorage: the second part", ()=>{
        expect(pickLeg(plane(60.8, -147, 110), [HKG, ANC, MIA])).toEqual({ origin: ANC, destination: MIA })
    })
})
