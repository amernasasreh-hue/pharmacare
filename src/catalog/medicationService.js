import { getConnection, toPlain } from "../db.js";
import { ValidationError, NotFoundError } from "../errors.js";
import { parseIsoDate, parseStrictInt, todayIso } from "../validation.js";

const REQUIRED_FIELDS = [
  "code",
  "name",
  "strength",
  "batch_number",
  "expiry_date",
  "quantity",
  "reorder_level",
];

const TEXT_FIELDS = ["code", "name", "strength", "batch_number"];
const DATE_ERROR = "تاريخ الانتهاء غير صحيح، الصيغة المطلوبة YYYY-MM-DD";

function toNonNegativeInt(value, field) {
  const number = parseStrictInt(value, `قيمة الحقل ${field} يجب أن تكون رقماً صحيحاً`);
  if (number < 0) {
    throw new ValidationError(`قيمة الحقل ${field} لا يمكن أن تكون سالبة`);
  }
  return number;
}

export function validateMedication(data, isNew = true) {
  if (isNew) {
    const missing = REQUIRED_FIELDS.filter((f) => data[f] === undefined || data[f] === null || data[f] === "");
    if (missing.length > 0) {
      throw new ValidationError("حقول ناقصة: " + missing.join(", "));
    }
  }

  const clean = {};
  for (const field of TEXT_FIELDS) {
    if (Object.hasOwn(data, field)) {
      if (typeof data[field] !== "string") {
        throw new ValidationError(`الحقل ${field} يجب أن يكون نصاً`);
      }
      const value = data[field].trim();
      if (!value) {
        throw new ValidationError(`الحقل ${field} لا يمكن أن يكون فارغاً`);
      }
      clean[field] = value;
    }
  }

  if (Object.hasOwn(data, "expiry_date")) {
    const exp = parseIsoDate(data.expiry_date, DATE_ERROR);
    if (isNew && exp <= todayIso()) {
      throw new ValidationError("لا يمكن إضافة دواء تاريخ انتهائه قديم");
    }
    clean.expiry_date = exp;
  }

  for (const field of ["quantity", "reorder_level"]) {
    if (Object.hasOwn(data, field)) {
      clean[field] = toNonNegativeInt(data[field], field);
    }
  }

  return clean;
}

// Derived dynamically instead of storing in DB so stock/date changes never go stale
export function getStatus(med, today = todayIso()) {
  if (parseIsoDate(med.expiry_date, DATE_ERROR) < today) {
    return "Expired";
  }
  if (med.quantity === 0) {
    return "Out of Stock";
  }
  if (med.quantity <= med.reorder_level) {
    return "Low";
  }
  return "Available";
}

function withStatus(row) {
  const med = toPlain(row);
  med.status = getStatus(med);
  return med;
}

export function createMedication(data) {
  const clean = validateMedication(data, true);
  const conn = getConnection();
  let newId;
  try {
    const exists = conn.prepare("SELECT 1 FROM Medications WHERE code = ?").get(clean.code);
    if (exists) {
      throw new ValidationError("رمز الدواء مستخدم مسبقاً");
    }
    const res = conn
      .prepare(
        `INSERT INTO Medications (code, name, strength, batch_number, expiry_date, quantity, reorder_level)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        clean.code,
        clean.name,
        clean.strength,
        clean.batch_number,
        clean.expiry_date,
        clean.quantity,
        clean.reorder_level
      );
    newId = Number(res.lastInsertRowid);
  } finally {
    conn.close();
  }
  return getMedication(newId);
}

export function getMedication(medicationId) {
  const conn = getConnection();
  let row;
  try {
    row = conn.prepare("SELECT * FROM Medications WHERE medication_id = ?").get(medicationId);
  } finally {
    conn.close();
  }
  if (!row) {
    throw new NotFoundError("الدواء غير موجود");
  }
  return withStatus(row);
}

export function listMedications() {
  const conn = getConnection();
  let rows;
  try {
    rows = conn.prepare("SELECT * FROM Medications ORDER BY name, expiry_date").all();
  } finally {
    conn.close();
  }
  return rows.map(withStatus);
}

export function updateMedication(medicationId, data) {
  getMedication(medicationId);
  // Quantity can only change via stock movements or dispensing, not direct catalog edits
  const filtered = { ...data };
  delete filtered.quantity;

  const clean = validateMedication(filtered, false);
  const keys = Object.keys(clean);
  if (keys.length === 0) {
    throw new ValidationError("لا توجد بيانات للتعديل");
  }

  const conn = getConnection();
  try {
    if (Object.hasOwn(clean, "code")) {
      const dup = conn
        .prepare("SELECT 1 FROM Medications WHERE code = ? AND medication_id <> ?")
        .get(clean.code, medicationId);
      if (dup) {
        throw new ValidationError("رمز الدواء مستخدم مسبقاً");
      }
    }
    const sets = keys.map((k) => `${k} = ?`).join(", ");
    conn
      .prepare(`UPDATE Medications SET ${sets} WHERE medication_id = ?`)
      .run(...keys.map((k) => clean[k]), medicationId);
  } finally {
    conn.close();
  }
  return getMedication(medicationId);
}

export function deleteMedication(medicationId) {
  getMedication(medicationId);
  const conn = getConnection();
  try {
    const row = conn
      .prepare(
        `SELECT (SELECT COUNT(*) FROM Dispensing_Orders WHERE medication_id = ?) +
                (SELECT COUNT(*) FROM Stock_Movements  WHERE medication_id = ?) AS used`
      )
      .get(medicationId, medicationId);
    if (row.used > 0) {
      throw new ValidationError("لا يمكن حذف الدواء لأنه مرتبط بعمليات صرف أو حركات مخزون");
    }
    conn.prepare("DELETE FROM Medications WHERE medication_id = ?").run(medicationId);
  } finally {
    conn.close();
  }
}

export function searchMedications(term) {
  const cleanTerm = typeof term === "string" ? term.trim() : "";
  if (!cleanTerm) {
    return listMedications();
  }
  const escaped = cleanTerm.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
  const pattern = `%${escaped}%`;
  const conn = getConnection();
  let rows;
  try {
    rows = conn
      .prepare(
        `SELECT * FROM Medications
         WHERE name LIKE ? ESCAPE '\\' OR code LIKE ? ESCAPE '\\'
         ORDER BY name, expiry_date`
      )
      .all(pattern, pattern);
  } finally {
    conn.close();
  }
  return rows.map(withStatus);
}
