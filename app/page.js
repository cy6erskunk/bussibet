import AccountBar from './account-bar.js';
import StartGame from './start-game.js';

// Read per request, so the HSL key box follows DIGITRANSIT_KEY as the server sees it.
export const dynamic = 'force-dynamic';

export default function Home() {
  // With a server key, players never need their own.
  const serverKey = !!process.env.DIGITRANSIT_KEY;
  return (
    <>
      <header>
        <div className="brand"><h1>🚌 BussiBet</h1><div className="score"><b id="points">0</b> pts · <span id="streak"></span></div></div>
        <div className="level"><span id="levelName"></span><span id="levelNext"></span></div>
        <div className="bar"><i id="levelBar"></i></div>
        <AccountBar />
      </header>
      <main>
        <section id="tab-bet">
          <div className="row">
            <select id="city" aria-label="City" defaultValue="hsl">
              <option value="hsl">Helsinki (HSL)</option><option value="foli">Turku (Föli)</option><option value="demo">Practice mode</option>
            </select>
            <button id="locate">📍 Stops near me</button>
          </div>
          <form id="searchForm" className="row"><input id="query" placeholder="Stop name or number" aria-label="Stop name or number" /><button>Search</button></form>
          <details id="keyBox" data-server-key={serverKey ? '1' : undefined} hidden={serverKey}><summary>HSL key setup</summary>
            <p>HSL needs a free key from <a href="https://portal-api.digitransit.fi" target="_blank" rel="noopener">portal-api.digitransit.fi</a>. Paste it here; it stays on this device and is sent only to this app&apos;s server, which passes it to Digitransit.</p>
            <form id="keyForm" className="row"><input id="key" type="password" placeholder="Digitransit key" autoComplete="off" /><button>Save</button></form>
          </details>
          <div id="map" aria-label="Map of nearby bus stops" hidden></div>
          <div id="stops"></div>
          <div id="board"></div>
          <p id="credit" className="muted"></p>
        </section>
        <section id="tab-rides" hidden></section>
        <section id="tab-trophies" hidden></section>
      </main>
      <nav>
        <button data-tab="bet" className="on">🎯 Bet</button>
        <button data-tab="rides">🎟️ My rides <em id="openCount"></em></button>
        <button data-tab="trophies">🏆 Trophies</button>
      </nav>
      <div id="toast" role="status"></div>
      <canvas id="confetti"></canvas>
      <StartGame />
    </>
  );
}
