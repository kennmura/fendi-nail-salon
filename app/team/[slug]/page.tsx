import { SiteImage } from "@/components/SiteImage";
import Link from "next/link";
import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { notFound } from "next/navigation";
import { ArtistBookingLink, Footer, Header } from "@/components/SiteShell";
import StaffAvailability from "@/components/StaffAvailability";
import { site } from "@/lib/site-data";
import { getPublicTeam } from "@/lib/website-content";
import { listWorkPhotos } from "@/lib/work-gallery";

export const dynamic = "force-dynamic";

type Props = {params:Promise<{slug:string}>};

async function profile(params: Props["params"]) {
  const [{slug}, team] = await Promise.all([params, getPublicTeam()]);
  return team.find(person => person.slug === slug);
}

export async function generateMetadata({params}: Props): Promise<Metadata> {
  const member = await profile(params);
  return {title:(member?.name ?? "Artists") + " | " + site.name};
}

export default async function ProfilePage({params}: Props) {
  const member = await profile(params);
  if (!member) notFound();
  const work = await listWorkPhotos(env.BUCKET,member.id);
  return <div className="bh"><Header/><main>
    <section className="bh-container bh-profile">
      <SiteImage loading="eager" src={member.image} alt={member.portrait ? member.name : "Nail inspiration"}/>
      <div>
        <Link prefetch={false} className="bh-text-link" href="/team">All nail artists</Link>
        <span className="bh-section-label">SAMPLE PROFILE</span>
        <h1>{member.name}</h1>
        <p>{member.role}</p>
        {!member.portrait && <p>Photo shown for inspiration.</p>}
        {member.phone && <a className="bh-phone-link" href={"tel:"+member.phone.replace(/[^+\d]/g,"")}>Call {member.name} at {member.phone}</a>}
        <div className="bh-actions">
          <ArtistBookingLink member={member}/>
          <a className="bh-text-link" href="#availability">See availability</a>
        </div>
      </div>
    </section>
    <section className="bh-container bh-profile-work" id="work">
      {work.length > 0 && <>
        <h2>Finished work</h2>
        <div className="bh-profile-work-grid">
          {work.map((photo,index)=><SiteImage key={photo.id} src={photo.url} alt={"Finished work by "+member.name+", photo "+(index+1)} loading="lazy"/>)}
        </div>
      </>}
      <Link prefetch={false} className="bh-text-link" href="/gallery">Visit the full gallery</Link>
    </section>
    <section className="bh-profile-detail" id="availability">
      <div className="bh-container">
        <span className="bh-section-label">BOOKING PREVIEW</span>
        <h2>Sample availability</h2>
        <p>Choose a service and date to see sample times. Only test bookings can be saved here.</p>
        <StaffAvailability staffId={member.id} staffName={member.name}/>
      </div>
    </section>
  </main><Footer/></div>;
}
