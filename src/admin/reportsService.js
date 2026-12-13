import { getConnection, toPlain } from "../db.js";
import { parseIsoDate } from "../validation.js";

const DATE_ERROR = "صيغة التاريخ يجب أن تكون YYYY-MM-DD";

export function dispensingLog({ dateFrom = null, dateTo = null, medicationId = null, userId = null } = {}) {
  let sql = `SELECT o.order_id, o.quantity, o.dispensed_at,
                    o.medication_id, m.name AS medication_name, m.batch_number,
                    o.user_id, u.full_name AS dispensed_by
             FROM Dispensing_Orders o
             JOIN Medications m ON m.medication_id = o.medication_id
             JOIN Users u ON u.user_id = o.user_id
             WHERE 1 = 1`;
  const params = [];

  if (dateFrom) {
    const cleanFrom = parseIsoDate(dateFrom, DATE_ERROR);
    sql += " AND date(o.dispensed_at, 'localtime') >= ?";
    params.push(cleanFrom);
  }
  if (dateTo) {
    const cleanTo = parseIsoDate(dateTo, DATE_ERROR);
    sql += " AND date(o.dispensed_at, 'localtime') <= ?";
    params.push(cleanTo);
  }
  if (medicationId) {
    sql += " AND o.medication_id = ?";
    params.push(medicationId);
  }
  if (userId) {
    sql += " AND o.user_id = ?";
    params.push(userId);
  }
  sql += " ORDER BY o.dispensed_at DESC, o.order_id DESC";

  const conn = getConnection();
  let rows;
  try {
    rows = conn.prepare(sql).all(...params);
  } finally {
    conn.close();
  }
  return rows.map(toPlain);
}
