import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { inventoryKey, loadInventory, saveInventory } from '../inventory-store.js';
import { demoInventory, removeDepleted, saveBatch } from '../inventory-records.js';
import { deleteInventoryRecord } from '../delete-inventory.js';
import {
  getBatchStatus, getExpiryStatus, getUsableStock, loadThreshold, saveThreshold, thresholdKey,
} from '../expiry.js';
import { ingredientLabel, loadCatalog, resolveIngredient, unitLabel } from '../ingredients.js';
import { loadRecipes, filterRecommendations, recommendRecipes } from '../recommendation.js';
import { addCustomRecipe, customRecipeKey, loadCustomRecipes, removeCustomRecipe } from '../custom-recipes.js';
import {
  shoppingWarning, checkStock, clearShoppingList, formatShoppingList, generateShoppingList, loadShoppingList, shoppingKey,
} from '../stock-check.js';
import { addPurchasedToInventory, deductForMeal } from '../quick-actions.js';

const catalog = JSON.parse(await readFile(new URL('../ingredients.json', import.meta.url)));
const presets = JSON.parse(await readFile(new URL('../recipes.json', import.meta.url)));
const today = '2026-11-15';
function storage() {
  const values = new Map();
  return {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, String(value)),
    removeItem: key => values.delete(key),
  };
}
const batch = (id, quantity, expiryDate = today, ingredientId = 'egg', unit = 'pcs') =>
  ({ id, quantity, expiryDate, ingredientId, unit });
const item = (quantity, ingredientId = 'egg', unit = 'pcs') => ({ ingredientId, unit, quantity });
const recipe = (id, ...ingredients) => ({ id, name: id, ingredients });
const readStock = store => () => getUsableStock(loadInventory(store), today);

test('UC-01 accepts zero, decimals and custom ingredients and validates before persistence', () => {
  const store = storage();
  const fields = { ingredientId: resolveIngredient('  新鲜   香菇 ', catalog),
    unit: 'g', quantity: 0, expiryDate: today };
  assert.equal(fields.ingredientId, '新鲜 香菇');
  assert.equal(resolveIngredient('鸡蛋', catalog), 'egg');
  assert.equal(resolveIngredient(' ＥＧＧ ', catalog), 'egg');
  assert.equal(resolveIngredient('Fancy Herb', catalog, ['Fancy Herb']), 'Fancy Herb');
  assert.equal(unitLabel('bag', catalog), '袋');
  const records = saveBatch([], fields, null, () => 'new');
  saveInventory(records, store);
  assert.deepEqual(loadInventory(store), [{ id: 'new', ...fields }]);
  assert.equal(saveBatch(records, { ...fields, quantity: 1.25 }, null, () => 'newer')[1].quantity, 1.25);
  for (const changed of [{ quantity: -1 }, { quantity: NaN }, { quantity: Infinity },
    { unit: '' }, { ingredientId: ' ' }, { expiryDate: '2026-02-30' }]) {
    assert.throws(() => saveBatch(records, { ...fields, ...changed }));
  }
  assert.deepEqual(loadInventory(store), records);
});

test('UC-02 loads empty and damaged storage and preserves valid older rows', () => {
  const store = storage();
  assert.deepEqual(loadInventory(store), []);
  for (const corrupt of ['{bad', '{}', 'null']) {
    store.setItem(inventoryKey, corrupt);
    assert.deepEqual(loadInventory(store), []);
  }
  const records = [batch('old', 0, '2026-11-14'), null, batch('live', 1, today, 'old-name', 'old-unit'),
    batch('invalid', 9, 'bad')];
  saveInventory(records, store);
  assert.deepEqual(loadInventory(store), [records[0], records[2]]);
  assert.equal(JSON.parse(store.getItem(inventoryKey)).length, 4);
  assert.equal(getBatchStatus(records[0], 3, today), 'depleted');
});

test('UC-03 edits and restocks by ID, retaining unrelated fields and original data on error', () => {
  const before = [{ ...batch('a', 0), note: 'stay' }, batch('b', 2)];
  const changes = { ingredientId: 'egg', quantity: 2, unit: 'bag', expiryDate: today };
  assert.throws(() => saveBatch(before, { ...changes, quantity: -2 }, 'a'));
  assert.throws(() => saveBatch(before, changes, 'missing'), /删除/);
  const updated = saveBatch(before, changes, 'a');
  assert.deepEqual(updated, [{ id: 'a', ...changes, note: 'stay' }, before[1]]);
  assert.equal(before[0].quantity, 0);
  assert.equal(getBatchStatus(updated[0], 3, today), 'expiring');
});

test('UC-04 handles confirmation, cancellation and a record removed before confirmation', async () => {
  let records = [batch('a', 0), batch('b', 2)];
  let renders = 0;
  const deps = {
    loadInventory: () => records,
    saveInventory: next => { records = next; },
    refreshInventory: () => { renders++; },
  };
  assert.equal((await deleteInventoryRecord('absent', deps)).status, 'not-found');
  assert.equal((await deleteInventoryRecord('a', { ...deps, confirmDelete: () => false })).status, 'cancelled');
  assert.equal(records.length, 2);
  assert.equal(renders, 0);
  assert.equal((await deleteInventoryRecord('a', { ...deps, confirmDelete: () => true })).status, 'deleted');
  assert.equal(renders, 1);
  assert.equal((await deleteInventoryRecord('b', { ...deps, confirmDelete() {
    records = [batch('other', 0)];
    return true;
  } })).status, 'not-found');
  assert.deepEqual(removeDepleted([...records, batch('keep', 1)]), [batch('keep', 1)]);
});

test('UC-05 validates threshold boundaries and distinguishes depleted, expiring, expired and normal', () => {
  const store = storage();
  assert.equal(loadThreshold(store), 3);
  for (const invalid of ['abc', '3.5', '-1', '31']) {
    store.setItem(thresholdKey, invalid);
    assert.equal(loadThreshold(store), 3);
  }
  for (const threshold of [0, 30]) {
    saveThreshold(threshold, store);
    assert.equal(loadThreshold(store), threshold);
  }
  for (const threshold of [-1, 1.5, 31, NaN]) assert.throws(() => saveThreshold(threshold, store));
  assert.equal(loadThreshold(store), 30);
  assert.equal(getExpiryStatus(today, 0, today), 'expiring');
  assert.equal(getExpiryStatus('2026-11-18', 3, today), 'expiring');
  assert.equal(getExpiryStatus('2026-11-19', 3, today), 'normal');
  assert.equal(getExpiryStatus('2026-11-14', 3, today), 'expired');
  assert.equal(getBatchStatus(batch('zero', 0, '2026-11-14'), 3, today), 'depleted');
  assert.equal(getExpiryStatus('2028-02-29', 0, '2028-02-29'), 'expiring');
  assert.throws(() => getExpiryStatus('2026-02-29', 0, today));
});

test('demo inventory provides usable, expiring, expired and depleted examples', () => {
  const records = demoInventory(new Date(2026, 10, 15), () => 'test-id');
  const status = records.map(record => getBatchStatus(record, 3, today));
  assert.deepEqual(new Set(status), new Set(['expiring', 'normal', 'expired', 'depleted']));
  assert.equal(getUsableStock(records, today).length, 4);
});

test('UC-06 ranks by expiring kinds, shortage kinds and recipe ID, checking each recipe once', async () => {
  const recipes = [
    recipe('z', item(1)), recipe('a', item(1)), recipe('b', item(1, 'milk', 'ml')),
    recipe('c', item(1), item(1, 'tomato'), item(1, 'milk', 'ml')),
    recipe('d', item(1), item(1, 'milk', 'ml')),
  ];
  const records = [
    batch('a', 5), batch('b', 3, today, 'tomato'), batch('c', 0, today, 'milk', 'ml'),
    batch('d', 8, '2026-11-14', 'milk', 'ml'),
  ];
  let calls = 0;
  const rank = await recommendRecipes(recipes, records, {
    today, thresholdDays: 3, checkStock: (...args) => { calls++; return checkStock(...args); },
  });
  assert.equal(calls, recipes.length);
  assert.deepEqual(rank.map(row => row.recipe.id), ['c', 'a', 'z', 'd', 'b']);
  assert.deepEqual(rank[0].expiringIngredients, ['egg', 'tomato']);
  assert.deepEqual(filterRecommendations(rank, true).map(row => row.recipe.id), ['a', 'z']);
});

test('UC-06 excludes mixed units from ready filter even when exact-unit stock covers demand', async () => {
  const recipes = [recipe('a', item(1))];
  const rank = await recommendRecipes(recipes, [batch('pcs', 3), batch('g', 300, today, 'egg', 'g')],
    { checkStock, today, thresholdDays: 3 });
  assert.equal(rank[0].missingCount, 0);
  assert.equal(rank[0].unitMismatch, true);
  assert.deepEqual(filterRecommendations(rank, true), []);
});

test('UC-06 persists custom recipes and merges them with ten valid presets', async () => {
  const store = storage();
  assert.equal(presets.length, 10);
  assert.equal(new Set(presets.map(dish => dish.id)).size, 10);
  for (const dish of presets) for (const ingredient of dish.ingredients) {
    assert.ok(catalog.ingredients.some(food => food.id === ingredient.ingredientId));
    assert.ok(Object.hasOwn(catalog.units, ingredient.unit));
  }
  store.setItem(customRecipeKey, 'broken');
  const saved = addCustomRecipe(' 香菇蛋羹 ', [
    { ingredient: '鸡蛋', unit: 'pcs', quantity: 1 },
    { ingredient: '香菇', unit: 'g', quantity: 10.5 },
  ], catalog, [], store, () => 'demo');
  for (const rows of [[], [{ ingredient: '鸡蛋', unit: 'unsupported', quantity: 4 }],
    [{ ingredient: '鸡蛋', unit: 'pcs', quantity: 0 }]]) {
    assert.throws(() => addCustomRecipe('bad', rows, catalog, [], store));
  }
  assert.deepEqual(loadCustomRecipes(store), [saved]);
  const ranked = await recommendRecipes([...presets, ...loadCustomRecipes(store)], [], {
    checkStock, today, thresholdDays: 3,
  });
  const custom = ranked.find(row => row.recipe.id === 'custom-demo');
  assert.equal(custom.recipe.name, '香菇蛋羹');
  assert.equal(custom.missingCount, 2);
  assert.equal(removeCustomRecipe('custom-missing', store), false);
  assert.equal(removeCustomRecipe('custom-demo', store), true);
  assert.deepEqual(loadCustomRecipes(store), []);
});

test('UC-07 groups shared ingredients, excludes expired or zero stock and checks exact units', () => {
  const recipes = [recipe('a', item(3)), recipe('b', item(3), item(50, 'milk', 'ml'))];
  const records = [batch('valid', 4), batch('expired', 10, '2026-11-14'),
    batch('zero', 0), batch('different', 90, today, 'milk', 'g')];
  const before = structuredClone(records);
  assert.deepEqual(checkStock(recipes, getUsableStock(records, today)), [
    { ingredientId: 'egg', unit: 'pcs', required: 6, available: 4, shortage: 2, unitMismatch: false },
    { ingredientId: 'milk', unit: 'ml', required: 50, available: 0, shortage: 50, unitMismatch: true },
  ]);
  assert.deepEqual(records, before);
  assert.equal(checkStock(recipes, [])[0].shortage, 6);
  assert.throws(() => checkStock([], []), /选择/);
  assert.throws(() => checkStock([recipe('empty')], []), /无法检查/);
});

test('UC-07 handles fractional quantities without a phantom shortage', () => {
  const stock = getUsableStock([batch('x', 0.1), batch('y', 0.2)], today);
  assert.equal(checkStock([recipe('a', item(0.3))], stock)[0].shortage, 0);
});

test('UC-08 re-reads stock, stores shortages only, leaves inventory unchanged, and can copy and clear', () => {
  const store = storage();
  const recipes = [recipe('a', item(3)), recipe('b', item(3), item(1, 'tomato'))];
  saveInventory([batch('egg', 3), batch('tomato', 2, today, 'tomato')], store);
  assert.equal(checkStock(recipes, readStock(store)())[0].shortage, 3);
  const updated = [batch('egg', 4), batch('tomato', 2, today, 'tomato')];
  saveInventory(updated, store);
  let reads = 0;
  const result = generateShoppingList(recipes, () => { reads++; return readStock(store)(); }, store);
  assert.equal(result.status, 'saved');
  assert.equal(reads, 1);
  assert.deepEqual(loadShoppingList(store).map(row => row.shortage), [2]);
  assert.deepEqual(loadInventory(store), updated);
  assert.equal(formatShoppingList(loadShoppingList(store), () => '鸡蛋', () => '个'), '鸡蛋：2 个');
  clearShoppingList(store);
  assert.deepEqual(loadShoppingList(store), []);
});

test('UC-08 removes stale saved rows for covered or unit-mismatch results without mutating stock', () => {
  for (const [next, status] of [[batch('enough', 3), 'covered'],
    [batch('wrong-unit', 3, today, 'egg', 'bag'), 'unit-mismatch']]) {
    const store = storage();
    const recipes = [recipe('a', item(3))];
    assert.equal(generateShoppingList(recipes, readStock(store), store).status, 'saved');
    saveInventory([next], store);
    assert.equal(generateShoppingList(recipes, readStock(store), store).status, status);
    assert.equal(store.getItem(shoppingKey), null);
    assert.deepEqual(loadInventory(store), [next]);
  }
});

test('UC-08 keeps separate units and preserves the prior list if saving fails', () => {
  const store = storage();
  const recipes = [recipe('a', item(2), item(10, 'egg', 'g'))];
  generateShoppingList(recipes, () => [], store);
  assert.deepEqual(loadShoppingList(store).map(row => row.unit), ['pcs', 'g']);
  const previous = store.getItem(shoppingKey);
  assert.throws(() => generateShoppingList([recipe('b', item(4))], () => [], {
    ...store, setItem() { throw new Error('quota'); },
  }), /quota/);
  assert.equal(store.getItem(shoppingKey), previous);
});

test('v2 only stocks checked purchases and keeps unselected lines; expiry is validated', () => {
  const store = storage();
  generateShoppingList([recipe('a', item(2), item(10, 'tomato'))], () => [], store);
  const selected = [loadShoppingList(store)[0]];
  assert.throws(() => addPurchasedToInventory([], today, store, today), /勾选/);
  assert.throws(() => addPurchasedToInventory(selected, '2026-11-14', store, today), /到期/);
  assert.deepEqual(loadInventory(store), []);
  assert.equal(addPurchasedToInventory(selected, today, store, today, () => 'added'), 1);
  assert.deepEqual(loadInventory(store), [batch('purchase-added', 2)]);
  assert.deepEqual(loadShoppingList(store).map(row => row.ingredientId), ['tomato']);
  assert.throws(() => addPurchasedToInventory(selected, today, store, today), /变化/);
});

test('v2 retries purchase after a failed list write without adding the same batch twice', () => {
  const store = storage();
  generateShoppingList([recipe('a', item(2))], () => [], store);
  const selected = loadShoppingList(store);
  const failing = {
    ...store, setItem(key, value) {
      if (key === shoppingKey && value === '[]') throw new Error('write failed');
      store.setItem(key, value);
    },
  };
  assert.throws(() => addPurchasedToInventory(selected, today, failing, today, () => 'stable'), /write failed/);
  assert.equal(addPurchasedToInventory(selected, today, store, today), 1);
  assert.deepEqual(loadInventory(store), [batch('purchase-stable', 2)]);
});

test('v2 meal deduction sorts by expiry and uses first-added order for ties', () => {
  const records = [batch('later', 3, '2026-11-20'), batch('same1', 1), batch('same2', 2),
    batch('expired', 9, '2026-11-14'), batch('zero', 0, '2026-11-14')];
  const before = structuredClone(records);
  assert.deepEqual(deductForMeal([recipe('a', item(2)), recipe('b', item(2))], records, today)
    .map(row => row.quantity), [2, 0, 0, 9, 0]);
  assert.deepEqual(records, before);
  assert.throws(() => deductForMeal([recipe('a', item(7))], records, today), /不足/);
  assert.throws(() => deductForMeal([recipe('a', item(1))], [...records, batch('bag', 1, today, 'egg', 'bag')], today), /单位/);
  assert.deepEqual(records, before);
});

test('package exposes native npm scripts and no external dependencies', async () => {
  const packageFile = JSON.parse(await readFile(new URL('../package.json', import.meta.url)));
  assert.equal(packageFile.scripts.start, 'node server.js');
  assert.equal(packageFile.scripts.test, 'node --test');
  assert.equal(packageFile.dependencies, undefined);
  assert.equal(packageFile.devDependencies, undefined);
  const root = await readdir(new URL('../', import.meta.url));
  assert.ok(root.includes('Shopping list generation& saving.c'));
});

test('W01 saved list compares identities, units and shortage quantities independent of order', () => {
  const rows = checkStock([recipe('a', item(3), item(2, 'tomato'))], []);
  const saved = [...rows].reverse();
  assert.equal(shoppingWarning([], rows), '');
  assert.match(shoppingWarning(saved, []), /上次/);
  assert.equal(shoppingWarning(saved, rows), '');
  for (const change of [{ shortage: 1 }, { unit: 'g' }, { ingredientId: 'milk' }, { unitMismatch: true }]) {
    assert.match(shoppingWarning(saved, [{ ...rows[0], ...change }, rows[1]]), /重新生成/);
  }
  assert.match(shoppingWarning(saved, rows.slice(1)), /重新生成/);
});

test('W02 Task 1 tomato example and Task 2 egg example use independent expected totals', () => {
  for (const [id, a, b, available, expected] of [['tomato', 3, 4, 2, 5], ['egg', 3, 3, 4, 2]]) {
    const store = storage();
    const dishes = [recipe('a', item(a, id)), recipe('b', item(b, id))];
    generateShoppingList(dishes, () => [item(available, id)], store);
    assert.deepEqual(loadShoppingList(store).map(r => [r.ingredientId, r.unit, r.shortage]),
      [[id, 'pcs', expected]]);
  }
});

test('W03 recipes expose coverage for all ingredients, including sufficient items', async () => {
  const [row] = await recommendRecipes([recipe('r', item(2), item(3, 'tomato'))],
    [batch('a', 3), batch('b', 5, '2026-11-14', 'tomato')], {checkStock, today, thresholdDays: 3});
  assert.deepEqual(row.stock.map(r => [r.available, r.required, r.shortage]), [[3,2,0],[0,3,3]]);
});

test('W04 equal dates keep entry order, earlier usable batches are consumed first', () => {
  const records = [batch('later', 2, '2026-11-18'), batch('a', 2), batch('b', 2)];
  assert.deepEqual(deductForMeal([recipe('r',item(3))], records, today).map(r=>r.quantity), [2,0,1]);
  assert.throws(() => deductForMeal([], records, today), /选择/);
});

test('W05 rejected storage write leaves the custom recipe available for retry', () => {
  const store = storage();
  const r = addCustomRecipe('A', [{ingredient:'鸡蛋',quantity:1,unit:'pcs'}],catalog,[],store);
  store.setItem = () => { throw new Error('quota'); };
  assert.throws(() => removeCustomRecipe(r.id,store), /quota/);
  assert.deepEqual(loadCustomRecipes(store), [r]);
});

test('W06 500 batches and 100 recipes, including expired and empty stock', async () => {
  const records = Array.from({length:500}, (_,i) => batch(String(i), i < 100 ? 0 : 1,
    i >= 400 ? '2026-11-14' : today));
  const recipes = Array.from({length:100}, (_,i)=>recipe(String(i),item(4)));
  const store = storage();
  saveInventory(records,store);
  assert.deepEqual(loadInventory(store),records);
  assert.equal((await recommendRecipes(recipes,records,{checkStock,today,thresholdDays:3})).length,100);
  const result = generateShoppingList(recipes,readStock(store),store);
  assert.deepEqual(result.rows.map(r=>[r.required,r.available,r.shortage]),[[400,300,100]]);
});

test('W07 invalid recipe fields cannot overwrite a saved shopping list', () => {
  const store = storage();
  generateShoppingList([recipe('ok', item(1))],()=>[],store);
  const old = store.getItem(shoppingKey);
  for (const invalid of [null, item(-1), item(NaN), item(1,''), item(1,'egg','')]) {
    assert.throws(()=>generateShoppingList([recipe('bad', invalid)],()=>[],store), /无法检查/);
    assert.equal(store.getItem(shoppingKey),old);
  }
});

test('W08 catalog and recipe loading report missing resources', async t => {
  t.mock.method(globalThis, 'fetch', async url => url === 'missing'
    ? new Response(null,{status:404}) : Response.json(url === 'recipes' ? presets : catalog));
  assert.deepEqual(await loadCatalog('catalog'),catalog);
  assert.deepEqual(await loadRecipes('recipes'),presets);
  assert.equal(ingredientLabel('egg',catalog),'鸡蛋');
  assert.equal(ingredientLabel('unknown',catalog),'unknown');
  for (const load of [loadCatalog,loadRecipes]) await assert.rejects(load('missing'), /404/);
});

test('W09 failed inventory deletion never signals a successful refresh', async () => {
  let refreshed = false;
  await assert.rejects(deleteInventoryRecord('a',{
    loadInventory:()=>[batch('a',1)], confirmDelete:()=>true,
    saveInventory:()=>{throw new Error('quota');},refreshInventory:()=>{refreshed=true;}
  }), /quota/);
  assert.equal(refreshed,false);
});

test('W10 Task 2 section 11.1 updates six eggs to four without accepting a negative edit', () => {
  const store = storage();
  const initial = batch('egg-batch',6,'2026-11-20');
  const fields = { ...initial, quantity:4 };
  saveInventory(saveBatch([],initial,null,()=>initial.id),store);
  saveInventory(saveBatch(loadInventory(store),fields,initial.id),store);
  assert.throws(()=>saveBatch(loadInventory(store),{...fields,quantity:-1},initial.id));
  assert.deepEqual(loadInventory(store),[fields]);
  assert.equal(getBatchStatus(loadInventory(store)[0],3,today),'normal');
});

test('W11 Task 1 section 3.4 and Task 2 sections 11.2-11.3 use two tomatoes and four eggs', async () => {
  const store = storage();
  const records = [batch('eggs',4,'2026-11-20'),batch('tomatoes',2,'2026-11-16','tomato')];
  const dishes = [recipe('A',item(3),item(2,'tomato')),recipe('B',item(3))];
  const ranked = await recommendRecipes([...dishes].reverse(),records,{checkStock,today,thresholdDays:3});
  assert.deepEqual(ranked.map(r=>r.recipe.id),['A','B']);
  assert.deepEqual(ranked[0].expiringIngredients,['tomato']);
  assert.ok(ranked.every(r=>!r.missingCount));
  const {rows} = generateShoppingList(dishes,()=>getUsableStock(records,today),store);
  assert.deepEqual(rows.map(r=>[r.ingredientId,r.required,r.available,r.shortage]),
    [['egg',6,4,2],['tomato',2,2,0]]);
  assert.deepEqual(loadShoppingList(store).map(r=>[r.ingredientId,r.shortage]),[['egg',2]]);
});
