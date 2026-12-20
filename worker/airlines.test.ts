import { describe, it, expect} from "vitest"
import { toICAOCallsign, callsignCandidates } from "./airlines.ts"

describe("toICAOCallsign", ()=>{
    it("converts an IATA code to ICAO", () =>{
        expect(toICAOCallsign("SQ322")).toBe("SIA322")
    })
    it("handles spaces within inputs",()=>{
        expect(toICAOCallsign("SQ 322")).toBe("SIA322")
    })
    it("handles messy input with leading and trailing spaces and lowercase",()=>{
        expect(toICAOCallsign(" sq 322 ")).toBe("SIA322")
    })
    it("pass along ICAO results",()=>{
        expect(toICAOCallsign("SIA322")).toBe("SIA322")
    })
    it("airline not in table returned as is",()=>{
        expect(toICAOCallsign("zz990")).toBe("ZZ990")
    })
    it("test other airlines",()=>{
        expect(toICAOCallsign("CX 100")).toBe("CPA100")
    })
    it("handles empty string",()=>{
        expect(toICAOCallsign("")).toBe("")
    })
})

describe("callsignCandidates", () => {
    it("pads a short number first, then the unpadded form", () => {
        expect(callsignCandidates("CX90")).toEqual(["CPA090", "CPA90"])
    })
    it("pads one digit by two zeros", () => {
        expect(callsignCandidates("BA7")).toEqual(["BAW007", "BAW7"])
    })
    it("returns one entry when already 3 digits", () => {
        expect(callsignCandidates("CX090")).toEqual(["CPA090"])
    })
    it("returns one entry for 4 digits", () => {
        expect(callsignCandidates("BA1234")).toEqual(["BAW1234"])
    })
    it("pads the digits only when there is a trailing letter", () => {
        expect(callsignCandidates("BA12A")).toEqual(["BAW012A", "BAW12A"])
    })
    it("handles an ICAO callsign typed unpadded", () => {
        expect(callsignCandidates("CPA90")).toEqual(["CPA090", "CPA90"])
    })
    it("handles messy input", () => {
        expect(callsignCandidates(" cx 90 ")).toEqual(["CPA090", "CPA90"])
    })
    it("still pads an airline that is not in the table", () => {
        expect(callsignCandidates("ZZ90")).toEqual(["ZZ090", "ZZ90"])
    })
    it("returns an empty list for an empty string", () => {
        expect(callsignCandidates("")).toEqual([])
    })
})
