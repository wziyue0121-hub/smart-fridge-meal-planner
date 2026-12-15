import { accountStorage } from './account-storage.js';
import { readStoredArray } from './inventory-store.js';
import { resolveIngredient } from './ingredients.js';

export const customRecipeKey = 'smartFridge.customRecipes';

function validIngredient(item) {
  return item && typeof item.ingredientId === 'string' && item.ingredientId.trim()
    && typeof item.unit === 'string' && item.unit.trim()
    && Number.isFinite(item.quantity) && item.quantity > 0;
}

export function loadCustomRecipes(storage = accountStorage) {
  return readStoredArray(customRecipeKey, storage).filter(recipe =>
    recipe && typeof recipe.id === 'string' && recipe.id.startsWith('custom-')
    && typeof recipe.name === 'string' && recipe.name.trim()
    && Array.isArray(recipe.ingredients) && recipe.ingredients.length > 0
    && recipe.ingredients.every(validIngredient));
}

export function addCustomRecipe(name, rows, catalog, existingIds, storage = accountStorage,
  makeId = () => crypto.randomUUID()) {
  const ingredients = rows.map(row => ({
    ingredientId: resolveIngredient(row.ingredient, catalog, existingIds),
    unit: row.unit,
    quantity: row.quantity,
  }));
  if (!name.trim() || !ingredients.length ||
      ingredients.some(item => !validIngredient(item) || !Object.hasOwn(catalog.units, item.unit))) {
    throw new Error('请填写菜名及每项食材的名称、单位和正数用量。');
  }
  const recipe = { id: 'custom-' + makeId(), name: name.trim(), ingredients };
  storage.setItem(customRecipeKey, JSON.stringify([...loadCustomRecipes(storage), recipe]));
  return recipe;
}

export function removeCustomRecipe(id, storage = accountStorage) {
  const current = loadCustomRecipes(storage);
  const next = current.filter(recipe => recipe.id !== id);
  if (next.length === current.length) return false;
  storage.setItem(customRecipeKey, JSON.stringify(next));
  return true;
}
