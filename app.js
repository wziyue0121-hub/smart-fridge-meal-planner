import './inventory.js';
import {loadInventory} from './inventory-store.js';
import {getUsableStock, loadThreshold} from './expiry.js';
import {loadRecipes, recommendRecipes} from './recommendation.js';
import {checkStock, generateShoppingList} from './stock-check.js';

const byId = id => document.getElementById(id);
const name = id => ({egg:'鸡蛋', tomato:'番茄'})[id] ?? id;
const report = text => { byId('feature-status').textContent = text; };
const list = (id, values) => byId(id).replaceChildren(...values.map(value =>
  Object.assign(document.createElement('li'), {textContent:value})));
const safe = fn => async event => {
  event?.preventDefault();
  report('');
  try { await fn(); } catch (error) { report(error.message); }
};
const readStock = () => getUsableStock(loadInventory());

async function start() {
  const recipes = await loadRecipes();
  const refreshRecommendations = async () => {
    const ranked = await recommendRecipes(recipes, loadInventory(), {checkStock, thresholdDays:loadThreshold()});
    list('recipe-recommendations', ranked.map(({recipe, expiringCount, missing}) =>
      recipe.name + ' · 临期食材 ' + expiringCount + ' 种 · ' +
      (missing.length ? missing.map(r => '缺 ' + name(r.ingredientId) + ' ' + r.shortage + ' ' + r.unit).join('、') : '无需补买') +
      (checkStock([recipe], readStock()).some(row => row.unitMismatch) ? ' · 请核对单位' : '')));
  };
  const updateRecommendations = async () => {
    const message = byId('recommendation-status');
    try {
      await refreshRecommendations();
      message.textContent = '';
    } catch (error) {
      message.textContent = error.message;
    }
  };
  document.addEventListener('inventory-rendered', updateRecommendations);
  for (const recipe of recipes) {
    const label = document.createElement('label');
    const input = Object.assign(document.createElement('input'), {type:'checkbox',value:recipe.id});
    label.append(input, recipe.name);
    byId('recipe-choices').append(label);
  }
  const selected = () => {
    const ids = [...byId('recipe-choices').querySelectorAll('input:checked')].map(input => input.value);
    if (!ids.length) throw new Error('请至少选择一道菜。');
    return recipes.filter(recipe => ids.includes(recipe.id));
  };
  let checked;
  byId('recipe-choices').onchange = () => { checked = undefined; list('stock-results', []); };
  const showCheck = rows => list('stock-results', rows.map(r =>
    name(r.ingredientId) + ' (' + r.unit + ')：需要 ' + r.required + '，可用 ' + r.available +
    (r.unitMismatch ? '，请核对单位' : '，缺 ' + r.shortage)));
  const showSaved = () => list('shopping-list', JSON.parse(localStorage.getItem('smartFridge.shoppingList') ?? '[]').map(r =>
    name(r.ingredientId) + '：' + r.shortage + ' ' + r.unit));
  byId('check-stock').onclick = safe(() => {
    checked = checkStock(selected(), readStock());
    showCheck(checked);
  });
  byId('generate-list').onclick = safe(() => {
    const {status, rows} = generateShoppingList(selected(), readStock, localStorage);
    showCheck(rows);
    const changed = checked && JSON.stringify(checked) !== JSON.stringify(rows);
    checked = rows;
    showSaved();
    report((changed ? '库存已变化，已重新计算。' : '') +
      ({saved:'购物清单已保存。', covered:'库存足够，无需购买。', 'unit-mismatch':'请先核对库存单位。'})[status]);
  });
  showSaved();
  await updateRecommendations();
}
safe(start)();
