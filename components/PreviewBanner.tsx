import { site } from "@/lib/site-data";
import Link from "next/link";

export default function PreviewBanner({admin = false}: {admin?: boolean}) {
  return <div className="fendi-preview-banner" role="note">
    <strong>Fendi preview.</strong> Test bookings only. Use sample contact details.
    {admin ? <Link prefetch={false} href="/">Back to website</Link> : <a href={site.tel}>{site.phone}</a>}
  </div>;
}
