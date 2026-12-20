import { env } from "cloudflare:workers";
import { LOGO_PATH, readLogo, writeLogo } from "@/lib/booking-branding";
import { getAdminAccess, handleAdminAuth } from "@/lib/admin-auth";
import { handleBookingRequest } from "@/lib/server-bookings";
import { readSitePhoto, sitePhotoSlot, writeSitePhoto, SITE_PHOTO_PATH } from "@/lib/site-photo";
import { addWorkPhoto, deleteWorkPhoto, listWorkPhotos, readWorkPhoto, validGalleryScope, WORK_GALLERY_PATH } from "@/lib/work-gallery";

const fail = (error: string, status: number) => Response.json({error},{status,headers:{"Cache-Control":"private, no-store"}});

export async function handleBookingApi(request: Request): Promise<Response> {
  const config = env as Cloudflare.Env;
  const db = config.DB;
  const url = new URL(request.url);
  try {
    const logo = url.pathname === LOGO_PATH;
    const photo = sitePhotoSlot(url.pathname);
    const workGallery = url.pathname === WORK_GALLERY_PATH || url.pathname.startsWith(WORK_GALLERY_PATH + "/");
    const workParts = url.pathname.startsWith(WORK_GALLERY_PATH + "/") ? url.pathname.slice(WORK_GALLERY_PATH.length + 1).split("/") : [];
    if (workGallery && request.method === "GET" && url.pathname === WORK_GALLERY_PATH) {
      const scope = url.searchParams.get("scope");
      return validGalleryScope(scope) ? Response.json({photos:await listWorkPhotos(config.BUCKET,scope)},{headers:{"Cache-Control":"no-store"}}) : fail("Choose a gallery.",400);
    }
    if (workGallery && (request.method === "GET" || request.method === "HEAD") && workParts.length === 2 && validGalleryScope(workParts[0])) return readWorkPhoto(request,config.BUCKET,workParts[0],workParts[1]);
    if (workGallery && !((request.method === "POST" && workParts.length === 1) || (request.method === "DELETE" && workParts.length === 2))) return fail("This gallery item was not found.",404);
    if (url.pathname.startsWith(SITE_PHOTO_PATH) && !photo) return fail("This photo was not found.",404);
    if (photo && (request.method === "GET" || request.method === "HEAD")) return await readSitePhoto(request,photo,config.BUCKET);
    if (photo && request.method !== "PUT" && request.method !== "DELETE") return new Response(null,{status:405,headers:{Allow:"GET, HEAD, PUT, DELETE","Cache-Control":"no-store"}});
    if (logo && (request.method === "GET" || request.method === "HEAD")) return await readLogo(request,config.BUCKET);
    if (logo && request.method !== "PUT" && request.method !== "DELETE") {
      return new Response(null,{status:405,headers:{Allow:"GET, HEAD, PUT, DELETE","Cache-Control":"no-store"}});
    }
    if (!db) return fail("The booking database is unavailable.",503);
    if (url.pathname.startsWith("/api/admin/")) return await handleAdminAuth(request,url.pathname.slice("/api/admin/".length));
    const marked = request.headers.get("X-Forma-Admin") === "1";
    if ((logo || photo || workGallery) && !marked) return fail("An unlocked admin workspace is required to update photos.",403);
    const publicOnly = !marked && (url.searchParams.get("public") === "1" || (url.pathname === "/api/bookings" && request.method === "POST") || (request.method === "POST" && /^\/api\/cancellations\/(lookup|confirm)$/.test(url.pathname)));
    const access = publicOnly ? null : await getAdminAccess(request.headers);
    const admin = access?.state === "unlocked";
    if (marked && !admin) return fail("Unlock your admin workspace to continue.",403);
    if (admin && request.method !== "GET" && (request.headers.get("origin") !== url.origin || request.headers.get("sec-fetch-site") === "cross-site")) return fail("Open the admin page to continue.",403);
    if (logo) return await writeLogo(request,config.BUCKET);
    if (photo) {
      if (photo.startsWith("team-") && !await db.prepare("SELECT 1 FROM staff WHERE id = ?").bind(photo.slice(5)).first()) return fail("This team member was not found.",404);
      return await writeSitePhoto(request,photo,config.BUCKET);
    }
    if (workGallery) {
      const scope = workParts[0];
      if (!validGalleryScope(scope)) return fail("Choose a gallery.",400);
      if (scope !== "general" && !await db.prepare("SELECT 1 FROM staff WHERE id = ?").bind(scope).first()) return fail("This team member was not found.",404);
      return request.method === "POST" ? addWorkPhoto(request,config.BUCKET,scope) : deleteWorkPhoto(config.BUCKET,scope,workParts[1]);
    }
    return await handleBookingRequest(request,db,{
      admin, bucket: config.BUCKET, demo: config.BOOKING_DEMO_DATA === "true",
      fendiPreview: config.BOOKING_FENDI_PREVIEW !== "false",
      identity: admin ? access.identity : undefined,
    });
  } catch {
    // Suppress request inputs, session tokens and platform identity from error output.
    return fail("The booking system could not complete this request. Please try again.",503);
  }
}
