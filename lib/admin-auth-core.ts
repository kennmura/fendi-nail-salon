import { scrypt, timingSafeEqual } from "node:crypto";
import { Buffer } from "node:buffer";

export type AdminConfig = { BOOKING_ADMIN_EMAILS?: string };
export type AdminAccess = {
  state: "signin" | "forbidden" | "setup" | "locked" | "unlocked";
  identity?: { name: string; email: string };
  expiresAt?: number;
};
type Identity = { id: string; email: string; name: string };
type Credential = { salt: string; password_hash: string; scheme: string };
const COOKIE = "__Host-forma_admin";
const SESSION_SECONDS = 8 * 60 * 60;
const ATTEMPT_WINDOW = 15 * 60 * 1000;
const ATTEMPT_LIMIT = 5;
const SCRYPT_SCHEME = "scrypt-v1-n16384-r8-p5";
const commonHeaders = { "Cache-Control": "private, no-store", "Vary": "Cookie", "X-Content-Type-Options": "nosniff" };

function readIdentity(headers: Headers): Identity | null {
  const id = headers.get("oai-authenticated-user-id")?.trim();
  const email = headers.get("oai-authenticated-user-email")?.trim().toLowerCase();
  if (!id || !email) return null;
  let name = email;
  const encoded = headers.get("oai-authenticated-user-full-name");
  if (encoded && headers.get("oai-authenticated-user-full-name-encoding") === "percent-encoded-utf-8") {
    try { name = decodeURIComponent(encoded).trim() || email; } catch { /* Retain email when display name is malformed. */ }
  }
  return { id, email, name };
}

function isAllowed(user: Identity, config: AdminConfig): boolean {
  return (config.BOOKING_ADMIN_EMAILS || "").split(",").some(address => address.trim().toLowerCase() === user.email);
}

function sessionToken(headers: Headers): string | undefined {
  const cookies = (headers.get("cookie") || "").split(";").map(cookie => cookie.trim());
  const token = cookies.find(cookie => cookie.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
  return token && /^[a-f\d]{64}$/.test(token) ? token : undefined;
}

function randomHex(bytes: number): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(bytes))).toString("hex");
}
async function digest(token: string) {
  return Buffer.from(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token))).toString("hex");
}
function cookie(value: string, maxAge: number) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}
function json(body: unknown, status = 200, headers: Record<string,string> = {}) {
  return Response.json(body,{status,headers:{...commonHeaders,...headers}});
}
function derive(password: string, salt: string): Promise<Buffer> {
  return new Promise((resolve,reject) =>
    scrypt(password,Buffer.from(salt,"hex"),32,{N:16384,r:8,p:5,maxmem:32*1024*1024},(err,bytes) => err ? reject(err) : resolve(bytes)));
}
export async function resolveAccess(headers: Headers, config: AdminConfig, db: D1Database): Promise<AdminAccess> {
  const user = readIdentity(headers);
  if (!user) return {state:"signin"};
  if (!isAllowed(user,config)) return {state:"forbidden"};
  const identity = { name:user.name, email:user.email };
  const token = sessionToken(headers);
  if (token) {
    const active = await db.prepare("SELECT expires_at FROM admin_sessions WHERE digest = ? AND user_id = ? AND expires_at > ?")
      .bind(await digest(token),user.id,Date.now()).first<{expires_at:number}>();
    if (active) return {state:"unlocked",identity,expiresAt:active.expires_at};
  }
  const account = await db.prepare("SELECT 1 FROM admin_accounts WHERE user_id = ?").bind(user.id).first();
  return {state:account ? "locked" : "setup",identity};
}

async function reserveAttempt(db: D1Database, userId: string): Promise<number> {
  const now = Date.now(), cutoff = now - ATTEMPT_WINDOW;
  // Reserve before the KDF so parallel requests cannot bypass the per-account cap.
  const row = await db.prepare(`INSERT INTO admin_attempts (user_id,window_start,count) VALUES (?,?,1)
    ON CONFLICT(user_id) DO UPDATE SET
      window_start = CASE WHEN window_start <= ? THEN excluded.window_start ELSE window_start END,
      count = CASE WHEN window_start <= ? THEN 1 ELSE count + 1 END
    WHERE window_start <= ? OR count < ? RETURNING count`)
    .bind(userId,now,cutoff,cutoff,cutoff,ATTEMPT_LIMIT).first();
  if (row) return 0;
  const block = await db.prepare("SELECT window_start FROM admin_attempts WHERE user_id = ?").bind(userId).first<{window_start:number}>();
  return Math.max(1,Math.ceil(((block?.window_start ?? now) + ATTEMPT_WINDOW - now)/1000));
}

async function readPassword(request: Request): Promise<{password?: string; error?: Response}> {
  // A bounded JSON body prevents unexpected allocations from chunked requests.
  const body = request.body;
  if (!body || Number(request.headers.get("content-length")) > 4096) return {error:json({error:"Enter a password between 15 and 128 characters."},400)};
  const reader = body.getReader(), chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const {done,value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 4096) {
      await reader.cancel();
      return {error:json({error:"The request is too large."},413)};
    }
    chunks.push(value);
  }
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    const password: unknown = value?.password;
    if (typeof password === "string") {
      const length = [...password].length;
      if (length >= 15 && length <= 128) return {password};
    }
  } catch { /* Invalid JSON and invalid passwords share the same validation response. */ }
  return {error:json({error:"Enter a password between 15 and 128 characters."},400)};
}

async function openSession(db: D1Database, user: Identity, status: number, previousToken?: string) {
  const token = randomHex(32), expiresAt = Date.now() + SESSION_SECONDS * 1000;
  const statements = [
    db.prepare("DELETE FROM admin_sessions WHERE expires_at <= ?").bind(Date.now()),
    db.prepare("DELETE FROM admin_attempts WHERE user_id = ?").bind(user.id),
  ];
  if (previousToken) statements.push(db.prepare("DELETE FROM admin_sessions WHERE user_id = ? AND digest = ?").bind(user.id,await digest(previousToken)));
  statements.push(db.prepare("INSERT INTO admin_sessions (digest,user_id,expires_at) VALUES (?,?,?)").bind(await digest(token),user.id,expiresAt));
  await db.batch(statements);
  return json({state:"unlocked",identity:{name:user.name,email:user.email},expiresAt},status,{"Set-Cookie":cookie(token,SESSION_SECONDS)});
}

export async function authRequest(request: Request, config: AdminConfig, db: D1Database, action: string): Promise<Response> {
  if (action === "access" && request.method === "GET") return json(await resolveAccess(request.headers,config,db));
  if (!["setup","login","logout"].includes(action)) return json({error:"Page not found."},404);
  if (request.method !== "POST") return json({error:"Method not allowed."},405,{Allow:"POST"});
  if (request.headers.get("origin") !== new URL(request.url).origin || request.headers.get("sec-fetch-site") === "cross-site") return json({error:"Open the admin page to continue."},403);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") return json({error:"Send JSON data."},415);
  const user = readIdentity(request.headers);
  if (!user || !isAllowed(user,config)) return json({error:"Sign in with an authorized administrator account."},user ? 403 : 401);
  const token = sessionToken(request.headers);
  if (action === "logout") {
    if (token) await db.prepare("DELETE FROM admin_sessions WHERE digest = ? AND user_id = ?").bind(await digest(token),user.id).run();
    const account = await db.prepare("SELECT 1 FROM admin_accounts WHERE user_id = ?").bind(user.id).first();
    return json({state:account ? "locked" : "setup"},200,{"Set-Cookie":cookie("",0)});
  }

  const input = await readPassword(request);
  if (input.error || !input.password) return input.error ?? json({error:"Enter a password."},400);
  const account = await db.prepare("SELECT password_hash,salt,scheme FROM admin_accounts WHERE user_id = ?").bind(user.id).first<Credential>();
  if (action === "setup" && account) return json({error:"An admin password is already set. Sign in to continue."},409);
  if (action === "login" && !account) return json({error:"Set up your admin password first."},409);
  const retryAfter = await reserveAttempt(db,user.id);
  if (retryAfter) return json({error:"Too many attempts. Try again in a few minutes."},429,{"Retry-After":String(retryAfter)});
  if (action === "setup") {
    const salt = randomHex(16), hash = await derive(input.password,salt);
    const result = await db.prepare("INSERT OR IGNORE INTO admin_accounts (user_id,password_hash,salt,scheme) VALUES (?,?,?,?)").bind(user.id,hash.toString("hex"),salt,SCRYPT_SCHEME).run();
    if (!result.meta.changes) return json({error:"An admin password is already set. Sign in to continue."},409);
    return openSession(db,user,201,token);
  }
  if (!account || account.scheme !== SCRYPT_SCHEME) return json({error:"Could not verify the admin password."},401);
  const candidate = await derive(input.password,account.salt), expected = Buffer.from(account.password_hash,"hex");
  if (expected.length !== candidate.length || !timingSafeEqual(candidate,expected)) return json({error:"The password is incorrect."},401);
  return openSession(db,user,200,token);
}
