import { accountStorage } from './account-storage.js';
import { normalizeQuantity } from './expiry.js';
import { readStoredArray } from './inventory-store.js';

export const shoppingKey = 'smartFridge.shoppingList';

export function checkStock(recipes, stock) {
  if (!recipes.length) throw new Error('请至少选择一道菜。');
  const demands = new Map();
  for (const recipe of recipes) {
    if (!recipe.ingredients?.length) throw new Error(`「${recipe.name}」缺少食材用量，无法检查。`);
    for (const item of recipe.ingredients) {
      if (typeof item?.ingredientId !== 'string' || !item.ingredientId.trim() ||
          typeof item.unit !== 'string' || !item.unit.trim() ||
          !Number.isFinite(item.quantity) || item.quantity <= 0) {
        throw new Error('「' + recipe.name + '」食材、单位或数量无效，无法检查。');
      }
      const key = JSON.stringify([item.ingredientId, item.unit]);
      const row = demands.get(key) ?? { ingredientId: item.ingredientId, unit: item.unit, required: 0 };
      row.required = normalizeQuantity(row.required + item.quantity);
      demands.set(key, row);
    }
  }
  return [...demands.values()].map(row => {
    const same = stock.filter(item => item.ingredientId === row.ingredientId && item.quantity > 0);
    const matching = same.filter(item => item.unit === row.unit);
    const available = normalizeQuantity(matching.reduce((sum, item) => sum + item.quantity, 0));
    return { ...row, available, shortage: Math.max(0, normalizeQuantity(row.required - available)),
      unitMismatch: same.some(item => item.unit !== row.unit) };
  });
}

export function loadShoppingList(storage = accountStorage) {
  return readStoredArray(shoppingKey, storage).filter(row => row
    && typeof row.ingredientId === 'string' && row.ingredientId.trim()
    && typeof row.unit === 'string' && row.unit.trim()
    && Number.isFinite(row.shortage) && row.shortage > 0);
}

export function clearShoppingList(storage = accountStorage) {
  storage.removeItem(shoppingKey);
}

export function generateShoppingList(recipes, readStock, storage = accountStorage) {
  const rows = checkStock(recipes, readStock());
  const items = rows.filter(row => row.shortage > 0);
  const status = rows.some(row => row.unitMismatch) ? 'unit-mismatch' : items.length ? 'saved' : 'covered';
  if (status === 'saved') storage.setItem(shoppingKey, JSON.stringify(items));
  else clearShoppingList(storage);
  return { status, rows };
}

export function shoppingWarning(saved, rows) {
  if (!saved.length) return '';
  if (!rows.length) return '这是上次保存的清单。请先选择菜谱，再核对缺料。';
  const key = row => JSON.stringify([row.ingredientId, row.unit, row.shortage]);
  const required = new Set(rows.filter(row => row.shortage > 0).map(key));
  if (rows.some(row => row.unitMismatch) || required.size !== saved.length ||
      saved.some(row => !required.has(key(row)))) {
    return '清单与当前备餐或库存不符，请核对单位并重新生成购物清单。';
  }
  return '';
}

export function formatShoppingList(items, ingredientName, unitName) {
  return items.map(row =>
    ingredientName(row.ingredientId) + '：' + row.shortage + ' ' + unitName(row.unit)).join('\n');
}
