import { ValidationError } from "./errors.js";

export function todayIso() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseIsoDate(value, errorMessage) {
  if (typeof value !== "string") {
    throw new ValidationError(errorMessage);
  }
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value);
  if (!match) {
    throw new ValidationError(errorMessage);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() + 1 !== month ||
    dt.getUTCDate() !== day
  ) {
    throw new ValidationError(errorMessage);
  }
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function parseStrictInt(value, errorMessage) {
  if (typeof value === "number") {
    if (Number.isInteger(value) && Number.isSafeInteger(value)) {
      return value;
    }
    throw new ValidationError(errorMessage);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^-?\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isSafeInteger(n)) {
        return n;
      }
    }
  }
  throw new ValidationError(errorMessage);
}

export function validateEntityId(id, errorMessage = "المعرّف غير صحيح") {
  if (id === null || id === undefined || typeof id === "boolean" || typeof id === "object") {
    throw new ValidationError(errorMessage);
  }
  if (typeof id === "number" && !Number.isInteger(id)) {
    throw new ValidationError(errorMessage);
  }
  return id;
}
