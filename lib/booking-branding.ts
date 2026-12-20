import { isValidLogo } from "./logo-image";
import { MAX_LOGO_BYTES } from "./logo-limits";
import type { Settings } from "./booking-types";

export const LOGO_PATH = "/api/branding/logo";
const objectKey = "branding/logo";
const logoHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

function isLogoType(value?: string): value is "image/png" | "image/jpeg" {
  return value === "image/png" || value === "image/jpeg";
}

function error(message: string, status: number) {
  return Response.json({error:message}, {status,headers:logoHeaders});
}

export async function brandedSettings(settings: Settings, bucket?: R2Bucket): Promise<Settings> {
  // The public URL is derived only from our own object metadata, never client input.
  const business = {...settings};
  delete business.logoUrl;
  if (!bucket) return business;
  try {
    const object = await bucket.head(objectKey);
    if (object && isLogoType(object.httpMetadata?.contentType)) {
      return {...business, logoUrl:LOGO_PATH + "?v=" + encodeURIComponent(object.etag)};
    }
  } catch {
    // An optional branding read must not prevent a customer from booking.
  }
  return business;
}

function matchesETag(request: Request, httpETag: string): boolean {
  const candidates = request.headers.get("If-None-Match");
  if (!candidates) return false;
  return candidates.split(",").some(value => {
    const tag = value.trim();
    return tag === "*" || tag.replace(/^W\//,"") === httpETag;
  });
}

export async function readLogo(request: Request, bucket?: R2Bucket): Promise<Response> {
  if (!bucket) return new Response(null,{status:404,headers:logoHeaders});
  const head = request.method === "HEAD";
  const object = head ? await bucket.head(objectKey) : await bucket.get(objectKey);
  const type = object?.httpMetadata?.contentType;
  if (!object || !isLogoType(type)) return new Response(null,{status:404,headers:logoHeaders});
  const headers = new Headers({...logoHeaders,"ETag":object.httpEtag,"Content-Type":type});
  const body = "body" in object ? (object as R2ObjectBody).body : null;
  if (matchesETag(request,object.httpEtag)) {
    await body?.cancel();
    return new Response(null,{status:304,headers});
  }
  headers.set("Content-Length",String(object.size));
  return new Response(body,{status:200,headers});
}

// Writes reach this function only after the admin session, marker and origin checks.
export async function writeLogo(request: Request, bucket?: R2Bucket): Promise<Response> {
  if (!bucket) return error("Logo storage is unavailable. Please try again later.",503);
  if (request.method === "DELETE") {
    await bucket.delete(objectKey);
    return new Response(null,{status:204,headers:logoHeaders});
  }
  const type = request.headers.get("Content-Type")?.split(";")[0].trim().toLowerCase();
  if (!isLogoType(type)) return error("Choose a PNG or JPEG image.",415);
  const tooLarge = () => error("Choose a logo no larger than 512 KiB.",413);
  const reader = request.body?.getReader();
  if (!reader) return error("Choose a logo image.",400);
  // File size is bounded even when a client omits or misstates Content-Length.
  const buffer = new Uint8Array(MAX_LOGO_BYTES);
  let size = 0;
  try {
    for (;;) {
      const {value,done} = await reader.read();
      if (done) break;
      if (size + value.byteLength > MAX_LOGO_BYTES) {
        await reader.cancel();
        return tooLarge();
      }
      buffer.set(value,size);
      size += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  const image = buffer.subarray(0,size);
  if (!isValidLogo(image,type)) return error("Choose a valid PNG or JPEG up to 4,096 pixels per side and 8 megapixels.",400);
  await bucket.put(objectKey,image,{httpMetadata:{contentType:type}});
  return new Response(null,{status:204,headers:logoHeaders});
}
