import { parseSitePhotoUpload } from "./site-photo";

export const WORK_GALLERY_PATH = "/api/work-gallery";
export type WorkPhoto = {id: string; url: string; uploadedAt: string};
const headers = {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"};
const idPattern = /^[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12}$/;

export function validGalleryScope(scope: string | null): scope is string {
  return scope === "general" || Boolean(scope && /^[a-z0-9-]{1,80}$/.test(scope));
}

function prefix(scope: string): string { return `website/work/${scope}/`; }
export function workPhotoUrl(scope: string, id: string): string { return `${WORK_GALLERY_PATH}/${scope}/${id}`; }

export async function listWorkPhotos(bucket: R2Bucket | undefined, scope: string): Promise<WorkPhoto[]> {
  if (!bucket) return [];
  const listed = await bucket.list({prefix:prefix(scope),limit:100});
  return listed.objects.filter(object => idPattern.test(object.key.slice(prefix(scope).length)))
    .map(object => ({id:object.key.slice(prefix(scope).length),url:workPhotoUrl(scope,object.key.slice(prefix(scope).length)),uploadedAt:object.uploaded.toISOString()}))
    .sort((a,b) => b.uploadedAt.localeCompare(a.uploadedAt));
}

export async function readWorkPhoto(request: Request, bucket: R2Bucket | undefined, scope: string, id: string): Promise<Response> {
  if (!bucket || !idPattern.test(id)) return new Response(null,{status:404,headers});
  const object = request.method === "HEAD" ? await bucket.head(prefix(scope)+id) : await bucket.get(prefix(scope)+id);
  const type = object?.httpMetadata?.contentType;
  if (!object || (type !== "image/jpeg" && type !== "image/png")) return new Response(null,{status:404,headers});
  const imageHeaders = new Headers({...headers,"Content-Type":type,ETag:object.httpEtag});
  imageHeaders.set("Content-Length",String(object.size));
  const body = "body" in object ? (object as R2ObjectBody).body : null;
  return new Response(body,{status:200,headers:imageHeaders});
}

export async function addWorkPhoto(request: Request, bucket: R2Bucket | undefined, scope: string): Promise<Response> {
  if (!bucket) return Response.json({error:"Photo storage is unavailable."},{status:503,headers});
  const current = await bucket.list({prefix:prefix(scope),limit:51});
  if (current.objects.length >= 50) return Response.json({error:"This gallery has reached 50 photos. Remove one before adding another."},{status:409,headers});
  const upload = await parseSitePhotoUpload(request);
  if (upload instanceof Response) return upload;
  const id = crypto.randomUUID();
  await bucket.put(prefix(scope)+id,upload.image,{httpMetadata:{contentType:upload.type}});
  return Response.json({photo:{id,url:workPhotoUrl(scope,id),uploadedAt:new Date().toISOString()}},{status:201,headers});
}

export async function deleteWorkPhoto(bucket: R2Bucket | undefined, scope: string, id: string): Promise<Response> {
  if (!bucket) return Response.json({error:"Photo storage is unavailable."},{status:503,headers});
  if (!idPattern.test(id) || !await bucket.head(prefix(scope)+id)) return new Response(null,{status:404,headers});
  await bucket.delete(prefix(scope)+id);
  return new Response(null,{status:204,headers});
}
