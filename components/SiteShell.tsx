import Link from "next/link";
import { site } from "@/lib/site-data";
import "./directory.css";

function Wordmark() {
  return <Link prefetch={false} className="bh-wordmark" href="/" aria-label={site.name + " home"}>
    <span>{site.wordmark}</span><small>{site.tagline.toUpperCase()}</small>
  </Link>;
}

export function Header() {
  return <>
    <div className="bh-preview" role="note">Sample profiles and availability · Test bookings only</div>
    <header className="bh-header">
      <div className="bh-container bh-header-inner">
        <Wordmark/>
        <nav className="bh-nav" aria-label="Main navigation">
          <Link prefetch={false} href="/#services">Services</Link><Link prefetch={false} href="/team">Artists</Link><Link prefetch={false} href="/gallery">Gallery</Link><Link prefetch={false} href="/#visit">Visit</Link>
        </nav>
        <Link prefetch={false} className="bh-button" href="/book">Book a time</Link>
      </div>
    </header>
  </>;
}

export function ArtistBookingLink({ member }: { member: { id: string; name: string } }) {
  return <a className="bh-button" href={"/book?staff=" + encodeURIComponent(member.id)}
    aria-label={"Book a time with " + member.name}>Book a time</a>;
}

export function Footer() {
  return <footer className="bh-footer">
    <div className="bh-container bh-footer-grid">
      <Wordmark/>
      <a href={site.directions} target="_blank" rel="noopener noreferrer">{site.address}</a>
      <a href={site.tel}>{site.phone}</a>
      {site.instagram && <a href={site.instagram} target="_blank" rel="noopener noreferrer">Instagram</a>}
    </div>
  </footer>;
}
