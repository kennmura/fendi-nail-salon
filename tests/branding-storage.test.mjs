import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import test from "node:test";
import { isDeepStrictEqual } from "node:util";
import { marked, nextMonday, owner, sessionCookie, startWorker } from "./worker-fixture.mjs";

const logoPath = "/api/branding/logo";
const fixture = name => readFile(new URL("./fixtures/" + name, import.meta.url));
const catalog = async studio => (await studio.request("/api/bootstrap?public=1")).json();

async function setupAdmin(studio) {
  const response = await studio.request("/api/admin/setup", {
    method: "POST", headers: owner, body: { password: randomUUID() + randomUUID() },
  });
  assert.equal(response.status, 201);
  return { ...owner, ...marked, cookie: sessionCookie(response), origin: studio.origin };
}

function upload(studio, headers, image, type) {
  return studio.request(logoPath, { method: "PUT", headers: { ...headers, "Content-Type": type }, rawBody: image });
}

async function verifyLogo(studio, mime, expected) {
  const { settings } = await catalog(studio);
  const [pathname, query] = settings.logoUrl.split("?");
  assert.equal(pathname, logoPath);
  assert.ok(new URLSearchParams(query).get("v"), "Public catalog should expose a versioned logo URL");
  const response = await studio.request(settings.logoUrl);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Content-Type"), mime);
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.match(response.headers.get("Cache-Control"), /no-store/);
  assert.ok(Buffer.from(await response.arrayBuffer()).equals(expected));
  const etag = response.headers.get("ETag");
  assert.ok(etag);
  const metadata = await studio.request(settings.logoUrl, { method: "HEAD" });
  assert.equal(metadata.status, 200);
  assert.equal(metadata.headers.get("ETag"), etag);
  assert.equal((await metadata.arrayBuffer()).byteLength, 0);
  assert.equal((await studio.request(settings.logoUrl, { headers: { "If-None-Match": etag } })).status, 304);
  return { url: settings.logoUrl, etag };
}

test("only an unlocked same-origin admin can change a studio logo; public reads see validated image bytes", async t => {
  const studio = await startWorker();
  t.after(studio.close);
  const admin = await setupAdmin(studio);
  const png = await fixture("logo.png");
  const jpeg = await fixture("logo.jpg");
  const { ["X-Forma-Admin"]: marker, ...noMarker } = admin;
  assert.equal(marker, "1");
  const { origin, ...noOrigin } = admin;
  assert.equal((await studio.request(logoPath)).status, 404);
  assert.ok(!(await catalog(studio)).settings.logoUrl);
  for (const headers of [
    {}, { ...owner, ...marked, origin }, { cookie: admin.cookie, ...marked, origin },
    noMarker, noOrigin, { ...admin, origin: "https://foreign.example.test" }, { ...admin, "sec-fetch-site": "cross-site" },
  ]) {
    assert.equal((await upload(studio, headers, png, "image/png")).status, 403);
  }
  assert.equal((await upload(studio, admin, png, "image/png")).status, 204);
  const first = await verifyLogo(studio, "image/png", png);

  for (const [image, type, status] of [
    [Buffer.from("Unsupported image fixture"), "text/plain", 415],
    [jpeg, "image/png", 400],
    [png.subarray(0, 18), "image/png", 400],
    [await fixture("over-width.png"), "image/png", 400],
    [await fixture("over-pixels.png"), "image/png", 400],
    [Buffer.alloc(512 * 1024 + 1), "image/png", 413],
  ]) {
    const rejected = await upload(studio, admin, image, type);
    assert.equal(rejected.status, status);
    assert.deepEqual(Object.keys(await rejected.json()), ["error"]);
  }
  assert.deepEqual(await verifyLogo(studio, "image/png", png), first);
  assert.equal((await upload(studio, admin, jpeg, "image/jpeg")).status, 204);
  const second = await verifyLogo(studio, "image/jpeg", jpeg);
  assert.notEqual(first.url, second.url);
  assert.notEqual(first.etag, second.etag);
  for (const headers of [{}, noMarker, { ...admin, origin: "https://foreign.example.test" }]) {
    assert.equal((await studio.request(logoPath, { method: "DELETE", headers })).status, 403);
  }
  assert.deepEqual(await verifyLogo(studio, "image/jpeg", jpeg), second);
  assert.equal((await studio.request(logoPath, { method: "DELETE", headers: admin })).status, 204);
  assert.ok(!(await catalog(studio)).settings.logoUrl);
  assert.equal((await studio.request(second.url)).status, 404);
});

test("a studio without logo storage can still show services and accept bookings", async t => {
  const studio = await startWorker({ logoStorage: false });
  t.after(studio.close);
  const admin = await setupAdmin(studio);
  assert.equal((await upload(studio, admin, await fixture("logo.png"), "image/png")).status, 503);
  const boot = await catalog(studio);
  assert.ok(!boot.settings.logoUrl);
  assert.equal((await studio.request(logoPath, { method: "HEAD" })).status, 404);
  const date = nextMonday(boot.today);
  const serviceId = boot.services[0].id;
  const { slots } = await (await studio.request("/api/slots?" + new URLSearchParams({ date, serviceId }))).json();
  assert.ok(slots.length);
  const booked = await makePublicBooking(studio, { ...slots[0], date, serviceId }, { clientName: "Fallback fixture", phone: "(202) 555-0112" });
  assert.ok((await privateBookings(studio, admin, date)).some(row => row.id === booked.id));
});

async function withStudio(options, run) {
  const studio = await startWorker(options);
  try { return await run(studio); }
  finally { await studio.close(); }
}

async function privateBookings(studio, admin, date) {
  const response = await studio.request("/api/bookings?" + new URLSearchParams({ from: date, to: date }), { headers: admin });
  assert.equal(response.status, 200);
  return (await response.json()).bookings;
}

async function makePublicBooking(studio, slot, contact) {
  const response = await studio.request("/api/bookings", { method: "POST", body: { ...slot, ...contact } });
  assert.equal(response.status, 201);
  return (await response.json()).booking;
}

test("separate client installations retain their own logos, bookings and sessions after restarting the Worker", async () => {
  const testRoot = fileURLToPath(new URL('../.sites-runtime/',import.meta.url));
  await mkdir(testRoot,{recursive:true});
  const state = await mkdtemp(path.join(testRoot, "client-storage-"));
  const clientA = { storageDirectory: path.join(state, "studio-a") };
  const clientB = { storageDirectory: path.join(state, "studio-b") };
  const png = await fixture("logo.png"), jpeg = await fixture("logo.jpg");
  try {
    const a = await withStudio(clientA, async studio => {
      const admin = await setupAdmin(studio);
      const boot = await catalog(studio);
      const date = nextMonday(boot.today);
      const serviceId = boot.services[0].id;
      const query = new URLSearchParams({ date, serviceId });
      const { slots } = await (await studio.request("/api/slots?" + query)).json();
      assert.ok(slots.length);
      const slot = { ...slots[0], date, serviceId };
      const booking = await makePublicBooking(studio, slot, { clientName: "Studio A fixture", phone: "(202) 555-0110" });
      const rename = await studio.request("/api/settings", { method: "PATCH", headers: admin, body: { name: "Fixture Studio A" } });
      assert.equal(rename.status, 200);
      assert.equal((await upload(studio, admin, png, "image/png")).status, 204);
      const logo = await verifyLogo(studio, "image/png", png);
      const found = (await privateBookings(studio, admin, date)).find(item => item.id === booking.id);
      assert.ok(isDeepStrictEqual(found, booking),
        "Branding changes should preserve the existing reservation and its contact information");
      return { admin, slot, id: booking.id, logo };
    });

    const b = await withStudio(clientB, async studio => {
      assert.ok(!(await catalog(studio)).settings.logoUrl);
      assert.equal((await studio.request(a.logo.url)).status, 404);
      const list = "/api/bookings?" + new URLSearchParams({ from: a.slot.date, to: a.slot.date });
      assert.equal((await studio.request(list, { headers: a.admin })).status, 403);
      const admin = await setupAdmin(studio);
      assert.ok(!(await privateBookings(studio, admin, a.slot.date)).some(booking => booking.id === a.id));
      const booking = await makePublicBooking(studio, a.slot, { clientName: "Studio B fixture", phone: "(202) 555-0111" });
      assert.equal((await upload(studio, admin, jpeg, "image/jpeg")).status, 204);
      return { admin, id: booking.id, logo: await verifyLogo(studio, "image/jpeg", jpeg) };
    });

    await withStudio({ ...clientA, migrate: false }, async studio => {
      assert.equal((await catalog(studio)).settings.name, "Fixture Studio A");
      assert.deepEqual(await verifyLogo(studio, "image/png", png), a.logo);
      const rows = await privateBookings(studio, a.admin, a.slot.date);
      assert.ok(rows.some(row => row.id === a.id && row.clientName === "Studio A fixture" && row.status === "confirmed"));
      assert.ok(!rows.some(row => row.id === b.id));
      const { slots } = await (await studio.request("/api/slots?" + new URLSearchParams({ date: a.slot.date, serviceId: a.slot.serviceId }))).json();
      assert.ok(!slots.some(slot => slot.staffId === a.slot.staffId && slot.start === a.slot.start));
      assert.equal((await studio.request(logoPath, { method: "DELETE", headers: a.admin })).status, 204);
      assert.ok((await privateBookings(studio, a.admin, a.slot.date)).some(row => row.id === a.id));
    });

    await withStudio({ ...clientB, migrate: false }, async studio => {
      assert.notEqual((await catalog(studio)).settings.name, "Fixture Studio A");
      assert.deepEqual(await verifyLogo(studio, "image/jpeg", jpeg), b.logo);
      const rows = await privateBookings(studio, b.admin, a.slot.date);
      assert.ok(rows.some(row => row.id === b.id && row.clientName === "Studio B fixture"));
      assert.ok(!rows.some(row => row.id === a.id));
    });
  } finally {
    assert.ok(path.resolve(state).startsWith(path.resolve(testRoot)+path.sep));
    await rm(state, { recursive: true, force: true });
  }
});
