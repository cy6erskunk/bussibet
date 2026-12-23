import '@fontsource-variable/anybody/wdth.css';
import '@fontsource-variable/familjen-grotesk/wght.css';
import './line.css';
import Line from './line.js';

export const dynamic = 'force-dynamic';
export const viewport = { themeColor: '#f9b9d0', viewportFit: 'cover' };
export default function Page() { return <Line serverKey={!!process.env.DIGITRANSIT_KEY} />; }
