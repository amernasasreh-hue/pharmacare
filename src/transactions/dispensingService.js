import { withTransaction } from "../db.js";
import { ValidationError, NotFoundError } from "../errors.js";
import { parseStrictInt, todayIso, validateEntityId } from "../validation.js";

export const movementWriter = {
  insertOutMovement(conn, medicationId, userId, orderId, quantity) {
    conn
      .prepare(
        `INSERT INTO Stock_Movements (medication_id, user_id, order_id, movement_type, quantity)
         VALUES (?, ?, ?, 'OUT', ?)`
      )
      .run(medicationId, userId, orderId, quantity);
  },
};

export function dispense(medicationId, userId, quantity) {
  validateEntityId(medicationId, "معرّف الدواء غير صحيح");
  const qty = parseStrictInt(quantity, "الكمية المطلوبة يجب أن تكون رقماً صحيحاً");
  if (qty <= 0) {
    throw new ValidationError("الكمية المطلوبة يجب أن تكون أكبر من صفر");
  }

  return withTransaction((conn) => {
    const med = conn
      .prepare("SELECT medication_id, name, quantity, expiry_date FROM Medications WHERE medication_id = ?")
      .get(medicationId);
    if (!med) {
      throw new NotFoundError("الدواء غير موجود");
    }

    if (med.expiry_date < todayIso()) {
      throw new ValidationError(`تم رفض الصرف: الدواء ${med.name} منتهي الصلاحية`);
    }
    if (med.quantity === 0) {
      throw new ValidationError(`تم رفض الصرف: الدواء ${med.name} نفد من المخزون`);
    }
    if (qty > med.quantity) {
      throw new ValidationError(`تم رفض الصرف: الكمية غير كافية (المتوفر ${med.quantity} فقط)`);
    }

    const res = conn
      .prepare("INSERT INTO Dispensing_Orders (medication_id, user_id, quantity) VALUES (?, ?, ?)")
      .run(medicationId, userId, qty);
    const orderId = Number(res.lastInsertRowid);

    conn.prepare("UPDATE Medications SET quantity = quantity - ? WHERE medication_id = ?").run(qty, medicationId);
    movementWriter.insertOutMovement(conn, medicationId, userId, orderId, qty);

    return {
      order_id: orderId,
      medication_id: medicationId,
      quantity: qty,
      new_balance: med.quantity - qty,
    };
  });
}
