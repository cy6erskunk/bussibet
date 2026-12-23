import './globals.css';
import Game from './game/index.js';

// Read per request, so the HSL key box follows DIGITRANSIT_KEY as the server sees it.
export const dynamic = 'force-dynamic';

export default function Home() {
  // With a server key, players never need their own.
  return <Game serverKey={!!process.env.DIGITRANSIT_KEY} />;
}
