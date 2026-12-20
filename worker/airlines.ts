
interface Info {
    ICAO: string
    fullName: string
}

const airline: Record <string,Info>={
    SQ: {ICAO: "SIA", fullName: "Singapore Airlines"},
    CX: {ICAO: "CPA", fullName: "Cathay Pacific"},
    BA: {ICAO: "BAW", fullName: "British Airways"}
}

export function toICAOCallsign (input: string): string {
    const cleanedInput = input.replaceAll(/\s/g,"").toUpperCase()

    // see if the first 3 characters match any entry's ICAO
    if (Object.values(airline).some(a=> a.ICAO === cleanedInput.slice(0,3))){
        return cleanedInput
    }

    // test if first 2 characters are IATA keys
    const entry = airline[cleanedInput.slice(0,2)]
    if (entry) {
        return entry.ICAO + cleanedInput.slice(2)
    }

    return cleanedInput //return other values as is to try if it can be found

}


export function callsignCandidates(input: string): string[] {
    
    const icao = toICAOCallsign(input)
    if (icao ==="") return []

    const m = icao.match(/^([A-Z]+)(\d+)([A-Z]?)$/)
    if (m == null) {
        return [icao]
    } 

    const [original, letters, digits, suffix] = m
    let newDigits
    
    if ((digits.length) <2){
        newDigits = "00"+ digits
    }
    else if ((digits.length) <3){
        newDigits = "0"+ digits
    }

    else newDigits = digits

    const padded = letters + newDigits + suffix
    if (original === padded) {
        return [original]
    } 

    return [padded, original]
}

