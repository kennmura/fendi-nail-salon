import { env } from "cloudflare:workers";
import { cache } from "react";
import type { Service, Staff } from "./booking-types";
import { loadDirectoryCatalog, readWebsiteCatalog } from "./server-bookings";
import { staffSlug, teamImage } from "./site-data";
import { sitePhotoKey, sitePhotoSlot, sitePhotoUrl } from "./site-photo";
import { listWorkPhotos, type WorkPhoto } from "./work-gallery";

export type DirectoryMember = Pick<Staff, "id" | "name" | "role" | "weekly" | "overrides"> & {
  slug: string;
  image: string;
  portrait: boolean;
  phone?: string;
};

export type HomepageContent = {
  configured: boolean;
  team: DirectoryMember[];
  services: Service[];
  photos: Record<string, string>;
  gallery: WorkPhoto[];
};

// Fetch all known photo keys together, including new team portraits. The
// no-store photo endpoint resolves future uploads without cache invalidation.
const uploadedPhotos = cache(async (): Promise<Record<string, string>> => {
  if (!env.BUCKET) return {};
  const prefix = sitePhotoKey("");
  const photos: Record<string, string> = {};
  let cursor: string | undefined;
  do {
    const page: R2Objects = await env.BUCKET.list({prefix, cursor});
    for (const object of page.objects) {
      const slot = object.key.slice(prefix.length);
      if (sitePhotoSlot(sitePhotoUrl(slot)) === slot) photos[slot] = sitePhotoUrl(slot);
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return photos;
});

function directory(staff: Staff[], photos: Record<string, string>, includeSchedules: boolean): DirectoryMember[] {
  return staff.map(member => {
    const portrait = photos["team-" + member.id];
    return {
      id: member.id, name: member.name, role: member.role || "Nail artist",
      slug: staffSlug(member), image: portrait ?? teamImage(member.id), portrait: Boolean(portrait),
      ...(member.showPhone && member.phone ? {phone:member.phone} : {}),
      weekly: includeSchedules ? member.weekly : [],
      overrides: includeSchedules ? member.overrides : {},
    };
  });
}

export const getPublicTeam = cache(async (): Promise<DirectoryMember[]> => {
  const [{staff}, photos] = await Promise.all([
    loadDirectoryCatalog(env),
    uploadedPhotos().catch(() => ({})),
  ]);
  return directory(staff, photos, false);
});

/** A read-only homepage. Missing local bindings and an unmigrated preview
 * database fall back independently to the configured imagery and sample menu. */
export async function getHomepageContent({includeSchedules = false} = {}): Promise<HomepageContent> {
  const [catalog, photos, gallery] = await Promise.all([
    env.DB ? readWebsiteCatalog(env.DB).catch(() => null) : null,
    uploadedPhotos().catch(() => ({})),
    listWorkPhotos(env.BUCKET, "general").catch(() => []),
  ]);
  const team = directory(catalog?.staff ?? [], photos, includeSchedules);
  const listed = new Set(team.map(member => "team-" + member.id));
  return {
    configured: catalog?.configured ?? false,
    team,
    services: catalog?.services ?? [],
    photos: Object.fromEntries(Object.entries(photos).filter(([slot]) => !slot.startsWith("team-") || listed.has(slot))),
    gallery,
  };
}
