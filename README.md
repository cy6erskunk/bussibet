# BussiBet
Bet on a bus ahead of time, get to the stop, check in with GPS, score.

## Run
Locally:

    npm test
    npm start        # Node 18+, http://localhost:3000

Location only works on `localhost` or HTTPS, so to play on a phone, deploy it.

Or in Docker:

    docker rm -f bussibet # if it's already runnning
    docker build -t bussibet .
    docker run -d --init --name bussibet -p 127.0.0.1:3000:3000 bussibet

## Deploy (Vercel)
    npx vercel --prod
`public/` is served as the site and `api/` as serverless functions. No build step.
For Helsinki, set `DIGITRANSIT_KEY` in the project, or let each player paste their own
key in the app. Keys are free: https://portal-api.digitransit.fi

## Data
- Turku: data.foli.fi (no key). Only departures in the live feed can be bet on.
- Helsinki: Digitransit (key required). Pick a date and time to bet further ahead.
- Practice mode: invented buses, with a "pretend I'm at the stop" switch.

## Limits
Scores live in the browser and checks run there, so a determined player can cheat.
A shared leaderboard would need accounts and server-side check-in validation.
A miss is only recorded when the app is next open.
