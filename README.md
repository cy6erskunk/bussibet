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
key under "HSL key setup", which only shows when the server has no key. Keys are free: https://portal-api.digitransit.fi

## Accounts (Neon Auth)
Players sign in with Google or an email code. Set up once:
1. In Vercel, add Neon from the Marketplace (Storage → Neon) with **Auth** on, and connect it to
   this project. It sets `DATABASE_URL` and `NEON_AUTH_BASE_URL`.
2. Add `NEON_AUTH_COOKIE_SECRET` yourself (`openssl rand -base64 32`).
3. In the Neon Console, under Auth: add the production URL as a trusted domain, and your own
   Google OAuth credentials (Neon's shared ones are for development only).

Locally: `vercel env pull .env.local`, then add `NEON_AUTH_COOKIE_SECRET`. Without these
variables the game still runs; sign-in says it is not set up.

## Scores on the server
Signed-in players' bets and the leaderboard live in Postgres (`db/migrations/`). The API in `app/api/bets` looks up
each bus and stop in the live feed itself, and uses the server clock, so bet and check-in times
can't be faked. `npm run build` applies pending migrations first when `DATABASE_URL` is set
(each Vercel preview gets its own Neon branch, migrated by its own build); `npm run migrate`
does it on its own.

## Data
Find stops near you, search by name, or move the map anywhere and tap "Stops in this area".
- Turku: data.foli.fi (no key). Only departures in the live feed can be bet on.
- Helsinki: Digitransit (key required). Pick a date and time to bet further ahead.
- Practice mode: invented buses, with a "pretend I'm at the stop" switch.

## Limits
Betting on real buses needs sign-in; practice mode stays in the browser.
The GPS position comes from the phone, so a player who fakes their location can still cheat.
Badges are worked out from the bets the app has loaded (open ones and the last 30).
