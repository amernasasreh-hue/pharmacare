import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

import { dispense, movementWriter } from "../src/transactions/dispensingService.js";
import { getConnection } from "../src/db.js";
import { setupTestApp, getQty, countRows } from "./helpers.js";

describe("FR-3 Dispensing & NFR-4 Transactions", () => {
  let ctx;
  let pharmacist;

  beforeEach(async () => {
    ctx = await setupTestApp();
    pharmacist = await ctx.loginAs("pharm", "pharm123");
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  it("TC-25: dispense success", async () => {
    const res = await pharmacist.post("/api/dispense", { medication_id: 1, quantity: 10 });
    assert.equal(res.status, 201);
    assert.equal(res.data.new_balance, 90);
    assert.equal(getQty(1), 90);
  });

  it("TC-26: dispense creates order and OUT movement", async () => {
    const res = await pharmacist.post("/api/dispense", { medication_id: 1, quantity: 3 });
    const orderId = res.data.order_id;

    const conn = getConnection();
    let mv;
    try {
      mv = conn.prepare("SELECT * FROM Stock_Movements WHERE order_id = ?").get(orderId);
    } finally {
      conn.close();
    }
    assert.ok(mv);
    assert.equal(mv.movement_type, "OUT");
    assert.equal(mv.quantity, 3);
  });

  it("TC-27: dispense rejected expired", async () => {
    const res = await pharmacist.post("/api/dispense", { medication_id: 3, quantity: 1 });
    assert.equal(res.status, 400);
    assert.ok(res.data.error.includes("منتهي"));
    assert.equal(getQty(3), 50);
  });

  it("TC-28: dispense rejected insufficient quantity", async () => {
    const res = await pharmacist.post("/api/dispense", { medication_id: 2, quantity: 6 });
    assert.equal(res.status, 400);
    assert.ok(res.data.error.includes("غير كافية"));
    assert.equal(getQty(2), 5);
  });

  it("TC-29: dispense rejected out of stock", async () => {
    const res = await pharmacist.post("/api/dispense", { medication_id: 4, quantity: 1 });
    assert.equal(res.status, 400);
    assert.equal(countRows("Dispensing_Orders"), 0);
  });

  for (const qty of [0, -5, "abc", null]) {
    it(`TC-30: dispense rejected invalid quantity (${JSON.stringify(qty)})`, async () => {
      const res = await pharmacist.post("/api/dispense", { medication_id: 1, quantity: qty });
      assert.equal(res.status, 400);
    });
  }

  it("TC-31: dispense exact remaining balance", async () => {
    const res = await pharmacist.post("/api/dispense", { medication_id: 2, quantity: 5 });
    assert.equal(res.status, 201);
    assert.equal(getQty(2), 0);
    const status = (await pharmacist.get("/api/medications/2")).data.status;
    assert.equal(status, "Out of Stock");
  });

  it("TC-32: dispense unknown medication", async () => {
    const res = await pharmacist.post("/api/dispense", { medication_id: 77, quantity: 1 });
    assert.equal(res.status, 404);
  });

  it("TC-33: rollback when movement insert fails", () => {
    const original = movementWriter.insertOutMovement;
    movementWriter.insertOutMovement = () => {
      throw new Error("simulated failure while writing the movement");
    };
    try {
      assert.throws(() => dispense(1, 2, 10), /simulated failure/);
    } finally {
      movementWriter.insertOutMovement = original;
    }

    assert.equal(getQty(1), 100);
    assert.equal(countRows("Dispensing_Orders"), 0);
    assert.equal(countRows("Stock_Movements"), 0);
  });
});
