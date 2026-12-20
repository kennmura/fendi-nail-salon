import assert from "node:assert/strict";
import test from "node:test";
import { demoDays, isAvailable } from "../src/booking/demo-slots.ts";

const week = (start, end) => Array.from({ length: 7 }, () => ({ start, end }));
const hours = week(600, 1140);
hours[0] = { start: 660, end: 960 };
const early = { id: "early", weekly: week(540, 840) };
const late = { id: "late", weekly: week(810, 1200) };
const service = { minutes: 30, staffIds: [early.id, late.id] };
const sample = { timeZone: "America/New_York", hours, service, artists: [early, late] };
const sunday = new Date("2026-12-20T13:00:00Z"); // 8 AM Eastern

test("only future local half hours are offered for today", () => {
  for (const [clock, first] of [["15:59:59", 660], ["16:00:00", 690], ["16:21:10", 690]]) {
    const [today, monday] = demoDays(sample, new Date("2026-12-20T" + clock + "Z"));
    assert.equal(today.times[0], first);
    assert.equal(monday.times[0], 600);
  }
  assert.deepEqual(demoDays(sample, new Date("2026-12-20T20:44:00Z"))[0].times, []);
});

test("a service may finish at closing, never a minute later", () => {
  for (const [minutes, lastSunday, lastMonday] of [
    [30, 930, 1110], [45, 900, 1080], [60, 900, 1080], [75, 870, 1050], [90, 870, 1050],
  ]) {
    const days = demoDays({ ...sample, service: { ...service, minutes } }, sunday);
    assert.equal(days[0].times.at(-1), lastSunday);
    assert.equal(days[1].times.at(-1), lastMonday);
    assert.ok(days.every(d => d.times.every(t => t % 30 === 0)));
  }
});

test("a single eligible artist must cover the full service, even for any available", () => {
  const days = demoDays({ ...sample, service: { ...service, minutes: 90 } }, sunday);
  assert.deepEqual(days[0].times, [660, 690, 720, 750, 810, 840, 870]);
  const [first] = demoDays(sample, sunday);
  assert.equal(first.times.length, 10);
  assert.equal(new Set(first.times).size, first.times.length);
});

test("closed days, shifts too short for a service and ineligible artists yield no slots", () => {
  const closed = [null, ...hours.slice(1)];
  const short = { ...early, weekly: week(605, 634) };
  const restricted = { ...service, staffIds: [early.id] };
  assert.deepEqual(demoDays({ ...sample, hours: closed }, sunday)[0].times, []);
  assert.deepEqual(demoDays({ ...sample, artists: [{ ...early, weekly: closed }] }, sunday)[0].times, []);
  for (const override of [
    { artists: [short] }, { artists: [] }, { artistId: "unknown" },
    { service: restricted, artistId: late.id }, { service: { ...service, staffIds: [] } },
    { service: { ...service, minutes: 0 } },
  ]) assert.ok(demoDays({ ...sample, ...override }, sunday).every(day => day.times.length === 0));
});

test("off-grid shifts are rounded up for starts and never extended for a finish", () => {
  const days = demoDays({ ...sample, artists: [{ ...early, weekly: week(611, 689) }] }, sunday);
  assert.deepEqual(days[1].times, [630]);
});

test("selection is rechecked when the artist, service duration, date or clock changes", () => {
  const date = "2026-12-20";
  const chosen = days => isAvailable(days, date, 930);
  const days = demoDays(sample, sunday);
  assert.ok(chosen(days));
  assert.ok(!chosen(demoDays({ ...sample, artistId: early.id }, sunday)));
  assert.ok(!chosen(demoDays({ ...sample, service: { ...service, minutes: 45 } }, sunday)));
  assert.ok(!chosen(demoDays(sample, new Date("2026-12-20T20:31:00Z"))));
  assert.ok(!isAvailable(days, date, null));
  assert.ok(!isAvailable(days, "2027-01-03", 930));
});

test("14 calendar days begin in Watertown and stay consecutive over DST and year changes", () => {
  for (const [iso, start, end] of [
    ["2026-12-21T03:00:00Z", "2026-12-20", "2027-01-02"],
    ["2026-03-08T04:30:00Z", "2026-03-07", "2026-03-20"],
    ["2026-11-01T03:30:00Z", "2026-10-31", "2026-11-13"],
  ]) {
    const days = demoDays(sample, new Date(iso));
    assert.equal(days.length, 14);
    assert.equal(new Set(days.map(day => day.date)).size, 14);
    assert.equal(days[0].date, start);
    assert.equal(days.at(-1).date, end);
  }
  const [summer] = demoDays(sample, new Date("2026-07-06T14:05:00Z"));
  assert.equal(summer.times[0], 630);
});

test("a specific day off or adjusted shift replaces an artist’s weekly hours", () => {
  const overrides = {
    "2026-12-20": null,
    "2026-12-21": { start: 900, end: 960 },
  };
  const [today, tomorrow, following] = demoDays({
    ...sample, artists: [{ ...early, overrides }, late], artistId: early.id,
  }, sunday);
  assert.deepEqual(today.times, []);
  assert.deepEqual(tomorrow.times, [900, 930]);
  assert.equal(following.times[0], 600);
});
