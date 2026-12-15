import { accountStorage } from './account-storage.js';
import { getUsableStock, isUsableBatch, isValidDate, localToday, normalizeQuantity } from './expiry.js';
import { checkStock, loadShoppingList, shoppingKey } from './stock-check.js';
import { loadInventory, saveInventory } from './inventory-store.js';

export function deductForMeal(recipes, records, today = localToday()) {
  if (!recipes.length) throw new Error('请至少选择一道菜。');
  const rows = checkStock(recipes, getUsableStock(records, today));
  if (rows.some(row => row.unitMismatch)) throw new Error('请先人工核对库存单位，未扣减库存。');
  if (rows.some(row => row.shortage > 0)) throw new Error('库存不足，未扣减库存。');

  const next = records.map(record => ({ ...record }));
  const eligible = next.filter(record => isUsableBatch(record, today))
    .sort((first, second) => first.expiryDate.localeCompare(second.expiryDate));
  for (const row of rows) {
    let needed = row.required;
    for (const batch of eligible) {
      if (needed === 0) break;
      if (batch.ingredientId !== row.ingredientId || batch.unit !== row.unit) continue;
      const amount = Math.min(needed, batch.quantity);
      batch.quantity = normalizeQuantity(batch.quantity - amount);
      needed = normalizeQuantity(needed - amount);
    }
    if (needed > 0) throw new Error('库存不足，未扣减库存。');
  }
  return next;
}

export function addPurchasedToInventory(selection, expiryDate, storage = accountStorage,
  today = localToday(), makeId = () => crypto.randomUUID()) {
  if (!isValidDate(expiryDate) || expiryDate < today)
    throw new Error('请填写今天或将来的到期日期。');
  const key = row => JSON.stringify([row.ingredientId, row.unit, row.shortage]);
  const chosen = new Set(selection.map(key));
  if (!chosen.size) throw new Error('请先勾选已购买的食材。');
  const current = loadShoppingList(storage);
  if (current.filter(row => chosen.has(key(row))).length !== chosen.size)
    throw new Error('购物清单已变化，请重新勾选。');

  // Persist row IDs first so a failed list update can be retried without duplicating batches.
  const tagged = current.map(row => chosen.has(key(row)) && !row.purchaseId
    ? { ...row, purchaseId: makeId() }
    : row);
  storage.setItem(shoppingKey, JSON.stringify(tagged));
  const inventory = loadInventory(storage);
  const existing = new Set(inventory.map(batch => batch.id));
  const purchased = tagged.filter(row => chosen.has(key(row)));
  const additions = purchased.filter(row => !existing.has('purchase-' + row.purchaseId))
    .map(row => ({ id: 'purchase-' + row.purchaseId, ingredientId: row.ingredientId,
      unit: row.unit, quantity: row.shortage, expiryDate }));
  saveInventory([...inventory, ...additions], storage);
  storage.setItem(shoppingKey, JSON.stringify(tagged.filter(row => !chosen.has(key(row)))));
  return purchased.length;
}
