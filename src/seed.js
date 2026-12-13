import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { initDb, getConnection, BASE_DIR } from "./db.js";
import { hashPassword } from "./auth/authService.js";

export function seed() {
  initDb();
  const conn = getConnection();
  try {
    const insertUser = conn.prepare(
      "INSERT INTO Users (full_name, username, password_hash, role, is_active) VALUES (?, ?, ?, ?, ?)"
    );
    insertUser.run("Pharmacy Admin", "admin", hashPassword("admin123"), "Admin", 1);
    insertUser.run("Ahmad Pharmacist", "ahmad", hashPassword("ahmad123"), "Pharmacist", 1);
    insertUser.run("Old Account", "olduser", hashPassword("old12345"), "Pharmacist", 0);

    const seedSql = fs.readFileSync(path.join(BASE_DIR, "database", "seed.sql"), "utf-8");
    conn.exec(seedSql);
  } finally {
    conn.close();
  }
  console.log("Database created: database/pharmacare.db");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  seed();
}
