import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const BASE_DIR = path.dirname(__dirname);
export const SCHEMA_PATH = path.join(BASE_DIR, "database", "schema.sql");
export const DEFAULT_DB = path.join(BASE_DIR, "database", "pharmacare.db");

let dbPath = DEFAULT_DB;

export function setDbPath(nextPath) {
  dbPath = nextPath;
}

export function getConnection() {
  const conn = new DatabaseSync(dbPath);
  conn.exec("PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;");
  return conn;
}

export function withTransaction(fn) {
  const conn = getConnection();
  try {
    // Lock writes upfront so concurrent stock updates cannot read stale quantities
    conn.exec("BEGIN IMMEDIATE");
    const result = fn(conn);
    conn.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      conn.exec("ROLLBACK");
    } catch {
      // No active transaction to roll back
    }
    throw err;
  } finally {
    conn.close();
  }
}

export function initDb() {
  const script = fs.readFileSync(SCHEMA_PATH, "utf-8");
  const conn = getConnection();
  try {
    conn.exec(script);
  } finally {
    conn.close();
  }
}

export function toPlain(row) {
  return row ? { ...row } : null;
}
