import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const project = fileURLToPath(new URL("../", import.meta.url));
const origin = "https://studio.example.test";
export const owner = { "oai-authenticated-user-id": "fixture-owner", "oai-authenticated-user-email": "owner@example.test" };
export const marked = { "X-Forma-Admin": "1" };

export async function startWorker({ fixtureRoutes = "", bindings = {}, storageDirectory, migrate = true, logoStorage = true } = {}) {
  const root = path.join(project, "dist/server");
  const config = JSON.parse(await readFile(path.join(root, "wrangler.json"), "utf8"));
  const paths = (await readdir(root, { recursive: true })).filter(p => p.endsWith(".js") || p.endsWith(".mjs"));
  const migrationRoot = path.join(project, "drizzle");
  const migrations = (await readdir(migrationRoot)).filter(file => file.endsWith(".sql")).sort();
  const statements = [];
  for (const file of migrations) {
    const sql = await readFile(path.join(migrationRoot, file), "utf8");
    statements.push(...sql.split("--> statement-breakpoint").map(statement => statement.trim()).filter(Boolean));
  }
  // This entry exists only inside the temporary test Worker. The application receives
  // real production requests unchanged. Fixture requests initialize D1 and advance expiry.
  const fixture = `
    import app from "./${config.main}";
    export default {
      async fetch(request, env, ctx) {
        const pathname = new URL(request.url).pathname;
        if (pathname === "/__test/migrate") {
          await env.DB.batch(${JSON.stringify(statements)}.map(sql => env.DB.prepare(sql)));
          return new Response(null, {status:204});
        }
        if (pathname === "/__test/expire") {
          await env.DB.prepare("UPDATE admin_sessions SET expires_at = ?").bind(Date.now() - 1000).run();
          return new Response(null, {status:204});
        }
        ${fixtureRoutes}
        return app.fetch(request, env, ctx);
      }
    };
  `;
  const runtime = new Miniflare(convertV4MiniflareOptions({
    modulesRoot: root,
    modules: [
      { type: "ESModule", path: path.join(root, "test-entry.js"), contents: fixture },
      ...paths.map(name => ({ type: "ESModule", path: path.join(root, name) })),
    ],
    compatibilityDate: config.compatibility_date,
    compatibilityFlags: config.compatibility_flags,
    bindings: { BOOKING_ADMIN_EMAILS: owner["oai-authenticated-user-email"], BOOKING_DEMO_DATA: "true", ...bindings },
    cf: false,
    d1Databases: ["DB"],
    r2Buckets: logoStorage ? ["BUCKET"] : [],
    // Windows sandbox TEMP paths can exceed SQLite's path limit. Keep every
    // disposable test store in the ignored checkout-local runtime directory.
    resourcePersistencePath: storageDirectory ?? path.join(project, ".sites-runtime", "test-" + randomUUID()),
  }));
  function request(pathname, { method = "GET", headers = {}, body, rawBody } = {}) {
    return runtime.dispatchFetch(origin + pathname, {
      method,
      headers: { ...(body ? { "Content-Type": "application/json", origin } : {}), ...headers },
      ...(rawBody !== undefined ? {body: rawBody} : body ? {body: JSON.stringify(body)} : {}),
      redirect: "manual",
    });
  }
  try {
    if (migrate) assert.equal((await request("/__test/migrate")).status, 204);
    return { request, close: () => runtime.dispose(), origin };
  } catch (error) {
    await runtime.dispose();
    throw error;
  }
}

export function nextMonday(today) {
  const day = new Date(today + "T12:00:00Z");
  day.setUTCDate(day.getUTCDate() + ((8 - day.getUTCDay()) % 7) + 7);
  return day.toISOString().slice(0, 10);
}

export function sessionCookie(response) {
  const header = response.headers.get("Set-Cookie");
  assert.ok(header?.startsWith("__Host-forma_admin="), "Expected the admin session cookie");
  for (const attribute of ["Secure", "HttpOnly", "SameSite=Strict", "Path=/"]) {
    assert.ok(header.split(/;\s*/).includes(attribute), "Missing cookie attribute " + attribute);
  }
  assert.ok(!header.toLowerCase().includes("domain="), "Session cookie must be host-only");
  assert.ok(/;\s*Max-Age=[1-9]\d*/i.test(header), "Session cookie needs an expiry");
  return header.split(";")[0];
}

