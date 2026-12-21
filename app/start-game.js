'use client';
// Starts the DOM-driven game once the page markup is on screen.
// Leaflet touches `window` when it loads, so it is imported here, in the browser only.
import { useEffect } from 'react';
import { start } from '../lib/game.js';

export default function StartGame() {
  useEffect(() => {
    import('leaflet').then(m => start(m.default), () => start(null));
  }, []);
  return null;
}
