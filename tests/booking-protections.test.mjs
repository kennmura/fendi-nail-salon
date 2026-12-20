// Build the current Worker, then run node --test tests/*.test.mjs.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { marked, nextMonday, owner, sessionCookie, startWorker } from "./worker-fixture.mjs";

// These routes exist only in the disposable Miniflare wrapper, never in application code.
const fixtureRoutes = `
  if (pathname === "/__test/legacy-booking") {
    const { date, start, staffId, serviceId, duration, phone } = await request.json();
    const details = { clientName: "Legacy fixture", email: "", phone, notes: "", price: 0 };
    await env.DB.prepare(
      "INSERT INTO appointments(id,staff_id,service_id,day,start,end,status,details) VALUES(?,?,?,?,?,?,'confirmed',?)"
    ).bind(crypto.randomUUID(), staffId, serviceId, date, start, start + duration, JSON.stringify(details)).run();
    return new Response(null, {status:204});
  }
  if (pathname === "/__test/end-request-window") {
    await env.DB.prepare("UPDATE public_booking_attempts SET expires_at = ?").bind(Date.now() - 1).run();
    return new Response(null, {status:204});
  }
  if (pathname === "/__test/streamed-booking") {
    const chunks = [new Uint8Array(48_000), new Uint8Array(48_000), new Uint8Array(5_000)];
    const body = new ReadableStream({pull(controller) {
      if (chunks.length) controller.enqueue(chunks.shift());
      else controller.close();
    }});
    const endpoint = new URL("/api/bookings", request.url);
    const streamed = new Request(endpoint, {method:"POST", headers:{"Content-Type":"application/json",origin:endpoint.origin}, body});
    return app.fetch(streamed, env, ctx);
  }
  const fixtureSource = request.headers.get("X-Fixture-Source");
  if (fixtureSource === "a" || fixtureSource === "b") {
    const headers = new Headers(request.headers);
    headers.delete("X-Fixture-Source");
    headers.set("CF-Connecting-IP", fixtureSource === "a" ? "203.0.113.7" : "203.0.113.8");
    request = new Request(request, {headers, cf:{colo:"BOS"}});
  }
`;

async function studio(t) {
  const { request, close } = await startWorker({ fixtureRoutes });
  t.after(close);
  const bootstrap = await (await request("/api/bootstrap?public=1")).json();
  const date = nextMonday(bootstrap.today);
  const service = bootstrap.services[0];
  const slotsPath = "/api/slots?" + new URLSearchParams({ date, serviceId: service.id });
  async function nextSlot() {
    const slots = await (await request(slotsPath)).json();
    assert.ok(slots.slots.length > 0, "The disposable studio must have a free appointment");
    return { ...slots.slots[0], date, serviceId: service.id, clientName: "Test appointment" };
  }
  const create = (body, headers = {}) => request("/api/bookings", { method: "POST", headers, body });
  const setup = await request("/api/admin/setup", { method: "POST", headers: owner, body: { password: randomUUID() + randomUUID() } });
  assert.equal(setup.status, 201);
  const admin = { ...owner, ...marked, cookie: sessionCookie(setup) };
  return { admin, create, nextSlot, request, service, slotsPath };
}

test("the public active-reservation limit counts old and new contact formats and releases cancelled bookings", async t => {
  const { admin, create, nextSlot, request, service, slotsPath } = await studio(t);
  const phones = ["(202) 555-0101", "+1 202-555-0101", "001 202.555.0101", "2025550101"];
  const legacy = { ...await nextSlot(), duration: service.duration, phone: phones[0] };
  assert.equal((await request("/__test/legacy-booking", { method: "POST", body: legacy })).status, 204);

  const second = await create({ ...await nextSlot(), phone: phones[1] });
  assert.equal(second.status, 201);
  const { booking: cancellable } = await second.json();
  const third = { ...await nextSlot(), phone: phones[2] };
  const retry = { "Idempotency-Key": randomUUID() };
  const firstReceipt = await create(third, retry);
  assert.equal(firstReceipt.status, 201);
  const thirdId = (await firstReceipt.json()).booking.id;
  const replay = await create(third, retry);
  assert.equal(replay.status, 200);
  assert.equal((await replay.json()).booking.id, thirdId);
  const blocked = await create({ ...await nextSlot(), phone: phones[3] });
  assert.equal(blocked.status, 429);
  const receipt = await blocked.json();
  assert.deepEqual(Object.keys(receipt), ["error"]);
  assert.ok(typeof receipt.error === "string" && !/\d/.test(receipt.error), "Public message must not disclose numbers or counts");

  const cancellation = await request("/api/bookings/" + cancellable.id, { method: "PATCH", headers: admin, body: { status: "cancelled" } });
  assert.equal(cancellation.status, 200);
  assert.equal((await create({ ...await nextSlot(), phone: phones[3] })).status, 201);
  assert.equal((await create({ ...await nextSlot(), phone: phones[0] }, admin)).status, 201);
  assert.equal((await create({ ...await nextSlot(), phone: "(202) 555-0190" })).status, 201);

  for (const invalid of [0, 21, 1.5, "3"]) {
    const rejected = await request("/api/settings", { method: "PATCH", headers: admin, body: { publicBookingLimit: invalid } });
    assert.equal(rejected.status, 400);
  }
  const increase = await request("/api/settings", { method: "PATCH", headers: admin, body: { publicBookingLimit: 5 } });
  assert.equal(increase.status, 200);
  assert.equal((await create({ ...await nextSlot(), phone: phones[1] })).status, 201);
  assert.equal((await create({ ...await nextSlot(), phone: phones[1] })).status, 429);
  const visible = await (await request("/api/bootstrap?public=1")).json();
  assert.ok(!Object.hasOwn(visible.settings, "publicBookingLimit"));
  assert.ok(visible.staff.every(person => !person.weekly.length && !Object.keys(person.overrides).length));
  const privateData = await (await request("/api/bootstrap", { headers:admin })).json();
  assert.equal(privateData.settings.publicBookingLimit, 5);
  assert.ok(privateData.staff.some(person => person.weekly.length === 7));

  const limitOne = await request("/api/settings", { method: "PATCH", headers: admin, body: { publicBookingLimit: 1 } });
  assert.equal(limitOne.status, 200);
  const candidate = { ...await nextSlot(), phone: "(202) 555-0104" };
  const { slots } = await (await request(slotsPath)).json();
  const other = slots.find(slot => slot.staffId !== candidate.staffId || slot.start >= candidate.start + service.duration);
  assert.ok(other, "The two reservations must be for independently available slots");
  const parallel = await Promise.all([create(candidate), create({ ...candidate, ...other })]);
  assert.deepEqual(parallel.map(res => res.status).sort(), [201, 429]);
});

test("a bounded public submission window separates clients, leaves reads available, and allows manual appointments", async t => {
  const { admin, create, nextSlot, request, slotsPath } = await studio(t);
  const body = { ...await nextSlot(), phone: "(202) 555-0102" };
  const retry = { "Idempotency-Key": randomUUID(), "X-Fixture-Source":"a" };
  assert.equal((await create(body, retry)).status, 201);
  for (let number = 2; number <= 10; number++) {
    assert.equal((await create(body, retry)).status, 200, "A retry within the request window should return the same receipt");
  }
  const blocked = await create(body, retry);
  assert.equal(blocked.status, 429);
  const wait = Number(blocked.headers.get("Retry-After"));
  assert.ok(wait > 0 && wait <= 600, "A rate-limited client needs a finite cooldown");
  const error = await blocked.json();
  assert.deepEqual(Object.keys(error), ["error"]);
  assert.ok(!error.error.includes(body.phone) && !error.error.includes(body.clientName));
  assert.equal((await create(body, { ...retry, "X-Fixture-Source":"b" })).status, 200);
  assert.equal((await request(slotsPath, { headers: { "X-Fixture-Source":"a" } })).status, 200);
  assert.equal((await create({ ...await nextSlot(), phone: body.phone }, { ...admin, "X-Fixture-Source":"a" })).status, 201);
  assert.equal((await request("/__test/end-request-window")).status, 204);
  assert.equal((await create(body, retry)).status, 200);
});

test("large submissions are rejected by byte count and a normal booking can still be written", async t => {
  const { create, nextSlot, request } = await studio(t);
  const normal = { ...await nextSlot(), phone: "(202) 555-0103" };
  // The shorter string is just over the UTF-8 byte limit.
  assert.equal((await create({ ...normal, notes: "界".repeat(34_000) })).status, 413);
  assert.equal((await request("/__test/streamed-booking", { method: "POST", body: {} })).status, 413);
  assert.equal((await create({ ...normal, notes: "Test appointment." })).status, 201);
});
