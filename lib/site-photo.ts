import { isValidRaster } from "./logo-image";
import { photoPlaces, teamImage } from "./site-data";

export const SITE_PHOTO_PATH = "/api/site-photo/";
export const MAX_SITE_PHOTO_BYTES = 2 * 1024 * 1024;
const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
const defaults = Object.fromEntries(photoPlaces.map(place => [place.slot, place.image]));

export function sitePhotoSlot(pathname: string): string | null {
  if (!pathname.startsWith(SITE_PHOTO_PATH)) return null;
  const slot = pathname.slice(SITE_PHOTO_PATH.length);
  return Object.hasOwn(defaults, slot) || /^team-[a-z0-9-]{1,80}$/.test(slot) ? slot : null;
}

export function sitePhotoKey(slot: string): string { return `website/photos/${slot}`; }
export function sitePhotoUrl(slot: string): string { return SITE_PHOTO_PATH + slot; }

function fallback(slot: string): string {
  if (slot.startsWith("team-")) return teamImage(slot.slice(5));
  return defaults[slot];
}

function error(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers });
}

export async function readSitePhoto(request: Request, slot: string, bucket?: R2Bucket): Promise<Response> {
  const object = bucket ? request.method === "HEAD" ? await bucket.head(sitePhotoKey(slot)) : await bucket.get(sitePhotoKey(slot)) : null;
  const type = object?.httpMetadata?.contentType;
  if (!object || (type !== "image/jpeg" && type !== "image/png")) {
    const location = new URL(fallback(slot), request.url).toString();
    return new Response(null, { status: 302, headers: { ...headers, Location: location } });
  }
  const imageHeaders = new Headers({ ...headers, "Content-Type": type, ETag: object.httpEtag });
  imageHeaders.set("Content-Length", String(object.size));
  const body = "body" in object ? (object as R2ObjectBody).body : null;
  return new Response(body, { status: 200, headers: imageHeaders });
}

export async function parseSitePhotoUpload(request: Request): Promise<{image: Uint8Array; type: "image/jpeg" | "image/png"} | Response> {
  const type = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (type !== "image/jpeg" && type !== "image/png") return error("Choose a JPEG or PNG photo.", 415);
  const reader = request.body?.getReader();
  if (!reader) return error("Choose a photo to upload.", 400);
  const buffer = new Uint8Array(MAX_SITE_PHOTO_BYTES);
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.byteLength > MAX_SITE_PHOTO_BYTES) {
        await reader.cancel();
        return error("Choose a photo under 2 MB.", 413);
      }
      buffer.set(value, size);
      size += value.byteLength;
    }
  } finally { reader.releaseLock(); }
  const image = buffer.subarray(0, size);
  if (!isValidRaster(image, type, MAX_SITE_PHOTO_BYTES)) return error("Choose a valid JPEG or PNG photo up to 4,096 pixels per side and 8 megapixels.", 400);
  return {image, type};
}

export async function writeSitePhoto(request: Request, slot: string, bucket?: R2Bucket): Promise<Response> {
  if (!bucket) return error("Photo storage is unavailable.", 503);
  if (request.method === "DELETE") {
    await bucket.delete(sitePhotoKey(slot));
    return new Response(null, { status: 204, headers });
  }
  const upload = await parseSitePhotoUpload(request);
  if (upload instanceof Response) return upload;
  await bucket.put(sitePhotoKey(slot), upload.image, { httpMetadata: { contentType: upload.type } });
  return new Response(null, { status: 204, headers });
}
