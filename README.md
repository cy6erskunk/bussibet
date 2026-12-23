# BussiBet
Bet on a bus ahead of time, get to the stop, check in with GPS, score. Keep a daily streak,
finish quests, collect badges, and race your friends.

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

## The game
- **Bets**: earlier calls pay more; catches in a row add up to double; checking in during the last minute adds 15.
- **Daily double**: one bet a day pays twice, but a miss costs its points (never below zero).
- **Daily streak**: one catch a day, Helsinki time. Every 7 days earns a shield (two at most), which covers a missed day.
- **Quests**: three a day, the same for everyone, plus a mystery ticket on the first catch.
- **Badges**: 27, all worked out from your caught bets (`lib/badges.js`).
- **Rivals**: duels (two players, or "quick duel" against a stranger), races (up to 20) and crews (a weekly
  table with no end). You join by link or code. If several players call the same bus, the first to check in gets +10.
- **Leaderboards**: this week, this week in your city, and all time. Weekly boards and rivals count points
  from buses only; quests and tickets add to your own total.
- **Your stops and reminders**: star a stop to see its next buses when you open the app, and set weekly reminders for it.

The rules are pure functions in `lib/` (`core`, `quests`, `badges`, `rewards`, `nudges`, `calendar`), shared by the
server, practice mode and the tests. The screens are React components in `app/game/`.

What others can see: a nickname or first name, an avatar, scores, and for crewmates which lines you caught.
Never your stops, your position or your full name. A stop shows only how many others have called a bus.

## Design options
Three redesigns to choose from, each a working front end on the same store, rules and API as the current one:
`/designs/plain` (system controls), `/designs/dash` (car dashboard) and `/designs/line` (one line, by time).
They live in `app/designs/`, with their shared logic in `hooks.js`. Delete the ones that are not picked.

## Scores on the server
Signed-in players' bets, rewards and rivals live in Postgres (`db/migrations/`). The server looks up
each bus and stop in the live feed itself, and uses its own clock, so bet and check-in times
can't be faked. `npm run build` applies pending migrations first when `DATABASE_URL` is set
(each Vercel preview gets its own Neon branch, migrated by its own build); `npm run migrate`
does it on its own.

## Reminders and pushes
Players turn notifications on under Me. On iPhone the app must first be added to the Home Screen. The push keys are made on first
use and kept in the database, so there is nothing to set up. What gets sent (`lib/reminders.js`):
- "Time to set off" for a bus you called, early enough for the walk from where you called it
- the weekly reminders you set
- race and duel results, and a note in the last three hours
- one streak rescue in the evening, and one hello after five quiet days; at most one of these a day, never at night

Something has to run `/api/cron/tick` for them to go out:
- Vercel Cron calls it once a day at 15:00 UTC (`vercel.json`; the Hobby plan allows no more). That covers the streak rescue.
- Any signed-in player using the app also triggers it, at most once a minute.
- **For on-time reminders, call it every minute.** On Vercel Pro, change the schedule to `* * * * *`. On Hobby, use an outside
  scheduler such as cron-job.org. Set `CRON_SECRET` and send it as `Authorization: Bearer <secret>` (Vercel Cron does so by itself).

## Data
Find stops near you, search by name, or move the map anywhere and tap "Stops in this area".
- Turku: data.foli.fi (no key). Only departures in the live feed can be bet on.
- Helsinki: Digitransit (key required). Pick a date and time to bet further ahead.
- Practice mode: invented buses, with a "pretend I'm at the stop" switch.

## Limits
Betting on real buses needs sign-in; practice mode stays in the browser.
The GPS position comes from the phone, so a player who fakes their location can still cheat.
Web apps cannot follow your location in the background, so "you are near your stop" shows only while the app is open.
