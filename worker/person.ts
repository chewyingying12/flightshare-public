// Whose flights these are: the name on the website and the desk card ("Sam is in London").
// Kept out of the repo: set it once with `npx wrangler secret put PERSON_NAME`
// (and PERSON_NAME=... in .dev.vars for `npm run dev`). Without it, everything says "Pilot".
export const DEFAULT_NAME = "Pilot"

// the Worker's env with it (no Env here: the page imports DEFAULT_NAME too)
export interface PersonEnv { PERSON_NAME?: string }

export function personName(env: PersonEnv): string {
    return env.PERSON_NAME?.trim() || DEFAULT_NAME
}
