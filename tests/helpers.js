import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { Duplex } from "node:stream";
import assert from "node:assert/strict";

import { createApp } from "../src/app.js";
import { initDb, getConnection, setDbPath } from "../src/db.js";
import { hashPassword } from "../src/auth/authService.js";

function offsetDateIso(daysOffset) {
  const dt = new Date();
  dt.setDate(dt.getDate() + daysOffset);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const FUTURE = offsetDateIso(365);
export const PAST = offsetDateIso(-30);

class MockSocket extends Duplex {
  constructor() {
    super();
    this.remoteAddress = "127.0.0.1";
    this.encrypted = false;
    this.chunks = [];
  }
  _read() {}
  _write(chunk, _encoding, callback) {
    this.chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    callback();
  }
  setTimeout() {
    return this;
  }
  setNoDelay() {
    return this;
  }
  setKeepAlive() {
    return this;
  }
  destroy() {
    return this;
  }
}

export class TestClient {
  constructor(app) {
    this.app = app;
    this.cookie = null;
  }

  request(method, urlPath, body = undefined) {
    return new Promise((resolve, reject) => {
      const socket = new MockSocket();
      const req = new http.IncomingMessage(socket);
      req.method = method;
      req.url = urlPath;
      req.httpVersion = "1.1";
      req.httpVersionMajor = 1;
      req.httpVersionMinor = 1;
      req.headers = { host: "127.0.0.1" };
      if (this.cookie) {
        req.headers.cookie = this.cookie;
      }

      if (body !== undefined) {
        const payload = Buffer.from(JSON.stringify(body), "utf-8");
        req.headers["content-type"] = "application/json";
        req.headers["content-length"] = String(payload.length);
        req.push(payload);
      }
      req.push(null);

      const res = new http.ServerResponse(req);
      res.assignSocket(socket);

      res.on("finish", () => {
        const setCookie = res.getHeader("set-cookie");
        if (Array.isArray(setCookie) && setCookie.length > 0) {
          this.cookie = setCookie.map((c) => c.split(";")[0]).join("; ");
        } else if (typeof setCookie === "string") {
          this.cookie = setCookie.split(";")[0];
        }

        const raw = Buffer.concat(socket.chunks).toString("utf-8");
        const sepIdx = raw.indexOf("\r\n\r\n");
        const rawBody = sepIdx === -1 ? "" : raw.slice(sepIdx + 4);

        let data = null;
        if (rawBody) {
          try {
            data = JSON.parse(rawBody);
          } catch {
            data = rawBody;
          }
        }
        resolve({ status: res.statusCode, data });
      });

      res.on("error", reject);
      this.app(req, res);
    });
  }

  get(urlPath) {
    return this.request("GET", urlPath);
  }

  post(urlPath, body) {
    return this.request("POST", urlPath, body);
  }

  put(urlPath, body) {
    return this.request("PUT", urlPath, body);
  }

  patch(urlPath, body) {
    return this.request("PATCH", urlPath, body);
  }

  delete(urlPath) {
    return this.request("DELETE", urlPath);
  }
}

export async function setupTestApp() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "pharmacare-test-"));
  const dbFile = path.join(tmpDir, "test.db");
  setDbPath(dbFile);
  initDb();

  const conn = getConnection();
  try {
    const insertUser = conn.prepare(
      "INSERT INTO Users (full_name, username, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?)"
    );
    insertUser.run("Test Admin", "admin", hashPassword("admin123"), "Admin", 1);
    insertUser.run("Test Pharmacist", "pharm", hashPassword("pharm123"), "Pharmacist", 1);
    insertUser.run("Disabled User", "disabled", hashPassword("disabled1"), "Pharmacist", 0);

    const insertMed = conn.prepare(
      `INSERT INTO Medications (code, name, strength, batch_number, expiry_date, quantity, reorder_level)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    insertMed.run("PAN-500", "Panadol", "500 mg", "B1", FUTURE, 100, 10); // id 1 available
    insertMed.run("AMX-250", "Amoxicillin", "250 mg", "B2", FUTURE, 5, 10); // id 2 low
    insertMed.run("IBU-400", "Ibuprofen", "400 mg", "B3", PAST, 50, 10); // id 3 expired
    insertMed.run("OMP-20", "Omeprazole", "20 mg", "B4", FUTURE, 0, 5); // id 4 out of stock
  } finally {
    conn.close();
  }

  const app = createApp(dbFile);

  async function loginAs(username, password) {
    const client = new TestClient(app);
    const res = await client.post("/api/login", { username, password });
    assert.equal(res.status, 200, JSON.stringify(res.data));
    return client;
  }

  async function cleanup() {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  return {
    app,
    dbFile,
    newClient: () => new TestClient(app),
    loginAs,
    cleanup,
  };
}

export function getQty(medId) {
  const conn = getConnection();
  try {
    return conn.prepare("SELECT quantity FROM Medications WHERE medication_id = ?").get(medId).quantity;
  } finally {
    conn.close();
  }
}

export function countRows(table) {
  const conn = getConnection();
  try {
    return conn.prepare(`SELECT COUNT(*) AS cnt FROM ${table}`).get().cnt;
  } finally {
    conn.close();
  }
}
