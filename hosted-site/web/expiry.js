import { accountStorage } from './account-storage.js';
export const thresholdKey = 'smartFridge.expiryThresholdDays';
export const defaultThreshold = 3;

function validateThreshold(days) {
  if (!Number.isInteger(days) || days < 0 || days > 30)
    throw new RangeError('临期阈值必须是 0–30 的整数');
}

// Use the default if the saved setting is missing or invalid.
export function loadThreshold(storage = accountStorage) {
  const raw = storage.getItem(thresholdKey);
  const days = raw === null ? defaultThreshold : Number(raw);
  return /^\d+$/.test(raw ?? '') && Number.isInteger(days) && days <= 30
    ? days : defaultThreshold;
}

export function saveThreshold(days, storage = accountStorage) {
  validateThreshold(days);
  storage.setItem(thresholdKey, String(days));
}

// Compare calendar dates without daylight-saving offsets.
function dayNumber(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new RangeError('到期日期必须为 YYYY-MM-DD');
  const date = new Date(value + 'T00:00:00Z');
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value)
    throw new RangeError('无效日期');
  return +date / 86400000;
}

export function localToday(date = new Date()) {
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0')).join('-');
}

export function isValidDate(value) {
  try {
    dayNumber(value);
    return true;
  } catch {
    return false;
  }
}

// A batch expiring today is still usable.
export function getExpiryStatus(expiryDate, thresholdDays = defaultThreshold, today = localToday()) {
  validateThreshold(thresholdDays);
  const remaining = dayNumber(expiryDate) - dayNumber(today);
  return remaining < 0 ? 'expired' : remaining <= thresholdDays ? 'expiring' : 'normal';
}

export function getBatchStatus(record, thresholdDays = defaultThreshold, today = localToday()) {
  return record.quantity === 0 ? 'depleted' : getExpiryStatus(record.expiryDate, thresholdDays, today);
}

export function isUsableBatch(record, today = localToday()) {
  return Number.isFinite(record.quantity) && record.quantity > 0
    && getBatchStatus(record, 0, today) !== 'expired';
}

// Normalize floating-point residue from fractional stock quantities.
export function normalizeQuantity(value) {
  return Number(value.toPrecision(15));
}

// Combine usable batches by ingredient and unit.
export function getUsableStock(records, today = localToday()) {
  const totals = new Map();
  for (const record of records) {
    if (!isUsableBatch(record, today)) continue;
    const { ingredientId, unit, quantity } = record;
    const key = JSON.stringify([ingredientId, unit]);
    const previous = totals.get(key)?.quantity ?? 0;
    totals.set(key, { ingredientId, unit, quantity: normalizeQuantity(previous + quantity) });
  }
  return [...totals.values()];
}
