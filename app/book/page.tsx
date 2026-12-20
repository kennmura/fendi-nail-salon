import type { Metadata } from 'next';
import { PublicBooking } from '@/components/BookFlow';
import PreviewBanner from '@/components/PreviewBanner';
import { site } from '@/lib/site-data';
export const metadata: Metadata = { title: `Booking preview | ${site.name}`, robots: {index:false, follow:false} };
export default function BookingPage() { return <><PreviewBanner /><PublicBooking /></>; }
