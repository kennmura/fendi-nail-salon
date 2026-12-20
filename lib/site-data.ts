import { site } from "@/src/config/site";

export { site };

/** Retain existing staff IDs and profile URLs through admin name changes. */
export function teamImage(id: string) {
  return site.artists.find(member => member.id === id)?.image ?? site.media.salon;
}

export function staffSlug(member: {id: string; name: string}): string {
  if (site.artists.some(person => person.id === member.id) && member.id.endsWith("-preview")) {
    return member.id.slice(0, -"-preview".length);
  }
  const name = member.name.normalize("NFKD").toLowerCase().replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "team-member";
  return `${name}-${member.id}`;
}

export const photoPlaces = [
  { slot: "hero", title: "Homepage cover", image: site.media.desktop.still },
  { slot: "salon", title: site.salon.label, image: site.media.salon },
  ...site.menu.features.map(({id, slot, image}) => ({
    slot, image, title: site.services.find(service => service.id === id)?.name ?? "Featured service",
  })),
  ...site.gallery.map((look, index) => ({
    slot: "gallery-" + (index + 1), title: "Gallery photo " + (index + 1), image: look.image,
  })),
  { slot: "visit", title: site.visit.label, image: site.media.visit },
];
