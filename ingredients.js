export async function loadCatalog(url = new URL('./ingredients.json', import.meta.url)) {
  if (typeof OFFLINE_BUILD !== 'undefined' && OFFLINE_BUILD) {
    return (await import('./ingredients.json')).default;
  }
  const response = await fetch(url);
  if (!response.ok) throw new Error('食材配置读取失败：' + response.status);
  return response.json();
}

function ingredientKey(value) {
  return value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function resolveIngredient(value, catalog, existingIds = []) {
  const key = ingredientKey(value);
  if (!key) return '';
  const preset = catalog.ingredients.find(({ id, name }) =>
    ingredientKey(id) === key || ingredientKey(name) === key);
  return preset?.id ?? existingIds.find(id => ingredientKey(id) === key) ?? key;
}

export function ingredientLabel(id, catalog) {
  return catalog.ingredients.find(ingredient => ingredient.id === id)?.name ?? id;
}

export function unitLabel(unit, catalog) {
  return Object.hasOwn(catalog.units, unit) ? catalog.units[unit] : unit;
}
