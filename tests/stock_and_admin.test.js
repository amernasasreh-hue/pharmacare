import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

import { todayIso } from "../src/validation.js";
import { setupTestApp, getQty } from "./helpers.js";

describe("FR-4 Stock Movements & FR-5 Users/Reports", () => {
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

  it("TC-34: record supply IN", async () => {
    const res = await admin.post("/api/stock-movements", {
      medication_id: 2,
      movement_type: "IN",
      quantity: 50,
    });
    assert.equal(res.status, 201);
    assert.equal(getQty(2), 55);
  });

  it("TC-35: record negative ADJUST", async () => {
    const res = await admin.post("/api/stock-movements", {
      medication_id: 1,
      movement_type: "ADJUST",
      quantity: -4,
    });
    assert.equal(res.status, 201);
    assert.equal(getQty(1), 96);
  });

  it("TC-36: adjust rejected if balance becomes negative", async () => {
    const res = await admin.post("/api/stock-movements", {
      medication_id: 2,
      movement_type: "ADJUST",
      quantity: -6,
    });
    assert.equal(res.status, 400);
    assert.equal(getQty(2), 5);
  });

  it("TC-37: manual OUT movement not allowed", async () => {
    const res = await admin.post("/api/stock-movements", {
      medication_id: 1,
      movement_type: "OUT",
      quantity: 1,
    });
    assert.equal(res.status, 400);
  });

  it("TC-38: IN with zero quantity rejected", async () => {
    const res = await admin.post("/api/stock-movements", {
      medication_id: 1,
      movement_type: "IN",
      quantity: 0,
    });
    assert.equal(res.status, 400);
  });

  it("TC-39: movement log includes OUT from dispensing", async () => {
    await admin.post("/api/stock-movements", { medication_id: 1, movement_type: "IN", quantity: 20 });
    await pharmacist.post("/api/dispense", { medication_id: 1, quantity: 5 });
    const list = (await admin.get("/api/stock-movements?medication_id=1")).data;
    const types = list.map((m) => m.movement_type).sort();
    assert.deepEqual(types, ["IN", "OUT"]);
  });

  it("TC-40: pharmacist sees balance after supply", async () => {
    await admin.post("/api/stock-movements", { medication_id: 4, movement_type: "IN", quantity: 30 });
    const med = (await pharmacist.get("/api/medications/search?q=OMP")).data[0];
    assert.equal(med.quantity, 30);
    assert.equal(med.status, "Available");
  });

  it("TC-41: admin creates user", async () => {
    const res = await admin.post("/api/users", {
      full_name: "Sara Ali",
      username: "sara",
      password: "sara1234",
      role: "Pharmacist",
    });
    assert.equal(res.status, 201);
    assert.equal(res.data.is_active, 1);
  });

  it("TC-42: create user duplicate username", async () => {
    const res = await admin.post("/api/users", {
      full_name: "x",
      username: "pharm",
      password: "123456",
      role: "Pharmacist",
    });
    assert.equal(res.status, 400);
  });

  it("TC-43: create user invalid role", async () => {
    const res = await admin.post("/api/users", {
      full_name: "x",
      username: "x1",
      password: "123456",
      role: "Manager",
    });
    assert.equal(res.status, 400);
  });

  it("TC-44: update user role", async () => {
    const res = await admin.put("/api/users/2", { role: "Admin" });
    assert.equal(res.status, 200);
    assert.equal(res.data.role, "Admin");
  });

  it("TC-45: deactivate then activate", async () => {
    await admin.patch("/api/users/2/status", { is_active: false });
    let login = await ctx.newClient().post("/api/login", { username: "pharm", password: "pharm123" });
    assert.equal(login.status, 403);

    await admin.patch("/api/users/2/status", { is_active: true });
    login = await ctx.newClient().post("/api/login", { username: "pharm", password: "pharm123" });
    assert.equal(login.status, 200);
  });

  it("TC-46: admin cannot deactivate himself", async () => {
    const res = await admin.patch("/api/users/1/status", { is_active: false });
    assert.equal(res.status, 400);
  });

  it("TC-47: dispensing log filters", async () => {
    await pharmacist.post("/api/dispense", { medication_id: 1, quantity: 2 });
    await pharmacist.post("/api/dispense", { medication_id: 2, quantity: 1 });
    await admin.post("/api/dispense", { medication_id: 1, quantity: 1 });

    assert.equal((await admin.get("/api/dispensing-orders")).data.length, 3);
    assert.equal((await admin.get("/api/dispensing-orders?medication_id=1")).data.length, 2);
    assert.equal((await admin.get("/api/dispensing-orders?user_id=2")).data.length, 2);

    const today = todayIso();
    assert.equal((await admin.get(`/api/dispensing-orders?from=${today}&to=${today}`)).data.length, 3);
    assert.deepEqual((await admin.get("/api/dispensing-orders?from=2000-01-01&to=2000-01-02")).data, []);
  });

  it("TC-48: pharmacist sees only own orders", async () => {
    await admin.post("/api/dispense", { medication_id: 1, quantity: 1 });
    await pharmacist.post("/api/dispense", { medication_id: 1, quantity: 1 });
    const orders = (await pharmacist.get("/api/dispensing-orders?user_id=1")).data;
    assert.equal(orders.length, 1);
    assert.equal(orders[0].user_id, 2);
  });

  it("TC-49: bad date filter", async () => {
    const res = await admin.get("/api/dispensing-orders?from=13-2026");
    assert.equal(res.status, 400);
  });
});
