import { SiteImage } from "@/components/SiteImage";
import type { Metadata } from "next";
import { ArtistBookingLink, Footer, Header } from "@/components/SiteShell";
import { getPublicTeam } from "@/lib/website-content";
import { site } from "@/lib/site-data";

export const metadata: Metadata = {title:`Artists | ${site.name}`};
export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const team = await getPublicTeam();
  return <div className="bh"><Header/><main className="bh-subpage">
    <section className="bh-container bh-team-page-intro">
      <span className="bh-section-label">SAMPLE PROFILES</span>
      <h1>Meet the nail artists.</h1>
      {team.length === 0 && <p>No artists are listed yet.</p>}
    </section>
    <section className="bh-container bh-team-directory" aria-label={site.name + " team"}>
      {team.map(member=><article className="bh-directory-card" key={member.id}>
        <a href={"/team/"+member.slug} className="bh-directory-photo" aria-label={"View " + member.name}>
          <SiteImage src={member.image} alt={member.portrait ? member.name : "Nail inspiration"}/>
        </a>
        <div>
          <h2><a href={"/team/"+member.slug}>{member.name}</a></h2>
          <p>{member.role}</p>
          {member.phone && <a className="bh-phone-link" href={"tel:"+member.phone.replace(/[^+\d]/g,"")}>Call {member.name} at {member.phone}</a>}
          <div className="bh-actions">
            <a className="bh-text-link" href={"/team/"+member.slug}>View profile</a>
            <ArtistBookingLink member={member}/>
          </div>
        </div>
      </article>)}
    </section>
  </main><Footer/></div>;
}
