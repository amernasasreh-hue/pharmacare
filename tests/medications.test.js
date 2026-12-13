import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

import { setupTestApp, FUTURE, PAST } from "./helpers.js";

function newMed(overrides = {}) {
  return {
    code: "CET-10",
    name: "Cetirizine",
    strength: "10 mg",
    batch_number: "B9",
    expiry_date: FUTURE,
    quantity: 40,
    reorder_level: 5,
    ...overrides,
  };
}

describe("FR-1 Medications CRUD & FR-2 Search/Status", () => {
  let ctx;
  let admin;
  let pharmacist;

  beforeEach(async () => {
    ctx = await setupTestApp();
    admin = await ctx.loginAs("admin", "admin123");
    pharmacist = await ctx.loginAs("pharm", "pharm123");
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  it("TC-08: admin creates medication", async () => {
    const res = await admin.post("/api/medications", newMed());
    assert.equal(res.status, 201);
    assert.equal(res.data.name, "Cetirizine");
    assert.equal(res.data.status, "Available");
  });

  it("TC-09: create rejected when fields missing", async () => {
    const res = await admin.post("/api/medications", { name: "No code" });
    assert.equal(res.status, 400);
  });

  it("TC-10: create rejected with old expiry date", async () => {
    const res = await admin.post("/api/medications", newMed({ expiry_date: PAST }));
    assert.equal(res.status, 400);
  });

  it("TC-11: create rejected with bad date format", async () => {
    const res = await admin.post("/api/medications", newMed({ expiry_date: "12/05/2027" }));
    assert.equal(res.status, 400);
  });

  it("TC-12: create rejected with duplicate code", async () => {
    const res = await admin.post("/api/medications", newMed({ code: "PAN-500" }));
    assert.equal(res.status, 400);
  });

  it("TC-13: create rejected negative quantity", async () => {
    const res = await admin.post("/api/medications", newMed({ quantity: -3 }));
    assert.equal(res.status, 400);
  });

  it("TC-14: admin updates medication", async () => {
    const res = await admin.put("/api/medications/1", { strength: "1 g", reorder_level: 15 });
    assert.equal(res.status, 200);
    assert.equal(res.data.strength, "1 g");
    assert.equal(res.data.reorder_level, 15);
  });

  it("TC-15: update cannot change quantity directly", async () => {
    await admin.put("/api/medications/1", { quantity: 9999, name: "Panadol Extra" });
    const med = (await admin.get("/api/medications/1")).data;
    assert.equal(med.quantity, 100);
    assert.equal(med.name, "Panadol Extra");
  });

  it("TC-16: update missing medication returns 404", async () => {
    const res = await admin.put("/api/medications/999", { name: "x" });
    assert.equal(res.status, 404);
  });

  it("TC-17: delete unused medication", async () => {
    const res = await admin.delete("/api/medications/4");
    assert.equal(res.status, 200);
    assert.equal((await admin.get("/api/medications/4")).status, 404);
  });

  it("TC-18: delete rejected when medication is used", async () => {
    await pharmacist.post("/api/dispense", { medication_id: 1, quantity: 2 });
    const res = await admin.delete("/api/medications/1");
    assert.equal(res.status, 400);
    assert.equal((await admin.get("/api/medications/1")).status, 200);
  });

  it("TC-19: pharmacist sees updated list", async () => {
    await admin.post("/api/medications", newMed());
    const names = (await pharmacist.get("/api/medications")).data.map((m) => m.name);
    assert.ok(names.includes("Cetirizine"));
  });

  it("TC-20: search by name", async () => {
    const res = await pharmacist.get("/api/medications/search?q=pana");
    assert.equal(res.status, 200);
    assert.equal(res.data.length, 1);
    assert.equal(res.data[0].code, "PAN-500");
  });

  it("TC-21: search by code", async () => {
    const res = await pharmacist.get("/api/medications/search?q=AMX");
    assert.equal(res.data[0].name, "Amoxicillin");
  });

  it("TC-22: search no result", async () => {
    const res = await pharmacist.get("/api/medications/search?q=zzzz");
    assert.deepEqual(res.data, []);
  });

  it("TC-23: status values", async () => {
    const list = (await pharmacist.get("/api/medications")).data;
    const meds = Object.fromEntries(list.map((m) => [m.code, m.status]));
    assert.equal(meds["PAN-500"], "Available");
    assert.equal(meds["AMX-250"], "Low");
    assert.equal(meds["IBU-400"], "Expired");
    assert.equal(meds["OMP-20"], "Out of Stock");
  });

  it("TC-24: low when quantity equals reorder level", async () => {
    await admin.put("/api/medications/1", { reorder_level: 100 });
    const med = (await admin.get("/api/medications/1")).data;
    assert.equal(med.status, "Low");
  });
});
