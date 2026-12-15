import { accountStorage } from './account-storage.js';
import { isValidDate } from './expiry.js';

export const inventoryKey = 'smart-fridge.inventory';

export function readStoredArray(key, storage = accountStorage) {
  const saved = storage.getItem(key);
  try {
    const records = JSON.parse(saved);
    return Array.isArray(records) ? records : [];
  } catch {
    return [];
  }
}

export function loadInventory(storage = accountStorage) {
  return readStoredArray(inventoryKey, storage).filter(record =>
    record && typeof record.id === 'string' && record.id &&
    typeof record.ingredientId === 'string' && record.ingredientId.trim() &&
    typeof record.unit === 'string' && record.unit.trim() &&
    Number.isFinite(record.quantity) && record.quantity >= 0 &&
    isValidDate(record.expiryDate));
}

export function saveInventory(records, storage = accountStorage) {
  storage.setItem(inventoryKey, JSON.stringify(records));
}
