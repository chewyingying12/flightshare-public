import { describe, expect, it } from "vitest"
import { DEFAULT_NAME, personName } from "./person.ts"

describe("personName", () => {
    it("uses PERSON_NAME when it is set", () => {
        expect(personName({ PERSON_NAME: " Sam " })).toBe("Sam")
    })
    it("falls back to the default when it is missing or blank", () => {
        expect(personName({})).toBe(DEFAULT_NAME)
        expect(personName({ PERSON_NAME: "  " })).toBe(DEFAULT_NAME)
    })
})
