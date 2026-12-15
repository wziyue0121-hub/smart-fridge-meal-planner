import { getStorage } from './storage.js';
import { initInventory, renderInventory, resetForm } from './inventory.js';
import { inventoryKey, loadInventory, saveInventory } from './inventory-store.js';
import { demoInventory } from './inventory-records.js';
import { ingredientLabel, loadCatalog, resolveIngredient, unitLabel } from './ingredients.js';
import { getUsableStock, loadThreshold, thresholdKey } from './expiry.js';
import { filterRecommendations, loadRecipes, recommendRecipes } from './recommendation.js';
import {
  shoppingWarning, checkStock, clearShoppingList, formatShoppingList, generateShoppingList, loadShoppingList, shoppingKey,
} from './stock-check.js';
import { addCustomRecipe, customRecipeKey, loadCustomRecipes, removeCustomRecipe } from './custom-recipes.js';
import { addPurchasedToInventory, deductForMeal } from './quick-actions.js';

const byId = id => document.getElementById(id);
const setStatus = (id, text) => { byId(id).textContent = text; };
const listItem = text => Object.assign(document.createElement('li'), { textContent: text });
const safe = (action, status = 'feature-status') => async event => {
  event?.preventDefault();
  setStatus(status, '');
  try {
    await action();
  } catch (error) {
    setStatus(status, error.message);
  }
};

function initIngredientPicker() {
  const input = byId('ingredient');
  const toggle = byId('ingredient-toggle');
  const menu = byId('ingredient-menu');
  const picker = input.parentElement;
  let active = -1;
  function close() {
    active = -1;
    menu.hidden = true;
    input.removeAttribute('aria-activedescendant');
    for (const el of [input, toggle]) el.setAttribute('aria-expanded', 'false');
  }
  function choose(label) {
    input.value = label;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    close();
    input.focus({preventScroll:true});
  }
  function open(query = '') {
    close();
    menu.replaceChildren();
    for (const entry of byId('ingredient-options').options) {
      if (!entry.value.toLowerCase().includes(query.trim().toLowerCase())) continue;
      const option = document.createElement('div');
      option.id = 'food-option-' + menu.childElementCount;
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      option.textContent = entry.value;
      option.onclick = () => choose(entry.value);
      menu.append(option);
    }
    if (!menu.childElementCount) return;
    menu.hidden = false;
    menu.scrollTop = 0;
    for (const el of [input, toggle]) el.setAttribute('aria-expanded', 'true');
  }
  toggle.onclick = () => {
    if (!menu.hidden) return close();
    input.focus({preventScroll:true});
    open();
  };
  input.onclick = () => open();
  input.oninput = () => open(input.value);
  input.onkeydown = event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') return close();
    if (event.key === 'Enter' && active >= 0) {
      event.preventDefault();
      return choose(menu.children[active].textContent);
    }
    if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
    event.preventDefault();
    if (menu.hidden) open();
    const size = menu.childElementCount;
    if (!size) return;
    menu.children[active]?.setAttribute('aria-selected', 'false');
    active = event.key === 'ArrowDown' ? (active + 1) % size : active <= 0 ? size - 1 : active - 1;
    const current = menu.children[active];
    current.setAttribute('aria-selected', 'true');
    input.setAttribute('aria-activedescendant', current.id);
    current.scrollIntoView({block:'nearest'});
  };
  menu.onmousedown = event => event.preventDefault();
  picker.onfocusout = event => {
    if (!picker.contains(event.relatedTarget)) close();
  };
  document.addEventListener('pointerdown', event => {
    if (!picker.contains(event.target)) close();
  });
  input.form.addEventListener('reset', close);
}

async function start() {
  const [catalog, presets] = await Promise.all([loadCatalog(), loadRecipes()]);
  const name = id => ingredientLabel(id, catalog);
  const unit = code => unitLabel(code, catalog);
  const format = items => formatShoppingList(items, name, unit);
  const readStock = () => getUsableStock(loadInventory());
  const allRecipes = () => [...presets, ...loadCustomRecipes()];
  const choices = byId('recipe-choices');
  const shoppingList = byId('shopping-list');
  const dialog = byId('custom-recipe-dialog');
  const recipeForm = byId('custom-recipe-form');
  const customRows = byId('custom-recipe-ingredients');
  let displayedShopping = [];
  let lastCheck;
  let checkUpdated = false;
  let recommendationRequest = 0;

  function knownIngredientIds() {
    return [...new Set([
      ...loadInventory().map(record => record.ingredientId),
      ...allRecipes().flatMap(recipe => recipe.ingredients.map(item => item.ingredientId)),
    ])];
  }

  function updateSuggestions() {
    const labels = new Set([...catalog.ingredients.map(item => item.name), ...knownIngredientIds().map(name)]);
    byId('ingredient-options').replaceChildren(...Array.from(labels, label => new Option(label, label)));
  }

  const selectedIds = () => new Set([...choices.querySelectorAll('input:checked')].map(input => input.value));
  function selectedRecipes() {
    const ids = selectedIds();
    const recipes = allRecipes().filter(recipe => ids.has(recipe.id));
    if (!recipes.length) throw new Error('请至少选择一道菜。');
    return recipes;
  }

  function renderChoices(keepSelection = true) {
    const ids = keepSelection ? selectedIds() : new Set();
    choices.replaceChildren(Object.assign(document.createElement('legend'), { textContent: '选择菜谱' }));
    for (const recipe of allRecipes()) {
      const label = document.createElement('label');
      const input = Object.assign(document.createElement('input'), {
        type: 'checkbox', value: recipe.id, checked: ids.has(recipe.id),
      });
      label.append(input, ' ' + recipe.name);
      choices.append(label);
    }
  }

  async function updateRecommendations() {
    const request = ++recommendationRequest;
    try {
      const ranked = await recommendRecipes(allRecipes(), loadInventory(), {
        checkStock, thresholdDays: loadThreshold(),
      });
      if (request !== recommendationRequest) return;
      const selected = selectedIds();
      const visible = filterRecommendations(ranked, byId('ready-only').checked);
      const items = visible.map(({ recipe, stock, expiringIngredients, missing, unitConflicts }) => {
        const title = document.createElement('strong');
        title.textContent = recipe.name;
        const item = listItem('');
        const details = missing.length
          ? missing.map(row => '缺 ' + name(row.ingredientId) + ' ' + row.shortage + ' ' + unit(row.unit)).join('、')
          : '无需补买';
        const summary = unitConflicts.length
          ? '请核对单位：' + [...new Set(unitConflicts.map(row => name(row.ingredientId)))].join('、')
          : details;
        const detail = document.createElement('span');
        detail.textContent = summary;
        item.className = unitConflicts.length ? 'conflict' : missing.length ? 'missing' : 'ready';
        const head = document.createElement('div');
        head.className = 'rec-head';
        const info = document.createElement('div');
        const coverage = document.createElement('small');
        coverage.className = 'coverage';
        coverage.textContent = '可用 / 需要：' + stock.map(row =>
          name(row.ingredientId) + ' ' + row.available + '/' + row.required + ' ' + unit(row.unit)
        ).join('、');
        info.append(title, detail, coverage);
        const actions = document.createElement('div');
        actions.className = 'rec-actions';
        const isPicked = selected.has(recipe.id);
        const pickBtn = Object.assign(document.createElement('button'), {
          type: 'button',
          className: isPicked ? 'pill-button is-picked' : 'pill-button',
          textContent: isPicked ? '已选备餐' : '加入备餐',
        });
        pickBtn.onclick = () => {
          const box = choices.querySelector(`input[value="${CSS.escape(recipe.id)}"]`);
          if (!box) return;
          box.checked = !box.checked;
          choices.dispatchEvent(new Event('change'));
        };
        actions.append(pickBtn);
        if (recipe.id.startsWith('custom-')) {
          const delBtn = Object.assign(document.createElement('button'), {
            type: 'button',
            className: 'pill-button delete-button',
            textContent: '删除',
          });
          delBtn.onclick = safe(() => {
            if (!confirm(`确定删除自定义菜谱“${recipe.name}”吗？`)) return;
            const wasSelected = selectedIds().has(recipe.id);
            removeCustomRecipe(recipe.id);
            renderChoices();
            updateSuggestions();
            if (wasSelected) choices.dispatchEvent(new Event('change'));
            else updateRecommendations();
          }, 'recommendation-status');
          actions.append(delBtn);
        }
        head.append(info, actions);
        item.append(head);
        if (expiringIngredients.length) {
          const tags = document.createElement('div');
          tags.className = 'rec-tags';
          for (const id of expiringIngredients) {
            const tag = document.createElement('span');
            tag.className = 'expiry-tag';
            tag.textContent = '临期 · ' + name(id);
            tags.append(tag);
          }
          item.append(tags);
        }
        return item;
      });
      byId('recipe-recommendations').replaceChildren(...items);
      setStatus('recommendation-status', items.length ? '' : '没有符合筛选条件的菜谱。');
    } catch (error) {
      if (request === recommendationRequest) setStatus('recommendation-status', error.message);
    }
  }

  function showCheck(rows) {
    const groups = [
      ['库存足够', 'stock-group-ok', rows.filter(row => !row.unitMismatch && !row.shortage)],
      ['库存不足', 'stock-group-short', rows.filter(row => !row.unitMismatch && row.shortage > 0)],
      ['需人工核对单位', 'stock-group-conflict', rows.filter(row => row.unitMismatch)],
    ];
    const results = byId('stock-results');
    results.replaceChildren();
    for (const [title, cls, items] of groups) {
      if (!items.length) continue;
      const box = document.createElement('div');
      box.className = `stock-group ${cls}`;
      const heading = Object.assign(document.createElement('h3'), { textContent: title });
      const list = document.createElement('ul');
      list.append(...items.map(row => listItem(
        name(row.ingredientId) + '（' + unit(row.unit) + '）：需要 ' + row.required +
        '，可用 ' + row.available + '，缺 ' + row.shortage
      )));
      box.append(heading, list);
      results.append(box);
    }
  }

  // A saved list is a snapshot. Never silently replace a user's shopping list.
  function refreshPlan() {
    const ids = selectedIds();
    const rows = ids.size ? checkStock(selectedRecipes(), readStock()) : [];
    if (lastCheck) {
      if (JSON.stringify(rows) !== JSON.stringify(lastCheck)) {
        checkUpdated = true;
        setStatus('feature-status', '已按当前库存更新检查结果。');
      }
      lastCheck = rows.length ? rows : undefined;
      showCheck(rows);
    }
    const warning = byId('shopping-warning');
    warning.textContent = displayedShopping.length
      ? shoppingWarning(displayedShopping, rows) : '';
  }

  function syncToggleAllShopping() {
    const toggle = byId('toggle-all-shopping');
    const boxes = [...shoppingList.querySelectorAll('input[type="checkbox"]')];
    toggle.hidden = !boxes.length;
    if (!boxes.length) return;
    const allChecked = boxes.every(box => box.checked);
    toggle.textContent = allChecked ? '取消全选' : '全选';
  }

  function showShopping(emptyMessage = '当前没有购物清单。') {
    displayedShopping = loadShoppingList();
    shoppingList.replaceChildren(...displayedShopping.map((row, index) => {
      const item = listItem('');
      const label = document.createElement('label');
      label.className = 'inline-choice';
      const input = Object.assign(document.createElement('input'), {
        type: 'checkbox', value: String(index),
      });
      input.onchange = syncToggleAllShopping;
      label.append(input, ' ' + format([row]));
      item.append(label);
      return item;
    }));
    byId('shopping-empty').hidden = displayedShopping.length > 0;
    setStatus('shopping-empty', emptyMessage);
    for (const id of ['copy-shopping', 'clear-shopping', 'add-purchased']) {
      byId(id).disabled = !displayedShopping.length;
    }
    syncToggleAllShopping();
    refreshPlan();
  }

  function addRecipeRow() {
    const row = document.createElement('div');
    row.className = 'recipe-ingredient-row';
    const ingredient = Object.assign(document.createElement('input'), {
      name: 'ingredient', required: true, maxLength: 60,
    });
    ingredient.setAttribute('list', 'ingredient-options');
    const quantity = Object.assign(document.createElement('input'), {
      name: 'quantity', type: 'number', step: 'any', min: '0', required: true,
    });
    const units = Object.assign(document.createElement('select'), { name: 'unit' });
    units.replaceChildren(...Object.entries(catalog.units).map(([id, label]) => new Option(label, id)));
    ingredient.onchange = () => {
      const id = resolveIngredient(ingredient.value, catalog, knownIngredientIds());
      const preset = catalog.ingredients.find(item => item.id === id);
      if (preset) units.value = preset.unit;
    };
    for (const [title, input] of [['食材', ingredient], ['用量', quantity], ['单位', units]]) {
      const label = document.createElement('label');
      label.append(title, input);
      row.append(label);
    }
    const remove = Object.assign(document.createElement('button'), {
      type: 'button', className: 'secondary-button', textContent: '移除',
    });
    remove.onclick = () => { row.remove(); };
    row.append(remove);
    customRows.append(row);
    return ingredient;
  }

  byId('open-custom-recipe').onclick = () => {
    recipeForm.reset();
    customRows.replaceChildren();
    setStatus('custom-recipe-status', '');
    addRecipeRow();
    dialog.showModal();
  };
  byId('add-recipe-ingredient').onclick = () => addRecipeRow().focus();
  byId('close-custom-recipe').onclick = () => dialog.close();
  byId('open-legal').onclick = () => byId('legal-dialog').showModal();
  byId('close-legal').onclick = () => byId('legal-dialog').close();
  recipeForm.onsubmit = safe(() => {
    const rows = [...customRows.children].map(row => ({
      ingredient: row.querySelector('[name=ingredient]').value,
      quantity: row.querySelector('[name=quantity]').valueAsNumber,
      unit: row.querySelector('[name=unit]').value,
    }));
    addCustomRecipe(byId('custom-recipe-name').value, rows, catalog, knownIngredientIds());
    dialog.close();
    renderChoices();
    updateSuggestions();
    return updateRecommendations();
  }, 'custom-recipe-status');

  byId('ready-only').onchange = updateRecommendations;
  choices.onchange = () => {
    checkUpdated = false;
    lastCheck = undefined;
    showCheck([]);
    setStatus('feature-status', '');
    refreshPlan();
    updateRecommendations();
  };
  byId('toggle-all-shopping').onclick = () => {
    const boxes = [...shoppingList.querySelectorAll('input[type="checkbox"]')];
    const target = !boxes.every(box => box.checked);
    for (const box of boxes) box.checked = target;
    syncToggleAllShopping();
  };
  byId('check-stock').onclick = safe(() => {
    checkUpdated = false;
    lastCheck = checkStock(selectedRecipes(), readStock());
    showCheck(lastCheck);
  });
  byId('generate-list').onclick = safe(() => {
    const { status, rows } = generateShoppingList(selectedRecipes(), readStock);
    const changed = checkUpdated || (lastCheck && JSON.stringify(lastCheck) !== JSON.stringify(rows));
    checkUpdated = false;
    lastCheck = rows;
    const messages = {
      saved: '购物清单已保存。',
      covered: '库存足够，无需购买。',
      'unit-mismatch': '单位冲突，请人工核对后再生成清单。',
    };
    showCheck(rows);
    showShopping(status === 'saved' ? undefined : messages[status]);
    setStatus('feature-status', (changed ? '库存已变化，已重新计算。' : '') + messages[status]);
  });
  byId('clear-shopping').onclick = safe(() => {
    clearShoppingList();
    showShopping();
    setStatus('feature-status', '购物清单已清空。');
  });
  byId('copy-shopping').onclick = safe(async () => {
    const value = format(loadShoppingList());
    if (!value) throw new Error('当前没有可复制的购物清单。');
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
    else {
      const field = Object.assign(document.createElement('textarea'), { value, readOnly: true });
      document.body.append(field);
      field.select();
      try {
        if (!document.execCommand('copy')) throw new Error('复制失败，请手动复制清单。');
      } finally {
        field.remove();
      }
    }
    setStatus('feature-status', '已复制购物清单。');
  });

  byId('add-purchased').onclick = safe(() => {
    const selection = [...shoppingList.querySelectorAll('input:checked')]
      .map(input => displayedShopping[Number(input.value)]);
    const added = addPurchasedToInventory(selection, byId('purchase-expiry').value);
    showShopping();
    renderInventory();
    setStatus('quick-status', '已入库 ' + added + ' 项，清单已更新。');
  }, 'quick-status');

  byId('cook-meal').onclick = safe(() => {
    const recipes = selectedRecipes();
    if (!confirm('确认制作：' + recipes.map(recipe => recipe.name).join('、') + '？库存将按到期日优先扣减。')) return;
    saveInventory(deductForMeal(recipes, loadInventory()));
    lastCheck = checkStock(recipes, readStock());
    renderInventory();
    setStatus('quick-status', '已按到期优先顺序扣减库存。');
  }, 'quick-status');

  function resetView() {
    resetForm();
    recipeForm.reset();
    customRows.replaceChildren();
    for (const id of ['inventory-search', 'purchase-expiry']) byId(id).value = '';
    byId('inventory-filter').value = 'all';
    byId('inventory-sort').value = 'expiry';
    byId('ready-only').checked = false;
    checkUpdated = false;
    lastCheck = undefined;
    showCheck([]);
    showShopping();
    renderChoices(false);
    for (const id of ['feature-status', 'inventory-message', 'quick-status', 'threshold-message']) {
      setStatus(id, '');
    }
    byId('threshold-days').value = loadThreshold();
    renderInventory();
  }

  byId('load-demo').onclick = safe(() => {
    if (!confirm('载入演示数据会替换当前库存并清空购物清单，继续吗？')) return;
    saveInventory(demoInventory());
    clearShoppingList();
    resetView();
    setStatus('demo-status', '演示数据已载入。');
  }, 'demo-status');
  byId('clear-data').onclick = safe(() => {
    if (!confirm('确定清空库存、购物清单、自定义菜谱与临期设置？')) return;
    getStorage().removeItem(inventoryKey);
    clearShoppingList();
    getStorage().removeItem(customRecipeKey);
    getStorage().removeItem(thresholdKey);
    resetView();
    setStatus('demo-status', '数据已清空。');
  }, 'demo-status');

  document.addEventListener('inventory-rendered', () => {
    refreshPlan();
    updateSuggestions();
    updateRecommendations();
  });
  window.addEventListener('storage', event => {
    if ([null, customRecipeKey].includes(event.key)) renderChoices();
    if ([null, shoppingKey].includes(event.key)) showShopping();
    if ([null, inventoryKey, thresholdKey, customRecipeKey].includes(event.key)) {
      byId('threshold-days').value = loadThreshold();
      setStatus('feature-status', '');
      renderInventory();
    }
  });
  renderChoices();
  showShopping();
  initInventory(catalog);
  initIngredientPicker();
}

safe(start, 'demo-status')();
