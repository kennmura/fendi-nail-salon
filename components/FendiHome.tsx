import { getHomepageContent } from "@/lib/website-content";
import { site, type Artist, type Service } from "@/src/config/site";
import HomePageView from "@/src/home/FendiHome";
import "@/src/home/home.css";
import "@/src/home/sections.css";

export default async function FendiHome() {
  const { verified } = site;
  const { configured, team, photos, services, gallery } = await getHomepageContent({
    includeSchedules: verified.artists && verified.schedules,
  });
  const artists: Artist[] = configured
    ? team.map(({ id, name, role, image, weekly, overrides, slug }) => {
        const sample = site.artists.find(a => a.id === id);
        return {
          id, name, specialty: role, image, profile: "/team/" + slug,
          weekly: weekly.length ? weekly : sample?.weekly ?? site.hours,
          overrides,
        };
      })
    : site.artists;
  const menu: Service[] = configured
    ? services.map(({ id, name, price, duration, staffIds }) => ({ id, name, price, minutes: duration, staffIds }))
    : site.services;
  const looks = [
    ...site.gallery.map((look, i) => {
      const image = photos["gallery-" + (i + 1)];
      return image ? { ...look, image, name: "Fendi design " + (i + 1), managed: true } : look;
    }),
    ...gallery.map(({ id, url }, i) => ({ id, image: url, name: "Salon work " + (i + 1), managed: true })),
  ];
  return <HomePageView artists={artists} services={menu} looks={looks} photos={photos} managed={configured} />;
}
