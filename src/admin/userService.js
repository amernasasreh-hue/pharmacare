import { hashPassword, ROLES } from "../auth/authService.js";
import { getConnection, toPlain } from "../db.js";
import { ValidationError, NotFoundError } from "../errors.js";

const PUBLIC_COLUMNS = "user_id, full_name, username, role, is_active";

function checkRoleValue(role) {
  if (!ROLES.includes(role)) {
    throw new ValidationError("الدور يجب أن يكون Admin أو Pharmacist");
  }
}

export function createUser(data) {
  const { full_name: rawFullName, username: rawUsername, password, role } = data;

  if (typeof rawFullName !== "string" || typeof rawUsername !== "string" || typeof password !== "string") {
    throw new ValidationError("الاسم واسم المستخدم وكلمة المرور حقول إجبارية");
  }

  const fullName = rawFullName.trim();
  const username = rawUsername.trim();

  if (!fullName || !username || !password) {
    throw new ValidationError("الاسم واسم المستخدم وكلمة المرور حقول إجبارية");
  }
  if (password.length < 6) {
    throw new ValidationError("كلمة المرور يجب أن تكون 6 أحرف على الأقل");
  }
  checkRoleValue(role);

  const conn = getConnection();
  let userId;
  try {
    if (conn.prepare("SELECT 1 FROM Users WHERE username = ?").get(username)) {
      throw new ValidationError("اسم المستخدم موجود مسبقاً");
    }
    const res = conn
      .prepare(
        "INSERT INTO Users (full_name, username, password_hash, role, is_active) VALUES (?, ?, ?, ?, 1)"
      )
      .run(fullName, username, hashPassword(password), role);
    userId = Number(res.lastInsertRowid);
  } finally {
    conn.close();
  }
  return getUser(userId);
}

export function getUser(userId) {
  const conn = getConnection();
  let row;
  try {
    row = conn.prepare(`SELECT ${PUBLIC_COLUMNS} FROM Users WHERE user_id = ?`).get(userId);
  } finally {
    conn.close();
  }
  if (!row) {
    throw new NotFoundError("المستخدم غير موجود");
  }
  return toPlain(row);
}

export function listUsers() {
  const conn = getConnection();
  let rows;
  try {
    rows = conn.prepare(`SELECT ${PUBLIC_COLUMNS} FROM Users ORDER BY user_id`).all();
  } finally {
    conn.close();
  }
  return rows.map(toPlain);
}

export function updateUser(userId, data) {
  getUser(userId);
  const fields = {};

  if (Object.hasOwn(data, "full_name")) {
    if (typeof data.full_name !== "string" || !data.full_name.trim()) {
      throw new ValidationError("الاسم لا يمكن أن يكون فارغاً");
    }
    fields.full_name = data.full_name.trim();
  }
  if (Object.hasOwn(data, "role")) {
    checkRoleValue(data.role);
    fields.role = data.role;
  }
  if (data.password) {
    if (typeof data.password !== "string" || data.password.length < 6) {
      throw new ValidationError("كلمة المرور يجب أن تكون 6 أحرف على الأقل");
    }
    fields.password_hash = hashPassword(data.password);
  }

  const keys = Object.keys(fields);
  if (keys.length === 0) {
    throw new ValidationError("لا توجد بيانات للتعديل");
  }

  const conn = getConnection();
  try {
    const sets = keys.map((k) => `${k} = ?`).join(", ");
    conn.prepare(`UPDATE Users SET ${sets} WHERE user_id = ?`).run(...keys.map((k) => fields[k]), userId);
  } finally {
    conn.close();
  }
  return getUser(userId);
}

export function setActive(userId, active, currentAdminId = null) {
  getUser(userId);
  if (!active && currentAdminId === userId) {
    throw new ValidationError("لا يمكنك إيقاف حسابك الشخصي");
  }
  const conn = getConnection();
  try {
    conn.prepare("UPDATE Users SET is_active = ? WHERE user_id = ?").run(active ? 1 : 0, userId);
  } finally {
    conn.close();
  }
  return getUser(userId);
}
