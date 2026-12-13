import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

import { getConnection } from "../src/db.js";
import { setupTestApp } from "./helpers.js";

describe("NFR-3 Security & RBAC", () => {
  let ctx;

  beforeEach(async () => {
    ctx = await setupTestApp();
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  it("TC-01: login success", async () => {
    const res = await ctx.newClient().post("/api/login", { username: "admin", password: "admin123" });
    assert.equal(res.status, 200);
    assert.equal(res.data.user.role, "Admin");
    assert.equal("password_hash" in res.data.user, false);
  });

  it("TC-02: login wrong password", async () => {
    const res = await ctx.newClient().post("/api/login", { username: "admin", password: "wrong" });
    assert.equal(res.status, 400);
  });

  it("TC-03: deactivated user cannot login", async () => {
    const res = await ctx.newClient().post("/api/login", { username: "disabled", password: "disabled1" });
    assert.equal(res.status, 403);
  });

  it("TC-04: password stored hashed", () => {
    const conn = getConnection();
    let row;
    try {
      row = conn.prepare("SELECT password_hash FROM Users WHERE username = 'admin'").get();
    } finally {
      conn.close();
    }
    assert.notEqual(row.password_hash, "admin123");
    assert.ok(row.password_hash.length > 30);
  });

  it("TC-05: no session is rejected", async () => {
    const res = await ctx.newClient().get("/api/medications");
    assert.equal(res.status, 401);
  });

  it("TC-06: pharmacist blocked from admin endpoints", async () => {
    const pharmacist = await ctx.loginAs("pharm", "pharm123");
    assert.equal((await pharmacist.get("/api/users")).status, 403);
    assert.equal((await pharmacist.delete("/api/medications/1")).status, 403);
    assert.equal((await pharmacist.post("/api/medications", {})).status, 403);
    assert.equal((await pharmacist.post("/api/stock-movements", {})).status, 403);
  });

  it("TC-07: user deactivated during session is kicked out", async () => {
    const admin = await ctx.loginAs("admin", "admin123");
    const client = ctx.newClient();
    await client.post("/api/login", { username: "pharm", password: "pharm123" });
    assert.equal((await client.get("/api/medications")).status, 200);

    await admin.patch("/api/users/2/status", { is_active: false });
    assert.equal((await client.get("/api/medications")).status, 401);
  });
});
