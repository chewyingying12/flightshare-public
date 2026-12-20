import { describe, expect, it } from "vitest";
import { goesEast, greatCircle, viewBounds } from "./viewBounds";

const LHR = { lat: 51.47, lon: -0.46 };
const JFK = { lat: 40.64, lon: -73.78 };
const HKG = { lat: 22.31, lon: 113.92 };
const ANC = { lat: 61.17, lon: -149.98 };

describe("viewBounds", () => {
    it("returns [west, south] then [east, north]", () => {
        // plane over the Great Lakes, flying to New York
        expect(viewBounds({ lat: 46.71, lon: -84.84 }, JFK)).toEqual([[-84.84, 40.64], [-73.78, 46.71]]);
    });

    it("sorts the corners when the destination is west of the plane", () => {
        expect(viewBounds({ lat: 46.71, lon: -84.84 }, ANC)).toEqual([[-149.98, 46.71], [-84.84, 61.17]]);
    });

    it("goes west over the Pacific from Alaska to Hong Kong", () => {
        const [[west, south], [east, north]] = viewBounds({ lat: 60, lon: -160 }, HKG);
        expect(west).toBeCloseTo(-246.08); // 113.92 - 360
        expect(east).toBe(-160);
        expect([south, north]).toEqual([22.31, 60]);
    });

    it("goes east over the Pacific from Japan to Anchorage", () => {
        const [[west, south], [east, north]] = viewBounds({ lat: 35, lon: 140 }, ANC);
        expect(west).toBe(140);
        expect(east).toBeCloseTo(210.02); // -149.98 + 360
        expect([south, north]).toEqual([35, 61.17]);
    });

    it("uses the plane for both corners when there is no destination", () => {
        expect(viewBounds({ lat: 35, lon: 140 })).toEqual([[140, 35], [140, 35]]);
    });
});

describe("greatCircle", () => {
    it("gives 101 points, as [lon, lat]", () => {
        const line = greatCircle(LHR, HKG);
        expect(line).toHaveLength(101);
        expect(line[0][0]).toBeCloseTo(LHR.lon);
        expect(line[0][1]).toBeCloseTo(LHR.lat);
        expect(line[100][0]).toBeCloseTo(HKG.lon);
        expect(line[100][1]).toBeCloseTo(HKG.lat);
    });

    it("keeps going west over the Pacific, without a jump", () => {
        const line = greatCircle(ANC, HKG);
        expect(line[100][0]).toBeCloseTo(-246.08); // 113.92 - 360
        for (let i = 1; i < line.length; i++) {
            expect(Math.abs(line[i][0] - line[i - 1][0])).toBeLessThan(10);
        }
    });

    it("keeps going east over the Pacific, without a jump", () => {
        const line = greatCircle(HKG, ANC);
        expect(line[100][0]).toBeCloseTo(210.02); // -149.98 + 360
        for (let i = 1; i < line.length; i++) {
            expect(Math.abs(line[i][0] - line[i - 1][0])).toBeLessThan(10);
        }
    });
});

describe("goesEast", () => {
    it("takes the shorter way round, across the Pacific too", () => {
        expect(goesEast(HKG, ANC)).toBe(true)
        expect(goesEast(ANC, HKG)).toBe(false)
        expect(goesEast(LHR, HKG)).toBe(true)
        expect(goesEast(LHR, JFK)).toBe(false)
    })
})
