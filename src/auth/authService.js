import crypto from "node:crypto";

import { getConnection, toPlain } from "../db.js";
import { ValidationError, PermissionDenied } from "../errors.js";

export const ROLES = ["Admin", "Pharmacist"];

export function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(plain, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(plain, storedHash) {
  if (typeof plain !== "string" || typeof storedHash !== "string") {
    return false;
  }
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") {
    return false;
  }
  const [, salt, expectedHex] = parts;
  const expectedBuf = Buffer.from(expectedHex, "hex");
  const actualBuf = crypto.scryptSync(plain, salt, expectedBuf.length);
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

export function login(username, password) {
  if (typeof username !== "string" || typeof password !== "string") {
    throw new ValidationError("يرجى إدخال اسم المستخدم وكلمة المرور");
  }

  const cleanUsername = username.trim();
  if (!cleanUsername || !password) {
    throw new ValidationError("يرجى إدخال اسم المستخدم وكلمة المرور");
  }

  const conn = getConnection();
  let row;
  try {
    row = conn.prepare("SELECT * FROM Users WHERE username = ?").get(cleanUsername);
  } finally {
    conn.close();
  }

  if (!row || !verifyPassword(password, row.password_hash)) {
    throw new ValidationError("اسم المستخدم أو كلمة المرور غير صحيحة");
  }

  if (!row.is_active) {
    throw new PermissionDenied("هذا الحساب موقوف، راجع مدير الصيدلية");
  }

  const user = toPlain(row);
  delete user.password_hash;
  return user;
}

export function getActiveUser(userId) {
  const conn = getConnection();
  let row;
  try {
    row = conn
      .prepare("SELECT user_id, full_name, username, role, is_active FROM Users WHERE user_id = ?")
      .get(userId);
  } finally {
    conn.close();
  }
  if (!row || !row.is_active) {
    return null;
  }
  return toPlain(row);
}

export function checkRole(user, ...allowedRoles) {
  if (!user) {
    throw new PermissionDenied("يجب تسجيل الدخول أولاً");
  }
  if (!allowedRoles.includes(user.role)) {
    throw new PermissionDenied();
  }
}
