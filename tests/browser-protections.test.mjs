import assert from "node:assert/strict";
import test from "node:test";
import { startWorker } from "./worker-fixture.mjs";

function directive(response, name) {
  const policy = response.headers.get("Content-Security-Policy") ?? "";
  const value = policy.split(";").map(part => part.trim()).find(part => part.startsWith(name + " "));
  assert.ok(value, "Expected policy directive " + name);
  return value.slice(name.length + 1);
}

test("customer and admin pages have distinct frame rules and fresh script nonces", async t => {
  const { request, close } = await startWorker();
  t.after(close);
  const nonces = new Set();
  for (const path of ["/book", "/book", "/admin"]) {
    const page = await request(path);
    assert.equal(page.status, 200);
    assert.equal(directive(page, "frame-ancestors"), path === "/book" ? "'self'" : "'none'");
    assert.equal(page.headers.get("X-Frame-Options"), path === "/book" ? "SAMEORIGIN" : "DENY");
    assert.match(page.headers.get("Cache-Control"), /no-store/);
    assert.equal(page.headers.get("Referrer-Policy"), "no-referrer");
    assert.equal(directive(page, "form-action"), "'self'");
    assert.equal(directive(page, "media-src"), "'self' blob:");
    const nonce = directive(page, "script-src").match(/'nonce-([a-zA-Z0-9+/=_-]+)'/)?.[1];
    assert.ok(nonce);
    assert.ok(!nonces.has(nonce));
    nonces.add(nonce);
    const markup = await page.text();
    const inline = [...markup.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)]
      .filter(([, attributes, body]) => !/\bsrc=|\btype="application\/(?:json|ld\+json)"/i.test(attributes) && body.trim());
    assert.ok(inline.length > 0, "Expected inline hydration scripts");
    for (const [, attributes] of inline) assert.ok(attributes.includes('nonce="' + nonce + '"'), "Hydration script must match the document nonce");
  }
});

test("only the customer page permits framing by configured HTTPS website origins", async t => {
  const { request, close } = await startWorker({ bindings: {
    BOOKING_EMBED_ORIGINS: "https://salon.example.com/, http://example.com, *, https://other.example/path",
  }});
  t.after(close);
  const booking = await request("/book");
  assert.equal(directive(booking, "frame-ancestors"), "'self' https://salon.example.com");
  assert.equal(booking.headers.get("X-Frame-Options"), null);
  const admin = await request("/admin");
  assert.equal(directive(admin, "frame-ancestors"), "'none'");
  assert.equal(admin.headers.get("X-Frame-Options"), "DENY");
});

test("form submissions go through the booking API and page URLs are read-only", async t => {
  const { request, close } = await startWorker();
  t.after(close);
  for (const path of ["/book", "/admin", "/"]) {
    const response = await request(path, {method: "POST", body: {name: "Test"}});
    assert.equal(response.status, 405);
    assert.equal(response.headers.get("Allow"), "GET, HEAD");
  }
  const catalog = await request("/api/bootstrap?public=1");
  assert.equal(catalog.status, 200);
  assert.equal((await catalog.json()).isAdmin, false);
});
