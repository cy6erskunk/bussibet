export default function manifest() {
  return {
    name: 'BussiBet', short_name: 'BussiBet', description: 'Call a bus, race it to the stop, beat your friends.',
    id: '/', start_url: '/', display: 'standalone', orientation: 'portrait', background_color: '#14123a', theme_color: '#14123a',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
    shortcuts: [{ name: 'My rides', url: '/?tab=rides' }, { name: 'Rivals', url: '/?tab=compete' }],
  };
}
