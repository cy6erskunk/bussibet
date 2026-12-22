import '@fontsource-variable/overpass/wght.css';
import '@fontsource-variable/doto/wght.css';
import 'leaflet/dist/leaflet.css';
import './globals.css';

export const metadata = {
  title: 'BussiBet: call your bus, catch your bus',
  description: 'Call a bus, race it to the stop, and beat your friends. For Helsinki and Turku.',
  icons: { icon: '/icon-192.png', apple: '/apple-icon.png' },
  appleWebApp: { capable: true, title: 'BussiBet', statusBarStyle: 'black-translucent' },
};
export const viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#14123a' };

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}</body></html>;
}
