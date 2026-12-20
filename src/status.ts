
export const STATUSES = [
    { status: "sleep"},
    { status: "studying"},
    { status: "flying"},
    { status: "working"},
    { status: "eating"},
    { status: "chilling"}
] as const


export type Status = typeof STATUSES[number]["status"]
export type StatusOption = typeof STATUSES[number]



