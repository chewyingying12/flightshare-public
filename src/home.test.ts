import { beforeEach, describe, expect, it, vi } from "vitest";
import { addHome, COLORS, HOMES, loadFlight, loadHomes, saveFlight, saveHomes, searchCities } from "./home";
import type { FlightResponse } from "../worker/types";

describe("searchCities", () => {
    it("finds a city, ignoring capitals and spaces around it", () => {
        expect(searchCities("  toKYo ")[0]).toEqual({ name: "Tokyo", country: "Japan", lat: 35.69, lon: 139.69 });
    });

    it("works before you finish typing", () => {
        expect(searchCities("singa").map(city => city.name)).toContain("Singapore");
    });

    it("puts the biggest city first", () => {
        const cities = searchCities("london");
        expect(cities[0].country).toBe("United Kingdom");
        expect(cities[1].country).toBe("Canada");
    });

    it("ignores accents", () => {
        expect(searchCities("sao paulo")[0].name).toBe("São Paulo");
        expect(searchCities("Zürich")[0].name).toBe("Zürich");
    });

    it("gives 8 cities at most", () => {
        expect(searchCities("san")).toHaveLength(8);
    });

    it("gives nothing for fewer than 2 letters", () => {
        expect(searchCities("")).toEqual([]);
        expect(searchCities(" l ")).toEqual([]);
    });

    it("gives nothing for a city that isn't there", () => {
        expect(searchCities("zzzz")).toEqual([]);
    });
});

const TOKYO = searchCities("tokyo")[0];

describe("addHome", () => {
    it("adds the city at the end, with the next unused colour", () => {
        expect(addHome(HOMES, TOKYO)).toEqual([...HOMES, { name: "Tokyo", lat: 35.69, lon: 139.69, color: COLORS[3] }]);
    });

    it("leaves the old list alone", () => {
        addHome(HOMES, TOKYO);
        expect(HOMES).toHaveLength(3);
    });

    it("doesn't add the same city twice", () => {
        expect(addHome(HOMES, searchCities("hong kong")[0])).toEqual(HOMES);
    });

    it("reuses a colour that has become free", () => {
        const withoutLondon = HOMES.slice(1);
        expect(addHome(withoutLondon, TOKYO)[2].color).toBe(COLORS[0]);
    });

    it("still gives a colour when they are all used", () => {
        const full = COLORS.map((color, i) => ({ name: "City " + i, lat: i, lon: i, color }));
        expect(addHome(full, TOKYO)[COLORS.length].color).toBe(COLORS[0]);
    });
});

describe("loadHomes and saveHomes", () => {
    // a pretend localStorage, because the tests don't run in a browser
    let saved: Record<string, string>;
    beforeEach(() => {
        saved = {};
        vi.stubGlobal("localStorage", {
            getItem: (key: string) => saved[key] ?? null,
            setItem: (key: string, value: string) => { saved[key] = value; },
        });
    });

    it("gives the usual three when nothing is saved", () => {
        expect(loadHomes()).toEqual(HOMES);
    });

    it("gives back what was saved", () => {
        const homes = addHome(HOMES, TOKYO);
        saveHomes(homes);
        expect(loadHomes()).toEqual(homes);
    });

    it("remembers an empty list", () => {
        saveHomes([]);
        expect(loadHomes()).toEqual([]);
    });

    it("gives the usual three when the saved text is broken", () => {
        saveHomes(HOMES);
        for (const key in saved) saved[key] = "{not json";
        expect(loadHomes()).toEqual(HOMES);
    });
});

describe("loadFlight and saveFlight", () => {
    let saved: Record<string, string>;
    beforeEach(() => {
        saved = {};
        vi.stubGlobal("localStorage", {
            getItem: (key: string) => saved[key] ?? null,
            setItem: (key: string, value: string) => { saved[key] = value; },
        });
    });

    const HOUR = 60 * 60 * 1000;
    const seenHoursAgo = (hours: number): FlightResponse => ({
        hex: "x", callsign: "CPA3170", lat: 60, lon: -160, altitude: 35000,
        onGround: false, updatedAt: Date.now() - hours * HOUR, derived: { phase: "cruise" },
    });

    it("gives null when the flight was never found", () => {
        expect(loadFlight("CX3170")).toBeNull();
    });

    it("gives back the flight that was saved", () => {
        const flight = seenHoursAgo(5);
        saveFlight("CX3170", flight);
        expect(loadFlight("CX3170")).toEqual(flight);
    });

    it("keeps each flight number separate", () => {
        const first = seenHoursAgo(1);
        const second = seenHoursAgo(2);
        saveFlight("CX3170", first);
        saveFlight("CX3280", second);
        expect(loadFlight("CX3170")).toEqual(first);
        expect(loadFlight("CX3280")).toEqual(second);
        expect(loadFlight("CX90")).toBeNull();
    });

    it("gives null when it was seen more than 12 hours ago", () => {
        saveFlight("CX3170", seenHoursAgo(13));
        expect(loadFlight("CX3170")).toBeNull();
    });

    it("gives null when the saved text is broken", () => {
        saveFlight("CX3170", seenHoursAgo(1));
        for (const key in saved) saved[key] = "{not json";
        expect(loadFlight("CX3170")).toBeNull();
    });
});
