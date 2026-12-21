# BussiBet
Bet on a bus ahead of time, get to the stop, check in with GPS, score.

## Run
Locally (Node 20.9+):

    npm install
    npm test
    npm run dev      # http://localhost:3000

Location only works on `localhost` or HTTPS, so to play on a phone, deploy it.

Or in Docker:

    docker rm -f bussibet # if it's already runnning
    docker build -t bussibet .
    docker run -d --init --name bussibet -p 127.0.0.1:3000:3000 bussibet

## Deploy (Vercel)
    npx vercel --prod
It's a Next.js app: `app/` holds the page and the API routes, `lib/` the game code.
For Helsinki, set `DIGITRANSIT_KEY` in the project, or let each player paste their own
key in the app. Keys are free: https://portal-api.digitransit.fi

## Accounts (Neon Auth)
Players sign in with Google or an email code. Set up once:
1. In Vercel, add Neon from the Marketplace (Storage → Neon) with **Auth** on, and connect it to
   this project. It sets `DATABASE_URL` and `NEON_AUTH_BASE_URL`.
2. Add `NEON_AUTH_COOKIE_SECRET` yourself (`openssl rand -base64 32`).
3. In the Neon Console, under Auth: add the production URL as a trusted domain, and your own
   Google OAuth credentials (Neon's shared ones are for development only).

Locally: `vercel env pull .env.local`, then add `NEON_AUTH_COOKIE_SECRET`. Without these
variables the game still runs; sign-in says it is not set up.

## Data
- Turku: data.foli.fi (no key). Only departures in the live feed can be bet on.
- Helsinki: Digitransit (key required). Pick a date and time to bet further ahead.
- Practice mode: invented buses, with a "pretend I'm at the stop" switch.

## Limits
Scores live in the browser and checks run there, so a determined player can cheat.
A shared leaderboard would need accounts and server-side check-in validation.
A miss is only recorded when the app is next open.
