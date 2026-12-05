export function checkStock(recipes, stock) {
  const demands = new Map();
  for (const recipe of recipes) for (const item of recipe.ingredients) {
    const key = JSON.stringify([item.ingredientId, item.unit]);
    const row = demands.get(key) ?? {ingredientId: item.ingredientId, unit: item.unit, required: 0};
    row.required += item.quantity;
    demands.set(key, row);
  }
  return [...demands.values()].map(row => {
    const same = stock.filter(item => item.ingredientId === row.ingredientId);
    const matching = same.filter(item => item.unit === row.unit);
    const available = matching.reduce((sum, item) => sum + item.quantity, 0);
    return {...row, available, shortage: Math.max(0, row.required - available),
      unitMismatch: same.some(item => item.unit !== row.unit)};
  });
}

export function generateShoppingList(recipes, readStock, storage) {
  const rows = checkStock(recipes, readStock());
  if (rows.some(row => row.unitMismatch)) return {status: 'unit-mismatch', rows};
  const items = rows.filter(row => row.shortage > 0);
  if (!items.length) return {status: 'covered', rows};
  storage.setItem('smartFridge.shoppingList', JSON.stringify(items));
  return {status: 'saved', rows};
}
