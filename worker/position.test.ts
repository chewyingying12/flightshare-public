import { describe, expect, it } from "vitest";
import { bestPosition, formatTime, formatWait, isCurrent, isSameFlight, pastFlights, pickFlight, upcomingFlights, toLocal, toUtc, flightToSave, formatMinutes, landingTime, minutesLeft, pointAlong, positionFor, progressOf, schedulePosition, whereIs } from "./position.ts";
import { findAirport } from "./airports.ts";
import { distanceTwoPoints } from "./derive.ts";
import type { FlightResponse, SavedFlight } from "./types.ts";

const LHR = { lat: 51.47, lon: -0.46 };
const HKG = { lat: 22.31, lon: 113.92 };
const ANC = { lat: 61.17, lon: -149.98 };

describe("pointAlong", () => {
    it("fraction 0 is the start, fraction 1 is the end", () => {
        const start = pointAlong(LHR, HKG, 0);
        expect(start.lat).toBeCloseTo(LHR.lat);
        expect(start.lon).toBeCloseTo(LHR.lon);
        const end = pointAlong(LHR, HKG, 1);
        expect(end.lat).toBeCloseTo(HKG.lat);
        expect(end.lon).toBeCloseTo(HKG.lon);
    });

    it("a third of the way along the equator", () => {
        const point = pointAlong({ lat: 0, lon: 0 }, { lat: 0, lon: 90 }, 1 / 3);
        expect(point.lat).toBeCloseTo(0);
        expect(point.lon).toBeCloseTo(30);
    });

    it("a quarter of the way is a quarter of the distance", () => {
        const point = pointAlong(LHR, HKG, 0.25);
        const total = distanceTwoPoints(LHR.lat, LHR.lon, HKG.lat, HKG.lon);
        expect(distanceTwoPoints(LHR.lat, LHR.lon, point.lat, point.lon)).toBeCloseTo(total / 4);
    });

    it("London to Hong Kong curves north of both cities", () => {
        expect(pointAlong(LHR, HKG, 0.3).lat).toBeGreaterThan(LHR.lat);
    });

    it("gives the start back when both points are the same", () => {
        expect(pointAlong(HKG, HKG, 0.5)).toEqual(HKG);
    });
});

describe("positionFor", () => {
    const SEEN = 1_700_000_000_000; // when the plane was last seen
    const MINUTE = 60 * 1000;
    const flight: FlightResponse = {
        hex: "x", callsign: "CPA1", lat: 60, lon: -160, altitude: 35000, groundSpeed: 500,
        onGround: false, updatedAt: SEEN, derived: { phase: "cruise" },
        route: { source: "lookup", destination: { iata: "HKG", ...HKG } },
    };
    const lastSeenAt = { lat: 60, lon: -160 };

    it("seen 1 minute ago: the real position, live", () => {
        expect(positionFor(flight, SEEN + MINUTE)).toEqual({ ...lastSeenAt, mode: "live" });
    });

    it("seen an hour ago: 500 knots for an hour is 926 km closer", () => {
        const position = positionFor(flight, SEEN + 60 * MINUTE);
        expect(position.mode).toBe("estimated");
        expect(distanceTwoPoints(60, -160, position.lat, position.lon)).toBeCloseTo(926);
        const before = distanceTwoPoints(60, -160, HKG.lat, HKG.lon);
        const after = distanceTwoPoints(position.lat, position.lon, HKG.lat, HKG.lon);
        expect(before - after).toBeCloseTo(926);
    });

    it("seen 2 days ago: stops at the destination", () => {
        const position = positionFor(flight, SEEN + 48 * 60 * MINUTE);
        expect(position.mode).toBe("estimated");
        expect(position.lat).toBeCloseTo(HKG.lat);
        expect(position.lon).toBeCloseTo(HKG.lon);
    });

    it("no destination: stays where it was last seen, lost", () => {
        expect(positionFor({ ...flight, route: undefined }, SEEN + 60 * MINUTE)).toEqual({ ...lastSeenAt, mode: "lost" });
    });

    it("no speed: stays where it was last seen, lost", () => {
        expect(positionFor({ ...flight, groundSpeed: undefined }, SEEN + 60 * MINUTE)).toEqual({ ...lastSeenAt, mode: "lost" });
    });

    it("on the ground: stays where it was last seen, lost", () => {
        expect(positionFor({ ...flight, onGround: true }, SEEN + 60 * MINUTE)).toEqual({ ...lastSeenAt, mode: "lost" });
    });

    it("we don't know when it was seen: lost", () => {
        expect(positionFor({ ...flight, updatedAt: 0 }, SEEN)).toEqual({ ...lastSeenAt, mode: "lost" });
    });
});

describe("minutesLeft", () => {
    const SEEN = 1_700_000_000_000;
    const MINUTE = 60 * 1000;
    const flight: FlightResponse = {
        hex: "x", callsign: "CPA1", lat: 60, lon: -160, altitude: 35000, groundSpeed: 500,
        onGround: false, updatedAt: SEEN, derived: { phase: "cruise", trip: { remainingKm: 4815, etaMin: 312 } },
        route: { source: "lookup", destination: { iata: "HKG", ...HKG } },
    };

    it("just seen: the time the worker worked out", () => {
        expect(minutesLeft(flight, SEEN)).toBe(312);
    });

    it("seen 42 minutes ago: 42 minutes less", () => {
        expect(minutesLeft(flight, SEEN + 42 * MINUTE)).toBe(270);
    });

    it("never goes below 0", () => {
        expect(minutesLeft(flight, SEEN + 400 * MINUTE)).toBe(0);
    });

    it("undefined when there is no destination", () => {
        expect(minutesLeft({ ...flight, derived: { phase: "cruise" } }, SEEN)).toBeUndefined();
    });

    it("undefined on the ground", () => {
        expect(minutesLeft({ ...flight, onGround: true }, SEEN)).toBeUndefined();
    });
});

describe("formatMinutes", () => {
    it("under an hour: only minutes", () => {
        expect(formatMinutes(42)).toBe("42 min");
    });

    it("an hour or more: hours and minutes", () => {
        expect(formatMinutes(312)).toBe("5 h 12 min");
    });

    it("rounds to whole minutes first, so never 60 min", () => {
        expect(formatMinutes(119.8)).toBe("2 h 0 min");
    });
});

describe("toUtc", () => {
    it("keeps a UTC time as it is", () => {
        expect(toUtc("2026-12-22", "03:10", "UTC")).toBe("2026-12-22T03:10:00.000Z")
    })
    it("accepts a time without the colon", () => {
        expect(toUtc("2026-12-22", "1430", "UTC")).toBe("2026-12-22T14:30:00.000Z")
    })
    it("changes a time from this device's time zone into UTC", () => {
        // the same moment, built from its parts in this device's time zone (11 is December)
        const moment = new Date(2026, 11, 22, 3, 10)
        expect(toUtc("2026-12-22", "03:10")).toBe(moment.toISOString())
    })
    it("changes an airport's local time into UTC", () => {
        expect(toUtc("2026-12-22", "03:10", "Asia/Hong_Kong")).toBe("2026-12-21T19:10:00.000Z")
        expect(toUtc("2026-12-22", "20:00", "America/Anchorage")).toBe("2026-12-23T05:00:00.000Z")
        expect(toUtc("2026-12-22", "03:10", "Asia/Kolkata")).toBe("2026-12-21T21:40:00.000Z")
    })
    it("knows about summer time, also in the hours around the change", () => {
        expect(toUtc("2026-07-22", "04:10", "Europe/London")).toBe("2026-07-22T03:10:00.000Z")
        // New York goes to summer time on 8 March 2026 at 02:00
        expect(toUtc("2026-03-08", "01:30", "America/New_York")).toBe("2026-03-08T06:30:00.000Z")
        expect(toUtc("2026-03-08", "03:30", "America/New_York")).toBe("2026-03-08T07:30:00.000Z")
    })
    it("gives an empty text when the date or the time is missing", () => {
        expect(toUtc("", "", "UTC")).toBe("")
        expect(toUtc("2026-12-22", "", "UTC")).toBe("")
        expect(toUtc("", "03:10")).toBe("")
    })
})

describe("toLocal", () => {
    it("is the opposite of toUtc", () => {
        expect(toLocal("2026-12-21T19:10:00.000Z", "Asia/Hong_Kong")).toBe("2026-12-22T03:10")
        expect(toLocal("2026-12-21T19:10:00.000Z", "UTC")).toBe("2026-12-21T19:10")
        expect(toLocal("2026-12-21T16:00:00.000Z", "Asia/Hong_Kong")).toBe("2026-12-22T00:00")
    })
    it("works for the airports in our list", () => {
        for (const code of ["HKG", "LHR", "ANC", "KTM", "URC", "MEL"]) {
            const tz = findAirport(code)?.tz
            expect(tz).toBeDefined()
            expect(toUtc("2026-12-22", "03:10", tz)).not.toBe("")
        }
    })
})

describe("formatTime", () => {
    it("shows London time in winter and in summer", () => {
        expect(formatTime("2026-12-22T03:10:00.000Z", "Europe/London")).toBe("Tue 22 Dec, 03:10")
        expect(formatTime("2026-07-22T03:10:00.000Z", "Europe/London")).toBe("Wed 22 Jul, 04:10")
    })
    it("moves to the next day when it is already tomorrow there", () => {
        expect(formatTime("2026-12-22T18:30:00.000Z", "Asia/Hong_Kong")).toBe("Wed 23 Dec, 02:30")
    })
})

// a saved flight; times are UTC on 20 December unless a whole date is given
function saved(id: number, dep: string, arr?: string): SavedFlight {
    const full = (time: string) => time.length > 5 ? time : `2026-12-20T${time}:00.000Z`
    return { id, flightNo: `CX${id}`, origin: "HKG", destination: "ANC", depAt: full(dep), arrAt: arr ? full(arr) : null }
}
const at = (time: string) => Date.parse(time.length > 5 ? time : `2026-12-20T${time}:00.000Z`)

describe("isCurrent", () => {
    it("starts 1 hour before departure", () => {
        expect(isCurrent(saved(1, "10:00"), at("08:59"))).toBe(false)
        expect(isCurrent(saved(1, "10:00"), at("09:00"))).toBe(true)
    })
    it("ends 2 hours after arrival", () => {
        expect(isCurrent(saved(1, "10:00", "13:00"), at("15:00"))).toBe(true)
        expect(isCurrent(saved(1, "10:00", "13:00"), at("15:01"))).toBe(false)
    })
    it("ends 16 hours after departure when there is no arrival time", () => {
        expect(isCurrent(saved(1, "04:00"), at("20:00"))).toBe(true)
        expect(isCurrent(saved(1, "04:00"), at("20:01"))).toBe(false)
    })
})

describe("pickFlight", () => {
    it("picks the current flight, not the past or the next one", () => {
        const flights = [saved(1, "01:00", "03:00"), saved(2, "10:00", "14:00"), saved(3, "20:00", "23:00")]
        expect(pickFlight(flights, at("12:00"))?.id).toBe(2)
    })
    it("picks the one that started last when two match", () => {
        const flights = [saved(1, "04:00"), saved(2, "15:00"), saved(3, "2026-12-25T10:00:00.000Z")]
        expect(pickFlight(flights, at("13:59"))?.id).toBe(1)
        expect(pickFlight(flights, at("14:00"))?.id).toBe(2)
    })
    it("picks the next flight when none is current", () => {
        const flights = [saved(1, "01:00", "03:00"), saved(2, "20:00"), saved(3, "2026-12-25T10:00:00.000Z")]
        expect(pickFlight(flights, at("12:00"))?.id).toBe(2)
    })
    it("gives nothing when every flight is over, or none is saved", () => {
        expect(pickFlight([saved(1, "01:00", "03:00")], at("12:00"))).toBeUndefined()
        expect(pickFlight([], at("12:00"))).toBeUndefined()
    })
})

describe("formatWait", () => {
    it("uses minutes and hours for the last 24 hours", () => {
        expect(formatWait(40)).toBe("40 min")
        expect(formatWait(320)).toBe("5 h 20 min")
    })
    it("uses days from 24 hours", () => {
        expect(formatWait(24 * 60)).toBe("1 day")
        expect(formatWait(49 * 60)).toBe("2 days")
    })
})

describe("upcomingFlights and pastFlights", () => {
    const ids = (flights: SavedFlight[]) => flights.map(flight => flight.id)

    it("puts each flight in one list, with the current flight in upcoming", () => {
        const flights = [saved(1, "01:00", "03:00"), saved(2, "10:00", "14:00"), saved(3, "20:00")]
        expect(ids(upcomingFlights(flights, at("12:00")))).toEqual([2, 3])
        expect(ids(pastFlights(flights, at("12:00")))).toEqual([1])
    })
    it("moves a flight to past 2 hours after arrival", () => {
        const flights = [saved(1, "10:00", "13:00")]
        expect(ids(upcomingFlights(flights, at("15:00")))).toEqual([1])
        expect(ids(pastFlights(flights, at("15:00")))).toEqual([])
        expect(ids(upcomingFlights(flights, at("15:01")))).toEqual([])
        expect(ids(pastFlights(flights, at("15:01")))).toEqual([1])
    })
    it("shows past flights newest first", () => {
        const flights = [saved(1, "01:00", "02:00"), saved(2, "05:00", "06:00")]
        expect(ids(pastFlights(flights, at("12:00")))).toEqual([2, 1])
    })
    it("leaves out flights that ended more than 30 days ago", () => {
        const now = at("12:00")
        const daysAgo = (days: number) => new Date(now - days * 24 * 60 * 60 * 1000).toISOString()
        const flights = [saved(1, daysAgo(40)), saved(2, daysAgo(20))]
        expect(ids(pastFlights(flights, now))).toEqual([2])
    })
})

describe("schedulePosition", () => {
    const flight = saved(1, "04:00", "14:00")       // HKG to ANC, 10 hours

    it("halfway through the time, halfway along the path", () => {
        const position = schedulePosition(flight, at("09:00"))
        const fromStart = distanceTwoPoints(HKG.lat, HKG.lon, position!.lat, position!.lon)
        const toEnd = distanceTwoPoints(position!.lat, position!.lon, ANC.lat, ANC.lon)
        expect(position?.mode).toBe("schedule")
        expect(Math.abs(fromStart - toEnd)).toBeLessThan(5)     // km
    })
    it("waits at the start before departure", () => {
        const position = schedulePosition(flight, at("03:30"))
        expect(position?.lat).toBeCloseTo(HKG.lat, 1)
        expect(position?.lon).toBeCloseTo(HKG.lon, 1)
    })
    it("stops at the end after arrival", () => {
        const position = schedulePosition(flight, at("15:00"))
        expect(position?.lat).toBeCloseTo(ANC.lat, 1)
        expect(position?.lon).toBeCloseTo(ANC.lon, 1)
    })
    it("gives nothing without an arrival time, or for an unknown airport", () => {
        expect(schedulePosition(saved(1, "04:00"), at("09:00"))).toBeNull()
        expect(schedulePosition({ ...flight, origin: "ZZZ" }, at("09:00"))).toBeNull()
    })
})

describe("bestPosition", () => {
    const plan = saved(1, "04:00", "14:00")
    const seenAt = (time: string, change: Partial<FlightResponse> = {}): FlightResponse => ({
        hex: "x", callsign: "CPA1", lat: 50, lon: 160, altitude: 35000, groundSpeed: 500, onGround: false,
        updatedAt: at(time), derived: { phase: "cruise" },
        route: { source: "typed", origin: { iata: "HKG", ...HKG }, destination: { iata: "ANC", ...ANC } }, ...change,
    })
    const onGround = (progress: number): Partial<FlightResponse> =>
        ({ onGround: true, derived: { phase: "taxi", trip: { remainingKm: 1, progress } } })

    it("uses the feed when it can, even if the last signal is old", () => {
        expect(bestPosition(seenAt("09:00"), plan, at("09:01"))?.mode).toBe("live")
        expect(bestPosition(seenAt("08:00"), plan, at("09:00"))?.mode).toBe("estimated")
    })
    it("uses his times when the plane was never seen", () => {
        expect(bestPosition(null, plan, at("09:00"))?.mode).toBe("schedule")
    })
    it("uses his times when it was last seen on the ground before take-off", () => {
        expect(bestPosition(seenAt("04:00", onGround(0)), plan, at("09:00"))?.mode).toBe("schedule")
    })
    it("stays at the destination when it landed early", () => {
        expect(bestPosition(seenAt("13:00", onGround(0.99)), plan, at("13:30"))?.mode).toBe("lost")
    })
    it("has no guess for a typed flight number", () => {
        expect(bestPosition(null, undefined, at("09:00"))).toBeNull()
        expect(bestPosition(seenAt("04:00", onGround(0)), undefined, at("09:00"))?.mode).toBe("lost")
    })
})

describe("isSameFlight", () => {
    const seen = (time: string) => ({ updatedAt: at(time) }) as FlightResponse

    it("is true from 1 hour before departure, false for an older sighting", () => {
        expect(isSameFlight(seen("03:00"), saved(1, "04:00"))).toBe(true)
        expect(isSameFlight(seen("2026-12-13T09:00:00.000Z"), saved(1, "04:00"))).toBe(false)
    })
})

describe("progressOf", () => {
    it("is 0 at the start and 1 at the end", () => {
        expect(progressOf(LHR, LHR, HKG)).toBeCloseTo(0)
        expect(progressOf(HKG, LHR, HKG)).toBeCloseTo(1)
    })
    it("is 0.25 a quarter of the way, across the Pacific too", () => {
        expect(progressOf(pointAlong(LHR, HKG, 0.25), LHR, HKG)).toBeCloseTo(0.25)
        expect(progressOf(pointAlong(HKG, ANC, 0.25), HKG, ANC)).toBeCloseTo(0.25)
    })
    it("stays between 0 and 1 when he flies a detour", () => {
        const progress = progressOf({ lat: 30, lon: 50 }, LHR, HKG)
        expect(progress).toBeGreaterThan(0)
        expect(progress).toBeLessThan(1)
    })
})

describe("landingTime", () => {
    it("is now plus the minutes left, in UTC", () => {
        expect(landingTime(90, Date.parse("2026-12-17T20:00:00Z"))).toBe("2026-12-17T21:30:00.000Z")
    })
    it("goes past midnight into the next day", () => {
        expect(landingTime(600, Date.parse("2026-12-17T20:00:00Z"))).toBe("2026-12-18T06:00:00.000Z")
    })
})

describe("flightToSave", () => {
    const found = (change: Partial<FlightResponse> = {}): FlightResponse => ({
        hex: "x", callsign: "CPA238", lat: 50, lon: 60, altitude: 35000, groundSpeed: 500, onGround: false,
        updatedAt: at("09:00"), derived: { phase: "cruise", trip: { remainingKm: 5000, etaMin: 300 } },
        route: { source: "lookup", origin: { iata: "LHR", ...LHR }, destination: { iata: "HKG", ...HKG } }, ...change,
    })

    it("departs now, lands when the feed says, under the number you typed", () => {
        expect(flightToSave("CX238", found(), at("09:00"))).toEqual({
            flightNo: "CX238", origin: "LHR", destination: "HKG",
            depAt: "2026-12-20T09:00:00.000Z", arrAt: "2026-12-20T14:00:00.000Z",
        })
    })
    it("has no arrival time when the time left is unknown", () => {
        expect(flightToSave("CX238", found({ onGround: true }), at("09:00"))?.arrAt).toBeNull()
    })
    it("gives nothing when the route is unknown", () => {
        expect(flightToSave("CX238", found({ route: undefined }), at("09:00"))).toBeNull()
        expect(flightToSave("CX238", found({ route: { source: "lookup", origin: { iata: "LHR", ...LHR } } }), at("09:00"))).toBeNull()
    })
})

describe("whereIs", () => {
    const DAY = 24 * 60 * 60 * 1000
    const toLHR = (id: number, dep: string, arr?: string): SavedFlight => ({ ...saved(id, dep, arr), origin: "ANC", destination: "LHR" })

    it("says home base when nothing is known", () => {
        expect(whereIs([], null, at("12:00"))).toEqual({ code: "HKG", source: "default" })
    })
    it("uses where his last flight landed, from the arrival time", () => {
        const flights = [saved(1, "02:00", "10:00")]
        expect(whereIs(flights, null, at("09:59"))).toEqual({ code: "HKG", source: "default" })
        expect(whereIs(flights, null, at("10:00"))).toEqual({ code: "ANC", source: "flight" })
    })
    it("counts 16 h after departure as landed when there is no arrival time", () => {
        const flights = [saved(1, "02:00")]
        expect(whereIs(flights, null, at("17:59")).source).toBe("default")
        expect(whereIs(flights, null, at("18:00"))).toEqual({ code: "ANC", source: "flight" })
    })
    it("takes the newest landing", () => {
        const flights = [saved(1, "01:00", "05:00"), toLHR(2, "08:00", "11:00")]
        expect(whereIs(flights, null, at("12:00")).code).toBe("LHR")
    })
    it("ignores a flight that is still in the air", () => {
        const flights = [saved(1, "01:00", "05:00"), toLHR(2, "08:00", "18:00")]
        expect(whereIs(flights, null, at("12:00")).code).toBe("ANC")
    })
    it("forgets a landing after 14 days", () => {
        const flights = [saved(1, "01:00", "05:00")]
        expect(whereIs(flights, null, at("05:00") + 14 * DAY - 1).code).toBe("ANC")
        expect(whereIs(flights, null, at("05:00") + 14 * DAY)).toEqual({ code: "HKG", source: "default" })
    })
    it("uses a manual setting made after his last landing", () => {
        const flights = [saved(1, "01:00", "05:00")]
        expect(whereIs(flights, { code: "LAX", setAt: at("06:00") }, at("12:00")))
            .toEqual({ code: "LAX", source: "manual", setAt: at("06:00") })
    })
    it("lets a newer landing beat an older manual setting", () => {
        const flights = [toLHR(1, "08:00", "11:00")]
        expect(whereIs(flights, { code: "LAX", setAt: at("06:00") }, at("12:00"))).toEqual({ code: "LHR", source: "flight" })
    })
    it("uses a manual setting when there are no flights", () => {
        expect(whereIs([], { code: "SIN", setAt: at("06:00") }, at("12:00")).source).toBe("manual")
    })
    it("forgets a manual setting after 14 days", () => {
        const manual = { code: "SIN", setAt: at("06:00") }
        expect(whereIs([], manual, at("06:00") + 14 * DAY - 1).code).toBe("SIN")
        expect(whereIs([], manual, at("06:00") + 14 * DAY)).toEqual({ code: "HKG", source: "default" })
    })
})
