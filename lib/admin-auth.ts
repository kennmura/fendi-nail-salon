import { env } from "cloudflare:workers";
import { authRequest, resolveAccess, type AdminConfig } from "./admin-auth-core";
export type { AdminAccess } from "./admin-auth-core";

const config = () => env as Cloudflare.Env & AdminConfig & {BOOKING_DEV_IDENTITY_EMAIL?: string};

// A developer may explicitly opt in to a synthetic local identity. It still needs
// an allowlisted email, a manually enrolled password and a valid session. The
// production bundle compile-time eliminates this preview-only branch.
function identityHeaders(original: Headers): Headers {
  if (import.meta.env.DEV && config().BOOKING_DEV_IDENTITY_EMAIL && !original.has("oai-authenticated-user-id")) {
    const email = config().BOOKING_DEV_IDENTITY_EMAIL!.trim().toLowerCase();
    const headers = new Headers(original);
    headers.set("oai-authenticated-user-email",email);
    headers.set("oai-authenticated-user-id","local-preview:" + email);
    return headers;
  }
  return original;
}
export function getAdminAccess(headers: Headers) {
  const database = config().DB;
  if (!database) throw new Error("The authorization database is unavailable.");
  return resolveAccess(identityHeaders(headers),config(),database);
}
export function handleAdminAuth(request: Request, action: string) {
  const database = config().DB;
  if (!database) throw new Error("The authorization database is unavailable.");
  const headers = identityHeaders(request.headers);
  const authenticated = headers === request.headers ? request : new Request(request,{headers});
  return authRequest(authenticated,config(),database,action);
}
