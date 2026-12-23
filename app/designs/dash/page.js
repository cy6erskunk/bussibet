import '@fontsource-variable/saira/wght.css';
import './dash.css';
import Dash from './dash.js';

export const dynamic = 'force-dynamic';
export const viewport = { themeColor: '#141516' };
export default function Page() { return <Dash serverKey={!!process.env.DIGITRANSIT_KEY} />; }
