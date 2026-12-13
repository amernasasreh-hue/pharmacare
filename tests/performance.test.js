import { describe, it, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";

import { getConnection } from "../src/db.js";
import { setupTestApp, FUTURE } from "./helpers.js";

function fill5000() {
  const conn = getConnection();
  try {
    conn.exec("BEGIN");
    const stmt = conn.prepare(
      `INSERT INTO Medications (code, name, strength, batch_number, expiry_date, quantity, reorder_level)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    for (let i = 0; i < 4996; i++) {
      stmt.run(`GEN-${i}`, `Generic ${i}`, "10 mg", `G${i}`, FUTURE, 50, 5);
    }
    conn.exec("COMMIT");
  } catch (err) {
    conn.exec("ROLLBACK");
    throw err;
  } finally {
    conn.close();
  }
}

describe("NFR-2 Performance", () => {
  let ctx;
  let pharmacist;

  beforeEach(async () => {
    ctx = await setupTestApp();
    pharmacist = await ctx.loginAs("pharm", "pharm123");
  });

  afterEach(async () => {
    await ctx.cleanup();
  });

  it("TC-50: search and dispense under 2 seconds", async () => {
    fill5000();

    let start = performance.now();
    let res = await pharmacist.get("/api/medications/search?q=Generic 49");
    const searchSeconds = (performance.now() - start) / 1000;
    assert.equal(res.status, 200);
    assert.ok(res.data.length > 0);

    start = performance.now();
    res = await pharmacist.post("/api/dispense", { medication_id: 4000, quantity: 1 });
    const dispenseSeconds = (performance.now() - start) / 1000;
    assert.equal(res.status, 201);

    console.log(`search: ${searchSeconds.toFixed(3)}s, dispense: ${dispenseSeconds.toFixed(3)}s`);
    assert.ok(searchSeconds < 2, `search took ${searchSeconds}s`);
    assert.ok(dispenseSeconds < 2, `dispense took ${dispenseSeconds}s`);
  });
});
