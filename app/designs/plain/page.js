import './plain.css';
import Plain from './plain.js';

export const dynamic = 'force-dynamic';
export const viewport = { themeColor: [{ media: '(prefers-color-scheme: light)', color: '#f2f2f7' }, { media: '(prefers-color-scheme: dark)', color: '#000000' }] };
export default function Page() { return <Plain serverKey={!!process.env.DIGITRANSIT_KEY} />; }
