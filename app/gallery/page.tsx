import { SiteImage } from "@/components/SiteImage";
import type { Metadata } from "next";
import { env } from "cloudflare:workers";
import { Footer, Header } from "@/components/SiteShell";
import { photoPlaces, site } from "@/lib/site-data";
import { sitePhotoUrl } from "@/lib/site-photo";
import { listWorkPhotos } from "@/lib/work-gallery";
import { getPublicTeam } from "@/lib/website-content";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {title:`Gallery | ${site.name}`};

export default async function GalleryPage() {
  const [extra,team] = await Promise.all([listWorkPhotos(env.BUCKET,"general"), getPublicTeam()]);
  const photos = [
    ...photoPlaces.filter(photo => photo.slot.startsWith("gallery-")).map(({slot, title}) => ({id:slot,url:sitePhotoUrl(slot),alt:title})),
    ...extra.map((photo,index)=>({id:photo.id,url:photo.url,alt:`Finished work by ${site.name} ${index+1}`})),
  ];
  return <div className="bh"><Header/><main className="bh-gallery-page">
    <section className="bh-container bh-gallery-page-intro">
      <span className="bh-section-label">THE GALLERY</span>
      <h1>Nail inspiration.</h1>
    </section>
    <section className="bh-container bh-gallery-page-grid" aria-label="Nail designs">
      {photos.map(photo=><SiteImage key={photo.id} src={photo.url} alt={photo.alt} loading="lazy"/>)}
    </section>
    {team.length > 0 && <section className="bh-container bh-gallery-team">
      <h2>Explore by artist</h2>
      <div className="bh-actions">{team.map(member=><a key={member.id} className="bh-text-link" href={`/team/${member.slug}#work`}>{member.name}</a>)}</div>
    </section>}
  </main><Footer/></div>;
}
