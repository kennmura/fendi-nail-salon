import assert from "node:assert/strict";
import test from "node:test";
import { appointmentCsv } from "../lib/appointment-csv.ts";

test("appointment export preserves the booked values, optional contacts and text cells", () => {
  const example = {id:"fixture", date:"2026-12-02", start:555, end:600, status:"confirmed",
    staffName:"Staff A", serviceName:'Cut, "short"', price:35, currency:"CAD",
    clientName:"Guest", phone:"+1 202 555 0100", notes:"  =one\nsecond line"};
  const csv = appointmentCsv([example], "America/Toronto");
  assert.match(csv, /"09:15","10:00","America\/Toronto"/);
  assert.ok(csv.includes('"Cut, ""short""","35","CAD"'));
  assert.ok(csv.includes(`"Guest","'+1 202 555 0100","","'  =one\nsecond line"\r\n`));
  assert.equal(appointmentCsv([], "America/Toronto").split("\r\n").filter(Boolean).length, 1);
});
