import { getConnection, toPlain, withTransaction } from "../db.js";
import { ValidationError, NotFoundError } from "../errors.js";
import { parseStrictInt, validateEntityId } from "../validation.js";

const MANUAL_TYPES = ["IN", "ADJUST"];

export function recordMovement(medicationId, userId, movementType, quantity) {
  validateEntityId(medicationId, "معرّف الدواء غير صحيح");
  if (!MANUAL_TYPES.includes(movementType)) {
    // OUT movements are generated automatically by dispensing only
    throw new ValidationError("نوع الحركة يجب أن يكون IN أو ADJUST");
  }

  const qty = parseStrictInt(quantity, "الكمية يجب أن تكون رقماً صحيحاً");
  if (movementType === "IN" && qty <= 0) {
    throw new ValidationError("كمية التوريد يجب أن تكون أكبر من صفر");
  }
  if (movementType === "ADJUST" && qty === 0) {
    throw new ValidationError("كمية التعديل لا يمكن أن تكون صفراً");
  }

  return withTransaction((conn) => {
    const med = conn.prepare("SELECT quantity FROM Medications WHERE medication_id = ?").get(medicationId);
    if (!med) {
      throw new NotFoundError("الدواء غير موجود");
    }

    const newQty = med.quantity + qty;
    if (newQty < 0) {
      throw new ValidationError(`التعديل سيجعل الرصيد سالباً (الرصيد الحالي ${med.quantity})`);
    }

    const res = conn
      .prepare(
        `INSERT INTO Stock_Movements (medication_id, user_id, movement_type, quantity)
         VALUES (?, ?, ?, ?)`
      )
      .run(medicationId, userId, movementType, qty);

    conn.prepare("UPDATE Medications SET quantity = ? WHERE medication_id = ?").run(newQty, medicationId);

    return {
      movement_id: Number(res.lastInsertRowid),
      medication_id: medicationId,
      movement_type: movementType,
      quantity: qty,
      new_balance: newQty,
    };
  });
}

export function listMovements(medicationId = null, movementType = null) {
  let sql = `SELECT m.*, med.name AS medication_name, u.username
             FROM Stock_Movements m
             JOIN Medications med ON med.medication_id = m.medication_id
             JOIN Users u ON u.user_id = m.user_id
             WHERE 1 = 1`;
  const params = [];

  if (medicationId) {
    sql += " AND m.medication_id = ?";
    params.push(medicationId);
  }
  if (movementType) {
    sql += " AND m.movement_type = ?";
    params.push(movementType);
  }
  sql += " ORDER BY m.movement_date DESC, m.movement_id DESC";

  const conn = getConnection();
  let rows;
  try {
    rows = conn.prepare(sql).all(...params);
  } finally {
    conn.close();
  }
  return rows.map(toPlain);
}
