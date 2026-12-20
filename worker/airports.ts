import type { Airport } from "./types.ts"
import ROWS from "./airports.json" with { type: "json" }
import { distanceTwoPoints } from "./derive.ts"

// Every airport with scheduled flights (3,800+), built by scripts/make_airports.py from
// OurAirports (public domain, ourairports.com) and mwgg/Airports (MIT License, Copyright (c) 2014 mwgg).
// One row each: [iata, icao, name, city, lat, lon, tz], big airports first.
type Row = [string, string, string, string, number, number, string]

// Our first 91, checked by hand (coordinates from adsbdb, cities we chose such as "Mumbai" for NMI).
// They win over the big list. city: plain ASCII (the board's font has no accents); flights keep the code.
const HAND_PICKED: Record<string, Airport> = {
    HKG: { iata: "HKG", icao: "VHHH", name: "Hong Kong International Airport", city: "Hong Kong", lat: 22.3089, lon: 113.915, tz: "Asia/Hong_Kong" },
    LHR: { iata: "LHR", icao: "EGLL", name: "London Heathrow Airport", city: "London", lat: 51.4706, lon: -0.46194, tz: "Europe/London" },
    SIN: { iata: "SIN", icao: "WSSS", name: "Singapore Changi Airport", city: "Singapore", lat: 1.35019, lon: 103.994, tz: "Asia/Singapore" },
    ANC: { iata: "ANC", icao: "PANC", name: "Ted Stevens Anchorage International Airport", city: "Anchorage", lat: 61.1744, lon: -149.996, tz: "America/Anchorage" },
    DFW: { iata: "DFW", icao: "KDFW", name: "Dallas Fort Worth International Airport", city: "Dallas", lat: 32.8968, lon: -97.038, tz: "America/Chicago" },
    ORD: { iata: "ORD", icao: "KORD", name: "Chicago O'Hare International Airport", city: "Chicago", lat: 41.9786, lon: -87.9048, tz: "America/Chicago" },
    MIA: { iata: "MIA", icao: "KMIA", name: "Miami International Airport", city: "Miami", lat: 25.7932, lon: -80.2906, tz: "America/New_York" },
    ATL: { iata: "ATL", icao: "KATL", name: "Hartsfield Jackson Atlanta International Airport", city: "Atlanta", lat: 33.6367, lon: -84.4281, tz: "America/New_York" },
    IAH: { iata: "IAH", icao: "KIAH", name: "George Bush Intercontinental Houston Airport", city: "Houston", lat: 29.9844, lon: -95.3414, tz: "America/Chicago" },
    JFK: { iata: "JFK", icao: "KJFK", name: "John F Kennedy International Airport", city: "New York", lat: 40.6398, lon: -73.7789, tz: "America/New_York" },
    LAX: { iata: "LAX", icao: "KLAX", name: "Los Angeles International Airport", city: "Los Angeles", lat: 33.9425, lon: -118.408, tz: "America/Los_Angeles" },
    MEX: { iata: "MEX", icao: "MMMX", name: "Mexico City International Airport", city: "Mexico City", lat: 19.4363, lon: -99.0721, tz: "America/Mexico_City" },
    GDL: { iata: "GDL", icao: "MMGL", name: "Guadalajara International Airport", city: "Guadalajara", lat: 20.5218, lon: -103.311, tz: "America/Mexico_City" },
    YYZ: { iata: "YYZ", icao: "CYYZ", name: "Toronto Pearson International Airport", city: "Toronto", lat: 43.6772, lon: -79.6306, tz: "America/Toronto" },
    CDG: { iata: "CDG", icao: "LFPG", name: "Paris Charles de Gaulle Airport", city: "Paris", lat: 49.0128, lon: 2.55, tz: "Europe/Paris" },
    // The rest of the Cathay network. Coordinates from ourairports.com (public domain).
    YVR: { iata: "YVR", icao: "CYVR", name: "Vancouver International Airport", city: "Vancouver", lat: 49.1939, lon: -123.184, tz: "America/Vancouver" },
    SFO: { iata: "SFO", icao: "KSFO", name: "San Francisco International Airport", city: "San Francisco", lat: 37.6198, lon: -122.3748, tz: "America/Los_Angeles" },
    BOS: { iata: "BOS", icao: "KBOS", name: "Boston Logan International Airport", city: "Boston", lat: 42.362, lon: -71.0079, tz: "America/New_York" },
    PDX: { iata: "PDX", icao: "KPDX", name: "Portland International Airport", city: "Portland", lat: 45.5887, lon: -122.598, tz: "America/Los_Angeles" },
    CMH: { iata: "CMH", icao: "KCMH", name: "John Glenn Columbus International Airport", city: "Columbus", lat: 39.998, lon: -82.8919, tz: "America/New_York" },
    LCK: { iata: "LCK", icao: "KLCK", name: "Rickenbacker International Airport", city: "Columbus", lat: 39.8138, lon: -82.9278, tz: "America/New_York" },
    YYC: { iata: "YYC", icao: "CYYC", name: "Calgary International Airport", city: "Calgary", lat: 51.1188, lon: -114.0099, tz: "America/Edmonton" },
    AMS: { iata: "AMS", icao: "EHAM", name: "Amsterdam Airport Schiphol", city: "Amsterdam", lat: 52.3086, lon: 4.7639, tz: "Europe/Amsterdam" },
    FRA: { iata: "FRA", icao: "EDDF", name: "Frankfurt Main Airport", city: "Frankfurt", lat: 50.0267, lon: 8.5584, tz: "Europe/Berlin" },
    MAN: { iata: "MAN", icao: "EGCC", name: "Manchester Airport", city: "Manchester", lat: 53.3494, lon: -2.2795, tz: "Europe/London" },
    BRU: { iata: "BRU", icao: "EBBR", name: "Brussels Airport", city: "Brussels", lat: 50.9014, lon: 4.4844, tz: "Europe/Brussels" },
    MUC: { iata: "MUC", icao: "EDDM", name: "Munich Airport", city: "Munich", lat: 48.3538, lon: 11.7861, tz: "Europe/Berlin" },
    ZRH: { iata: "ZRH", icao: "LSZH", name: "Zürich Airport", city: "Zurich", lat: 47.4581, lon: 8.5481, tz: "Europe/Zurich" },
    MXP: { iata: "MXP", icao: "LIMC", name: "Milan Malpensa International Airport", city: "Milan", lat: 45.6306, lon: 8.7281, tz: "Europe/Rome" },
    FCO: { iata: "FCO", icao: "LIRF", name: "Rome–Fiumicino Leonardo da Vinci International Airport", city: "Rome", lat: 41.8045, lon: 12.252, tz: "Europe/Rome" },
    BCN: { iata: "BCN", icao: "LEBL", name: "Josep Tarradellas Barcelona-El Prat Airport", city: "Barcelona", lat: 41.2971, lon: 2.0785, tz: "Europe/Madrid" },
    MAD: { iata: "MAD", icao: "LEMD", name: "Adolfo Suárez Madrid–Barajas Airport", city: "Madrid", lat: 40.4934, lon: -3.5722, tz: "Europe/Madrid" },
    RUH: { iata: "RUH", icao: "OERK", name: "King Khalid International Airport", city: "Riyadh", lat: 24.9576, lon: 46.6988, tz: "Asia/Riyadh" },
    DWC: { iata: "DWC", icao: "OMDW", name: "Al Maktoum International Airport", city: "Dubai", lat: 24.8962, lon: 55.1624, tz: "Asia/Dubai" },
    DXB: { iata: "DXB", icao: "OMDB", name: "Dubai International Airport", city: "Dubai", lat: 25.2498, lon: 55.371, tz: "Asia/Dubai" },
    BOM: { iata: "BOM", icao: "VABB", name: "Chhatrapati Shivaji Maharaj International Airport", city: "Mumbai", lat: 19.0887, lon: 72.8679, tz: "Asia/Kolkata" },
    NMI: { iata: "NMI", icao: "VANM", name: "Navi Mumbai International Airport", city: "Mumbai", lat: 18.9846, lon: 73.0653, tz: "Asia/Kolkata" },
    DEL: { iata: "DEL", icao: "VIDP", name: "Indira Gandhi International Airport", city: "Delhi", lat: 28.5556, lon: 77.0952, tz: "Asia/Kolkata" },
    BLR: { iata: "BLR", icao: "VOBL", name: "Kempegowda International Airport Bengaluru", city: "Bengaluru", lat: 13.1979, lon: 77.7063, tz: "Asia/Kolkata" },
    MAA: { iata: "MAA", icao: "VOMM", name: "Chennai International Airport", city: "Chennai", lat: 12.99, lon: 80.1693, tz: "Asia/Kolkata" },
    HYD: { iata: "HYD", icao: "VOHS", name: "Rajiv Gandhi International Airport", city: "Hyderabad", lat: 17.2313, lon: 78.4299, tz: "Asia/Kolkata" },
    CMB: { iata: "CMB", icao: "VCBI", name: "Bandaranaike International Colombo Airport", city: "Colombo", lat: 7.1808, lon: 79.8841, tz: "Asia/Colombo" },
    DAC: { iata: "DAC", icao: "VGHS", name: "Hazrat Shahjalal International Airport", city: "Dhaka", lat: 23.8433, lon: 90.3978, tz: "Asia/Dhaka" },
    KTM: { iata: "KTM", icao: "VNKT", name: "Tribhuvan International Airport", city: "Kathmandu", lat: 27.6966, lon: 85.3591, tz: "Asia/Kathmandu" },
    NRT: { iata: "NRT", icao: "RJAA", name: "Narita International Airport", city: "Tokyo", lat: 35.7686, lon: 140.3887, tz: "Asia/Tokyo" },
    HND: { iata: "HND", icao: "RJTT", name: "Tokyo Haneda International Airport", city: "Tokyo", lat: 35.5497, lon: 139.787, tz: "Asia/Tokyo" },
    KIX: { iata: "KIX", icao: "RJBB", name: "Kansai International Airport", city: "Osaka", lat: 34.4273, lon: 135.244, tz: "Asia/Tokyo" },
    NGO: { iata: "NGO", icao: "RJGG", name: "Chubu Centrair International Airport", city: "Nagoya", lat: 34.8584, lon: 136.805, tz: "Asia/Tokyo" },
    FUK: { iata: "FUK", icao: "RJFF", name: "Fukuoka Airport", city: "Fukuoka", lat: 33.5859, lon: 130.451, tz: "Asia/Tokyo" },
    CTS: { iata: "CTS", icao: "RJCC", name: "New Chitose Airport", city: "Sapporo", lat: 42.7748, lon: 141.6904, tz: "Asia/Tokyo" },
    ICN: { iata: "ICN", icao: "RKSI", name: "Incheon International Airport", city: "Seoul", lat: 37.4691, lon: 126.451, tz: "Asia/Seoul" },
    TPE: { iata: "TPE", icao: "RCTP", name: "Taiwan Taoyuan International Airport", city: "Taipei", lat: 25.0777, lon: 121.233, tz: "Asia/Taipei" },
    KHH: { iata: "KHH", icao: "RCKH", name: "Kaohsiung International Airport", city: "Kaohsiung", lat: 22.5771, lon: 120.35, tz: "Asia/Taipei" },
    BKK: { iata: "BKK", icao: "VTBS", name: "Suvarnabhumi Airport", city: "Bangkok", lat: 13.6811, lon: 100.747, tz: "Asia/Bangkok" },
    HKT: { iata: "HKT", icao: "VTSP", name: "Phuket International Airport", city: "Phuket", lat: 8.1133, lon: 98.3174, tz: "Asia/Bangkok" },
    HAN: { iata: "HAN", icao: "VVNB", name: "Noi Bai International Airport", city: "Hanoi", lat: 21.2212, lon: 105.807, tz: "Asia/Ho_Chi_Minh" },
    SGN: { iata: "SGN", icao: "VVTS", name: "Tan Son Nhat International Airport", city: "Ho Chi Minh City", lat: 10.8188, lon: 106.652, tz: "Asia/Ho_Chi_Minh" },
    PNH: { iata: "PNH", icao: "VDPP", name: "Phnom Penh International Airport", city: "Phnom Penh", lat: 11.5472, lon: 104.8447, tz: "Asia/Phnom_Penh" },
    PEN: { iata: "PEN", icao: "WMKP", name: "Penang International Airport", city: "Penang", lat: 5.2963, lon: 100.2762, tz: "Asia/Kuala_Lumpur" },
    KUL: { iata: "KUL", icao: "WMKK", name: "Kuala Lumpur International Airport", city: "Kuala Lumpur", lat: 2.7456, lon: 101.71, tz: "Asia/Kuala_Lumpur" },
    CGK: { iata: "CGK", icao: "WIII", name: "Soekarno-Hatta International Airport", city: "Jakarta", lat: -6.1256, lon: 106.656, tz: "Asia/Jakarta" },
    SUB: { iata: "SUB", icao: "WARR", name: "Juanda International Airport", city: "Surabaya", lat: -7.3798, lon: 112.787, tz: "Asia/Jakarta" },
    DPS: { iata: "DPS", icao: "WADD", name: "Denpasar I Gusti Ngurah Rai International Airport", city: "Bali", lat: -8.7484, lon: 115.1671, tz: "Asia/Makassar" },
    MNL: { iata: "MNL", icao: "RPLL", name: "Ninoy Aquino International Airport", city: "Manila", lat: 14.5086, lon: 121.02, tz: "Asia/Manila" },
    CEB: { iata: "CEB", icao: "RPVM", name: "Mactan Cebu International Airport", city: "Cebu", lat: 10.3093, lon: 123.9797, tz: "Asia/Manila" },
    PVG: { iata: "PVG", icao: "ZSPD", name: "Shanghai Pudong International Airport", city: "Shanghai", lat: 31.1434, lon: 121.805, tz: "Asia/Shanghai" },
    PEK: { iata: "PEK", icao: "ZBAA", name: "Beijing Capital International Airport", city: "Beijing", lat: 40.0773, lon: 116.5967, tz: "Asia/Shanghai" },
    CAN: { iata: "CAN", icao: "ZGGG", name: "Guangzhou Baiyun International Airport", city: "Guangzhou", lat: 23.3924, lon: 113.299, tz: "Asia/Shanghai" },
    CTU: { iata: "CTU", icao: "ZUUU", name: "Chengdu Shuangliu International Airport", city: "Chengdu", lat: 30.5583, lon: 103.946, tz: "Asia/Shanghai" },
    TFU: { iata: "TFU", icao: "ZUTF", name: "Chengdu Tianfu International Airport", city: "Chengdu", lat: 30.3125, lon: 104.4413, tz: "Asia/Shanghai" },
    CKG: { iata: "CKG", icao: "ZUCK", name: "Chongqing Jiangbei International Airport", city: "Chongqing", lat: 29.7123, lon: 106.6519, tz: "Asia/Shanghai" },
    CGO: { iata: "CGO", icao: "ZHCC", name: "Zhengzhou Xinzheng International Airport", city: "Zhengzhou", lat: 34.5265, lon: 113.8492, tz: "Asia/Shanghai" },
    XMN: { iata: "XMN", icao: "ZSAM", name: "Xiamen Gaoqi International Airport", city: "Xiamen", lat: 24.5439, lon: 118.1275, tz: "Asia/Shanghai" },
    FOC: { iata: "FOC", icao: "ZSFZ", name: "Fuzhou Changle International Airport", city: "Fuzhou", lat: 25.9293, lon: 119.6725, tz: "Asia/Shanghai" },
    HGH: { iata: "HGH", icao: "ZSHC", name: "Hangzhou Xiaoshan International Airport", city: "Hangzhou", lat: 30.2361, lon: 120.4289, tz: "Asia/Shanghai" },
    NKG: { iata: "NKG", icao: "ZSNJ", name: "Nanjing Lukou International Airport", city: "Nanjing", lat: 31.735, lon: 118.8659, tz: "Asia/Shanghai" },
    WUH: { iata: "WUH", icao: "ZHHH", name: "Wuhan Tianhe International Airport", city: "Wuhan", lat: 30.7748, lon: 114.2137, tz: "Asia/Shanghai" },
    XIY: { iata: "XIY", icao: "ZLXY", name: "Xi'an Xianyang International Airport", city: "Xi'an", lat: 34.4422, lon: 108.7624, tz: "Asia/Shanghai" },
    TAO: { iata: "TAO", icao: "ZSQD", name: "Qingdao Jiaodong International Airport", city: "Qingdao", lat: 36.362, lon: 120.0882, tz: "Asia/Shanghai" },
    NGB: { iata: "NGB", icao: "ZSNB", name: "Ningbo Lishe International Airport", city: "Ningbo", lat: 29.8267, lon: 121.462, tz: "Asia/Shanghai" },
    WNZ: { iata: "WNZ", icao: "ZSWZ", name: "Wenzhou Longwan International Airport", city: "Wenzhou", lat: 27.9106, lon: 120.8535, tz: "Asia/Shanghai" },
    HAK: { iata: "HAK", icao: "ZJHK", name: "Haikou Meilan International Airport", city: "Haikou", lat: 19.9349, lon: 110.459, tz: "Asia/Shanghai" },
    URC: { iata: "URC", icao: "ZWWW", name: "Ürümqi Tianshan International Airport", city: "Urumqi", lat: 43.9136, lon: 87.4794, tz: "Asia/Shanghai" },
    SYD: { iata: "SYD", icao: "YSSY", name: "Sydney Kingsford Smith International Airport", city: "Sydney", lat: -33.9461, lon: 151.177, tz: "Australia/Sydney" },
    MEL: { iata: "MEL", icao: "YMML", name: "Melbourne Airport", city: "Melbourne", lat: -37.6707, lon: 144.8379, tz: "Australia/Melbourne" },
    BNE: { iata: "BNE", icao: "YBBN", name: "Brisbane International Airport", city: "Brisbane", lat: -27.3842, lon: 153.117, tz: "Australia/Brisbane" },
    PER: { iata: "PER", icao: "YPPH", name: "Perth International Airport", city: "Perth", lat: -31.9403, lon: 115.967, tz: "Australia/Perth" },
    ADL: { iata: "ADL", icao: "YPAD", name: "Adelaide International Airport", city: "Adelaide", lat: -34.9475, lon: 138.5334, tz: "Australia/Adelaide" },
    WTB: { iata: "WTB", icao: "YBWW", name: "Toowoomba Wellcamp Airport", city: "Toowoomba", lat: -27.5583, lon: 151.7933, tz: "Australia/Brisbane" },
    AKL: { iata: "AKL", icao: "NZAA", name: "Auckland International Airport", city: "Auckland", lat: -37.012, lon: 174.7863, tz: "Pacific/Auckland" },
    JNB: { iata: "JNB", icao: "FAOR", name: "O.R. Tambo International Airport", city: "Johannesburg", lat: -26.1401, lon: 28.2468, tz: "Africa/Johannesburg" },
}

// code -> airport, from the big list with the hand-picked ones on top. Map keeps the big-first order.
const AIRPORTS = new Map<string, Airport>()
for (const [iata, icao, name, city, lat, lon, tz] of ROWS as Row[]) {
    AIRPORTS.set(iata, HAND_PICKED[iata] ?? { iata, icao: icao || undefined, name, city, lat, lon, tz })
}
for (const airport of Object.values(HAND_PICKED)) {
    if (!AIRPORTS.has(airport.iata)) AIRPORTS.set(airport.iata, airport)
}

export function findAirport(code: string): Airport | undefined {
    return AIRPORTS.get(code.trim().toUpperCase())
}

// the airport closest to a point: how a home on the map (only lat and lon) gets a time zone
export function nearestAirport(lat: number, lon: number): Airport {
    let best: Airport | undefined
    let bestKm = Infinity
    for (const airport of AIRPORTS.values()) {
        const km = distanceTwoPoints(lat, lon, airport.lat, airport.lon)
        if (km < bestKm) { best = airport; bestKm = km }
    }
    return best!       // the list is never empty
}

// "Zürich " -> "zurich", for searching
function simplify(text: string): string {
    return text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase()
}

// what was typed -> up to `limit` airports: the code itself first, then cities that start with it,
// then airport names with a word that starts with it ("gatwick" finds London Gatwick). Big airports first.
export function searchAirports(text: string, limit = 6): Airport[] {
    const search = simplify(text)
    if (search.length < 2) return []
    const exact = search.length === 3 ? AIRPORTS.get(search.toUpperCase()) : undefined
    const found: Airport[] = exact ? [exact] : []
    const all = [...AIRPORTS.values()]
    const byCity = all.filter(a => simplify(a.city ?? "").startsWith(search))
    const byName = all.filter(a => simplify(a.name ?? "").split(/[^a-z0-9]+/).some(word => word.startsWith(search)))
    for (const airport of [...byCity, ...byName]) {
        if (found.length >= limit) break
        if (!found.includes(airport)) found.push(airport)
    }
    return found
}
