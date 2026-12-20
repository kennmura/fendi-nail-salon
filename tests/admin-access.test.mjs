// Run after building the current Worker: node --test tests/admin-access.test.mjs
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { marked, nextMonday, owner, sessionCookie, startWorker } from "./worker-fixture.mjs";

const visitor = { "oai-authenticated-user-id": "fixture-visitor", "oai-authenticated-user-email": "visitor@example.test" };

test("deployed Worker enforces the booking and admin workflows with temporary D1", async (t) => {
  // The older fixture includes email-only appointments for backward-compatibility checks.
  const { request, close } = await startWorker({ bindings: { BOOKING_FENDI_PREVIEW: "false" } });
  t.after(close);
  const password = randomUUID() + randomUUID();
  const auth = (action, headers, body) => request("/api/admin/" + action, { method: "POST", headers, body });
  const access = async headers => (await (await request("/api/admin/access", { headers })).json()).state;
  const page = async (url, headers, expectedCopy) => {
    const response = await request(url, { headers });
    assert.equal(response.status, 200, "Page must render: " + url);
    assert.ok((await response.text()).includes(expectedCopy), "Missing page content: " + expectedCopy);
  };
  const bootstrap = await (await request("/api/bootstrap?public=1")).json();
  const date = nextMonday(bootstrap.today);
  const listPath = "/api/bookings?from=" + date + "&to=" + date;
  const slotsPath = "/api/slots?date=" + date + "&serviceId=" + encodeURIComponent(bootstrap.services[0].id);
  const settings = (headers, name = "Fixture Studio") => request("/api/settings", { method: "PATCH", headers, body: { name } });
  let session;

  await t.test("public customers can view services and staff times while the admin entry gates access", async () => {
    assert.equal(bootstrap.isAdmin, false);
    assert.ok(!bootstrap.identity && !bootstrap.bookings);
    const slots = await (await request(slotsPath)).json();
    assert.ok(slots.slots.length > 0);
    assert.deepEqual(Object.keys(slots.slots[0]).sort(), ["staffId", "start"]);
    await page("/book", {}, "Test bookings only");
    await page("/admin", {}, "Administrator sign-in");
    await page("/admin", visitor, "Administrator access required");
    await page("/admin", owner, "Set your admin password");
    assert.equal(await access({}), "signin");
    assert.equal(await access(visitor), "forbidden");
    assert.equal(await access(owner), "setup");
    for (const headers of [{}, visitor, owner]) {
      assert.equal((await request(listPath, { headers })).status, 403);
      assert.equal((await settings(headers)).status, 403);
      assert.equal((await request("/api/bookings", { method: "POST", headers: { ...headers, ...marked }, body: {} })).status, 403);
    }
    assert.equal((await auth("setup", {}, { password })).status, 401);
    assert.equal((await auth("setup", visitor, { password })).status, 403);
  });

  await t.test("the owner's setup unlocks the workspace and only that session accesses private records", async () => {
    const setup = await auth("setup", owner, { password });
    assert.equal(setup.status, 201);
    const data = await setup.json();
    assert.equal(data.state, "unlocked");
    assert.ok(data.expiresAt > Date.now());
    session = { ...owner, cookie: sessionCookie(setup) };
    assert.equal(await access(session), "unlocked");
    await page("/admin", session, "Workspace");
    const privateBootstrap = await (await request("/api/bootstrap", { headers: session })).json();
    assert.equal(privateBootstrap.isAdmin, true);
    const publicBootstrap = await (await request("/api/bootstrap?public=1", { headers: session })).json();
    assert.equal(publicBootstrap.isAdmin, false);
    const legacy = await (await request("/api/bookings?from=" + bootstrap.today + "&to=" + bootstrap.today, { headers: session })).json();
    assert.ok(legacy.bookings.some(booking => !booking.phone && booking.email), "Legacy records with email only should remain readable");
    assert.equal((await request(listPath, { headers: session })).status, 200);
    assert.equal((await settings({ ...session, origin: "https://second.example.test" })).status, 403);
    assert.equal((await settings(session)).status, 200);
    assert.equal((await auth("setup", owner, { password })).status, 409);
    for (const headers of [owner, { cookie: session.cookie }, { ...visitor, cookie: session.cookie }]) {
      assert.equal((await request(listPath, { headers })).status, 403);
    }
  });

  async function checkBookingContact(headers) {
    const { slots } = await (await request(slotsPath)).json();
    assert.ok(slots.length > 0);
    const body = { ...slots[0], date, serviceId: bootstrap.services[0].id, clientName: "Fixture Customer" };
    const create = contact => request("/api/bookings", { method: "POST", headers, body: { ...body, ...contact } });
    for (const invalid of [{}, { phone: "" }, { phone: "123" }, { email: "test@example.test" }, { phone: "+1 (617) 555-0100", email: "example@" }]) {
      assert.equal((await create(invalid)).status, 400);
    }
    const created = await create({ phone: "+1 (617) 555-0100" });
    assert.equal(created.status, 201);
    const { booking } = await created.json();
    assert.ok(booking.phone.includes("617"));
    assert.ok(!booking.email);
  }

  await t.test("customer and admin bookings require phone and accept an omitted email", async () => {
    await checkBookingContact({});
    await checkBookingContact({ ...session, ...marked });
  });

  await t.test("logout, password re-entry, and session expiry relock admin access", async () => {
    const logout = await auth("logout", session, {});
    assert.equal(logout.status, 200);
    assert.ok(/Max-Age=0/i.test(logout.headers.get("Set-Cookie") ?? ""));
    assert.equal(await access(session), "locked");
    assert.equal((await settings(session)).status, 403);
    await page("/admin", owner, "Unlock your workspace");
    assert.equal((await auth("login", owner, { password: randomUUID() })).status, 401);
    const login = await auth("login", owner, { password });
    assert.equal(login.status, 200);
    const second = { ...owner, cookie: sessionCookie(login) };
    assert.equal(await access(second), "unlocked");
    assert.equal((await request(listPath, { headers: second })).status, 200);
    assert.equal((await request("/__test/expire")).status, 204);
    assert.equal(await access(second), "locked");
    assert.equal((await request(listPath, { headers: second })).status, 403);
    await page("/admin", second, "Unlock your workspace");
  });
});
