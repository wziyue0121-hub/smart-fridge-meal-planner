(() => {
  var __create = Object.create;
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __getProtoOf = Object.getPrototypeOf;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __commonJS = (cb, mod) => function __require() {
    return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
    // If the importer is in node compatibility mode or this is not an ESM
    // file that has been converted to a CommonJS file using a Babel-
    // compatible transform (i.e. "__esModule" has not been set), then set
    // "default" to the CommonJS "module.exports" for node compatibility.
    isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
    mod
  ));

  // ingredients.json
  var require_ingredients = __commonJS({
    "ingredients.json"(exports, module) {
      module.exports = {
        units: { pcs: "个", g: "g", ml: "ml", bag: "袋", bottle: "瓶", box: "盒" },
        ingredients: [
          { id: "egg", name: "鸡蛋", unit: "pcs" },
          { id: "tomato", name: "番茄", unit: "pcs" },
          { id: "chicken", name: "鸡胸肉", unit: "g" },
          { id: "pork", name: "猪肉", unit: "g" },
          { id: "carrot", name: "胡萝卜", unit: "g" },
          { id: "broccoli", name: "西兰花", unit: "g" },
          { id: "potato", name: "土豆", unit: "g" },
          { id: "spinach", name: "菠菜", unit: "g" },
          { id: "tofu", name: "豆腐", unit: "g" },
          { id: "milk", name: "牛奶", unit: "ml" },
          { id: "rice", name: "米饭", unit: "g" },
          { id: "noodles", name: "面条", unit: "bag" }
        ]
      };
    }
  });

  // recipes.json
  var require_recipes = __commonJS({
    "recipes.json"(exports, module) {
      module.exports = [
        { id: "recipe-a", name: "番茄炒蛋", ingredients: [{ ingredientId: "egg", unit: "pcs", quantity: 3 }, { ingredientId: "tomato", unit: "pcs", quantity: 1 }] },
        { id: "recipe-b", name: "蒸蛋", ingredients: [{ ingredientId: "egg", unit: "pcs", quantity: 3 }] },
        { id: "recipe-c", name: "西兰花炒鸡胸肉", ingredients: [{ ingredientId: "broccoli", unit: "g", quantity: 180 }, { ingredientId: "chicken", unit: "g", quantity: 200 }] },
        { id: "recipe-d", name: "胡萝卜炒肉", ingredients: [{ ingredientId: "carrot", unit: "g", quantity: 150 }, { ingredientId: "pork", unit: "g", quantity: 200 }] },
        { id: "recipe-e", name: "番茄豆腐汤", ingredients: [{ ingredientId: "tomato", unit: "pcs", quantity: 2 }, { ingredientId: "tofu", unit: "g", quantity: 200 }] },
        { id: "recipe-f", name: "牛奶土豆泥", ingredients: [{ ingredientId: "potato", unit: "g", quantity: 250 }, { ingredientId: "milk", unit: "ml", quantity: 60 }] },
        { id: "recipe-g", name: "菠菜炒蛋", ingredients: [{ ingredientId: "spinach", unit: "g", quantity: 150 }, { ingredientId: "egg", unit: "pcs", quantity: 2 }] },
        { id: "recipe-h", name: "胡萝卜蛋炒饭", ingredients: [{ ingredientId: "rice", unit: "g", quantity: 250 }, { ingredientId: "egg", unit: "pcs", quantity: 2 }, { ingredientId: "carrot", unit: "g", quantity: 80 }] },
        { id: "recipe-i", name: "番茄鸡蛋面", ingredients: [{ ingredientId: "tomato", unit: "pcs", quantity: 2 }, { ingredientId: "egg", unit: "pcs", quantity: 1 }, { ingredientId: "noodles", unit: "bag", quantity: 1 }] },
        { id: "recipe-j", name: "鸡肉土豆焖饭", ingredients: [{ ingredientId: "chicken", unit: "g", quantity: 180 }, { ingredientId: "potato", unit: "g", quantity: 120 }, { ingredientId: "rice", unit: "g", quantity: 200 }] }
      ];
    }
  });

  // storage.js
  var accountStorage;
  function getStorage() {
    return accountStorage ?? globalThis.localStorage;
  }

  // ingredients.js
  async function loadCatalog(url = new URL("./ingredients.json", document.baseURI)) {
    if (true) {
      return (await Promise.resolve().then(() => __toESM(require_ingredients(), 1))).default;
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error("食材配置读取失败：" + response.status);
    return response.json();
  }
  function ingredientKey(value) {
    return value.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
  }
  function resolveIngredient(value, catalog2, existingIds = []) {
    const key = ingredientKey(value);
    if (!key) return "";
    const preset = catalog2.ingredients.find(({ id, name }) => ingredientKey(id) === key || ingredientKey(name) === key);
    return preset?.id ?? existingIds.find((id) => ingredientKey(id) === key) ?? key;
  }
  function ingredientLabel(id, catalog2) {
    return catalog2.ingredients.find((ingredient) => ingredient.id === id)?.name ?? id;
  }
  function unitLabel(unit, catalog2) {
    return Object.hasOwn(catalog2.units, unit) ? catalog2.units[unit] : unit;
  }

  // expiry.js
  var thresholdKey = "smartFridge.expiryThresholdDays";
  var defaultThreshold = 3;
  function validateThreshold(days) {
    if (!Number.isInteger(days) || days < 0 || days > 30)
      throw new RangeError("临期阈值必须是 0–30 的整数");
  }
  function loadThreshold(storage = getStorage()) {
    const raw = storage.getItem(thresholdKey);
    const days = raw === null ? defaultThreshold : Number(raw);
    return /^\d+$/.test(raw ?? "") && Number.isInteger(days) && days <= 30 ? days : defaultThreshold;
  }
  function saveThreshold(days, storage = getStorage()) {
    validateThreshold(days);
    storage.setItem(thresholdKey, String(days));
  }
  function dayNumber(value) {
    if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
      throw new RangeError("到期日期必须为 YYYY-MM-DD");
    const date = /* @__PURE__ */ new Date(value + "T00:00:00Z");
    if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== value)
      throw new RangeError("无效日期");
    return +date / 864e5;
  }
  function localToday(date = /* @__PURE__ */ new Date()) {
    return [date.getFullYear(), date.getMonth() + 1, date.getDate()].map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0")).join("-");
  }
  function isValidDate(value) {
    try {
      dayNumber(value);
      return true;
    } catch {
      return false;
    }
  }
  function getExpiryStatus(expiryDate, thresholdDays = defaultThreshold, today = localToday()) {
    validateThreshold(thresholdDays);
    const remaining = dayNumber(expiryDate) - dayNumber(today);
    return remaining < 0 ? "expired" : remaining <= thresholdDays ? "expiring" : "normal";
  }
  function getBatchStatus(record, thresholdDays = defaultThreshold, today = localToday()) {
    return record.quantity === 0 ? "depleted" : getExpiryStatus(record.expiryDate, thresholdDays, today);
  }
  function isUsableBatch(record, today = localToday()) {
    return Number.isFinite(record.quantity) && record.quantity > 0 && getBatchStatus(record, 0, today) !== "expired";
  }
  function normalizeQuantity(value) {
    return Number(value.toPrecision(15));
  }
  function getUsableStock(records, today = localToday()) {
    const totals = /* @__PURE__ */ new Map();
    for (const record of records) {
      if (!isUsableBatch(record, today)) continue;
      const { ingredientId, unit, quantity } = record;
      const key = JSON.stringify([ingredientId, unit]);
      const previous = totals.get(key)?.quantity ?? 0;
      totals.set(key, { ingredientId, unit, quantity: normalizeQuantity(previous + quantity) });
    }
    return [...totals.values()];
  }

  // inventory-records.js
  function saveBatch(records, fields, editingId2 = null, makeId = () => crypto.randomUUID()) {
    const { ingredientId, quantity, unit, expiryDate } = fields;
    if (!ingredientId?.trim() || !unit?.trim() || !Number.isFinite(quantity) || quantity < 0 || !isValidDate(expiryDate)) {
      throw new Error("请填写食材、单位、非负数量和有效的到期日期。");
    }
    if (editingId2 === null) return [...records, { id: makeId(), ...fields }];
    if (!records.some((record) => record.id === editingId2)) {
      throw new Error("该记录已被删除，请取消编辑。");
    }
    return records.map((record) => record.id === editingId2 ? { ...record, ...fields } : record);
  }
  function removeDepleted(records) {
    return records.filter((record) => record.quantity !== 0);
  }
  function demoInventory(date = /* @__PURE__ */ new Date(), makeId = () => crypto.randomUUID()) {
    const examples = [
      ["egg", 6, "pcs", 0],
      ["tomato", 3, "pcs", 2],
      ["milk", 300, "ml", 5],
      ["carrot", 120, "g", 7],
      ["spinach", 100, "g", -1],
      ["noodles", 0, "bag", -1]
    ];
    return examples.map(([ingredientId, quantity, unit, days]) => {
      const expiry = new Date(date);
      expiry.setDate(expiry.getDate() + days);
      return { id: makeId(), ingredientId, quantity, unit, expiryDate: localToday(expiry) };
    });
  }

  // delete-inventory.js
  async function deleteInventoryRecord(id, {
    loadInventory: loadInventory2,
    saveInventory: saveInventory2,
    refreshInventory: refreshInventory2,
    confirmDelete = () => globalThis.confirm("确定删除这条库存记录吗？")
  }) {
    const selected = (await loadInventory2()).find((record) => record.id === id);
    if (!selected) return { status: "not-found" };
    if (!await confirmDelete(selected)) return { status: "cancelled" };
    const current = await loadInventory2();
    const index = current.findIndex((record) => record.id === id);
    if (index === -1) return { status: "not-found" };
    const next = current.slice();
    next.splice(index, 1);
    await saveInventory2(next);
    await refreshInventory2();
    return { status: "deleted" };
  }

  // inventory-store.js
  var inventoryKey = "smart-fridge.inventory";
  function readStoredArray(key, storage = getStorage()) {
    const saved = storage.getItem(key);
    try {
      const records = JSON.parse(saved);
      return Array.isArray(records) ? records : [];
    } catch {
      return [];
    }
  }
  function loadInventory(storage = getStorage()) {
    return readStoredArray(inventoryKey, storage).filter((record) => record && typeof record.id === "string" && record.id && typeof record.ingredientId === "string" && record.ingredientId.trim() && typeof record.unit === "string" && record.unit.trim() && Number.isFinite(record.quantity) && record.quantity >= 0 && isValidDate(record.expiryDate));
  }
  function saveInventory(records, storage = getStorage()) {
    storage.setItem(inventoryKey, JSON.stringify(records));
  }

  // inventory.js
  var form = document.querySelector("#add-ingredient-form");
  var message = document.querySelector("#inventory-message");
  var list = document.querySelector("#inventory-list");
  var emptyMessage = document.querySelector("#empty-inventory");
  var emptyTitle = document.querySelector("#empty-title");
  var emptyDescription = document.querySelector("#empty-description");
  var emptyAdd = document.querySelector("#empty-add");
  var clearFilters = document.querySelector("#clear-filters");
  var searchInput = document.querySelector("#inventory-search");
  var statusFilter = document.querySelector("#inventory-filter");
  var sortInput = document.querySelector("#inventory-sort");
  var inventoryCount = document.querySelector("#inventory-count");
  var totalCount = document.querySelector("#count-total");
  var expiringCount = document.querySelector("#count-expiring");
  var expiredCount = document.querySelector("#count-expired");
  var thresholdForm = document.querySelector("#threshold-form");
  var thresholdInput = document.querySelector("#threshold-days");
  var thresholdMessage = document.querySelector("#threshold-message");
  var formTitle = document.querySelector("#form-title");
  var saveButton = document.querySelector("#save-ingredient");
  var cancelButton = document.querySelector("#cancel-edit");
  var ingredientInput = form.elements.namedItem("ingredientId");
  var quantityInput = form.elements.namedItem("quantity");
  var expiryInput = form.elements.namedItem("expiryDate");
  var unitInput = form.elements.namedItem("unit");
  var clearDepleted = document.querySelector("#clear-depleted");
  var catalog;
  var statusNames = {
    normal: "正常",
    expiring: "临期",
    expired: "已过期",
    depleted: "已耗尽"
  };
  var editingId = null;
  function resetForm() {
    editingId = null;
    form.reset();
    unitInput.replaceChildren(...Object.entries(catalog.units).map(([unit, label]) => new Option(label, unit)));
    formTitle.textContent = "新增食材";
    saveButton.textContent = "新增食材";
    cancelButton.hidden = true;
    updateEditingHighlight();
  }
  function startEditing(id) {
    try {
      const record = loadInventory().find((item) => item.id === id);
      if (!record) {
        message.textContent = "这条记录已不存在，请刷新库存。";
        return;
      }
      editingId = record.id;
      ingredientInput.value = ingredientLabel(record.ingredientId, catalog);
      if (!Array.from(unitInput.options).some((option) => option.value === record.unit)) {
        unitInput.add(new Option(unitLabel(record.unit, catalog), record.unit));
      }
      unitInput.value = record.unit;
      quantityInput.value = record.quantity;
      expiryInput.value = record.expiryDate;
      formTitle.textContent = "编辑食材";
      saveButton.textContent = "保存修改";
      cancelButton.hidden = false;
      message.textContent = "正在编辑选中的库存批次。";
      updateEditingHighlight();
      quantityInput.focus();
      form.scrollIntoView({ behavior: "smooth", block: "center" });
    } catch (error) {
      message.textContent = `无法打开编辑表单：${error.message}`;
    }
  }
  function updateEditingHighlight() {
    for (const item of list.children) {
      item.dataset.editing = String(item.dataset.id === editingId);
    }
  }
  function renderInventory() {
    const records = loadInventory();
    const thresholdDays = loadThreshold();
    const today = localToday();
    const query = searchInput.value.trim().toLowerCase();
    const selectedStatus = statusFilter.value;
    const batches = records.map((record) => ({
      record,
      name: ingredientLabel(record.ingredientId, catalog),
      status: getBatchStatus(record, thresholdDays, today)
    }));
    totalCount.textContent = batches.length;
    clearDepleted.disabled = !batches.some((batch) => batch.status === "depleted");
    expiringCount.textContent = batches.filter((batch) => batch.status === "expiring").length;
    expiredCount.textContent = batches.filter((batch) => batch.status === "expired").length;
    const visibleBatches = batches.filter(({ record, name, status }) => {
      const matchesSearch = name.toLowerCase().includes(query) || record.ingredientId.toLowerCase().includes(query);
      return matchesSearch && (selectedStatus === "all" || status === selectedStatus);
    });
    if (sortInput.value === "expiry") {
      visibleBatches.sort((left, right) => left.record.expiryDate.localeCompare(right.record.expiryDate));
    }
    inventoryCount.textContent = `显示 ${visibleBatches.length} / ${batches.length} 个批次`;
    list.replaceChildren();
    emptyMessage.hidden = visibleBatches.length > 0;
    const hasStock = batches.length > 0;
    emptyTitle.textContent = hasStock ? "没有符合条件的食材" : "冰箱里还没有食材";
    emptyDescription.textContent = hasStock ? "试试其他关键词，或清除筛选。" : "新增一条记录，就能在这里查看到期日期和状态。";
    emptyAdd.hidden = hasStock;
    clearFilters.hidden = !hasStock;
    for (const { record, name, status } of visibleBatches) {
      const item = document.createElement("li");
      item.dataset.id = record.id;
      const unit = unitLabel(record.unit, catalog);
      const summary = document.createElement("div");
      const title = document.createElement("strong");
      title.className = "item-name";
      title.textContent = name;
      const details = document.createElement("span");
      details.className = "item-details";
      details.textContent = `${record.quantity} ${unit} · ${record.expiryDate} 到期`;
      summary.append(title, details);
      const badge = document.createElement("span");
      badge.className = `status status-${status}`;
      badge.textContent = statusNames[status];
      const editButton = document.createElement("button");
      editButton.type = "button";
      editButton.className = "edit-button";
      editButton.textContent = status === "depleted" ? "编辑补货" : "编辑";
      editButton.setAttribute("aria-label", `编辑${name}，${record.expiryDate}到期的批次`);
      editButton.addEventListener("click", () => startEditing(record.id));
      const deleteButton = document.createElement("button");
      deleteButton.type = "button";
      deleteButton.className = "secondary-button";
      deleteButton.textContent = "删除";
      deleteButton.setAttribute("aria-label", `删除${name}，${record.expiryDate}到期的批次`);
      deleteButton.addEventListener("click", async () => {
        try {
          const result = await deleteInventoryRecord(record.id, {
            loadInventory,
            saveInventory,
            refreshInventory: renderInventory
          });
          if (result.status === "deleted") {
            if (editingId === record.id) resetForm();
            message.textContent = "记录已删除。";
          } else if (result.status === "not-found") {
            message.textContent = "该记录已不存在。";
            refreshInventory();
          }
        } catch (error) {
          message.textContent = `删除失败：${error.message}`;
        }
      });
      const actions = document.createElement("div");
      actions.className = "form-actions";
      actions.append(editButton, deleteButton);
      item.append(summary, badge, actions);
      list.appendChild(item);
    }
    updateEditingHighlight();
    document.dispatchEvent(new Event("inventory-rendered"));
  }
  function refreshAfterSave() {
    try {
      renderInventory();
    } catch (error) {
      message.textContent = `数据已保存，但列表刷新失败：${error.message}`;
    }
  }
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!form.reportValidity()) {
      return;
    }
    const isEditing = editingId !== null;
    try {
      const records = loadInventory();
      const current = records.find((record) => record.id === editingId);
      const ingredientId = current && ingredientInput.value === ingredientLabel(current.ingredientId, catalog) ? current.ingredientId : resolveIngredient(ingredientInput.value, catalog, records.map((record) => record.ingredientId));
      const next = saveBatch(records, {
        ingredientId,
        quantity: quantityInput.valueAsNumber,
        unit: unitInput.value,
        expiryDate: expiryInput.value
      }, editingId);
      saveInventory(next);
    } catch (error) {
      message.textContent = `保存失败：${error.message}`;
      return;
    }
    resetForm();
    message.textContent = isEditing ? "修改已保存。" : "食材已新增。";
    refreshAfterSave();
  });
  cancelButton.addEventListener("click", () => {
    resetForm();
    message.textContent = "已取消编辑。";
  });
  function refreshInventory() {
    try {
      renderInventory();
    } catch (error) {
      message.textContent = `库存读取失败：${error.message}`;
    }
  }
  searchInput.addEventListener("input", refreshInventory);
  statusFilter.addEventListener("change", refreshInventory);
  sortInput.addEventListener("change", refreshInventory);
  clearFilters.addEventListener("click", () => {
    searchInput.value = "";
    statusFilter.value = "all";
    refreshInventory();
    searchInput.focus();
  });
  thresholdForm.addEventListener("submit", (event) => {
    event.preventDefault();
    try {
      saveThreshold(thresholdInput.valueAsNumber);
      thresholdMessage.textContent = "临期天数已保存。";
    } catch (error) {
      thresholdMessage.textContent = `保存失败：${error.message}`;
      return;
    }
    refreshInventory();
  });
  ingredientInput.addEventListener("change", () => {
    const id = resolveIngredient(ingredientInput.value, catalog);
    const preset = catalog.ingredients.find((ingredient) => ingredient.id === id);
    const existing = loadInventory().find((batch) => batch.ingredientId === id);
    const defaultUnit = preset?.unit ?? existing?.unit;
    if (defaultUnit && Object.hasOwn(catalog.units, defaultUnit)) unitInput.value = defaultUnit;
  });
  clearDepleted.addEventListener("click", () => {
    if (!confirm("确定清理所有已耗尽批次吗？")) return;
    try {
      const next = removeDepleted(loadInventory());
      saveInventory(next);
      if (editingId !== null && !next.some((record) => record.id === editingId)) resetForm();
      renderInventory();
      message.textContent = "已清理耗尽记录。";
    } catch (error) {
      message.textContent = error.message;
    }
  });
  function initInventory(config) {
    catalog = config;
    resetForm();
    thresholdInput.value = loadThreshold();
    refreshInventory();
  }

  // recommendation.js
  async function loadRecipes(url = new URL("./recipes.json", document.baseURI)) {
    if (true) {
      return (await Promise.resolve().then(() => __toESM(require_recipes(), 1))).default;
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error("菜谱读取失败：" + response.status);
    return response.json();
  }
  async function recommendRecipes(recipes, records, { checkStock: checkStock2, thresholdDays, today = localToday() }) {
    const usableStock = getUsableStock(records, today);
    const key = ({ ingredientId, unit }) => JSON.stringify([ingredientId, unit]);
    const expiring = new Set(records.filter((r) => getBatchStatus(r, thresholdDays, today) === "expiring").map(key));
    const recommendations = await Promise.all(recipes.map(async (recipe) => {
      const stock = await checkStock2([recipe], usableStock);
      const missing = stock.filter((row) => row.shortage > 0);
      const expiringIngredients = [...new Set(
        recipe.ingredients.filter((r) => expiring.has(key(r))).map((r) => r.ingredientId)
      )];
      const unitConflicts = stock.filter((row) => row.unitMismatch);
      return {
        recipe,
        stock,
        missing,
        expiringIngredients,
        unitConflicts,
        unitMismatch: unitConflicts.length > 0,
        expiringCount: expiringIngredients.length,
        missingCount: new Set(missing.map((r) => r.ingredientId)).size
      };
    }));
    return recommendations.sort((a, b) => b.expiringCount - a.expiringCount || a.missingCount - b.missingCount || (a.recipe.id < b.recipe.id ? -1 : a.recipe.id > b.recipe.id ? 1 : 0));
  }
  function filterRecommendations(ranked, readyOnly) {
    return readyOnly ? ranked.filter((row) => row.missingCount === 0 && !row.unitMismatch) : ranked;
  }

  // stock-check.js
  var shoppingKey = "smartFridge.shoppingList";
  function checkStock(recipes, stock) {
    if (!recipes.length) throw new Error("请至少选择一道菜。");
    const demands = /* @__PURE__ */ new Map();
    for (const recipe of recipes) {
      if (!recipe.ingredients?.length) throw new Error(`「${recipe.name}」缺少食材用量，无法检查。`);
      for (const item of recipe.ingredients) {
        if (typeof item?.ingredientId !== "string" || !item.ingredientId.trim() || typeof item.unit !== "string" || !item.unit.trim() || !Number.isFinite(item.quantity) || item.quantity <= 0) {
          throw new Error("「" + recipe.name + "」食材、单位或数量无效，无法检查。");
        }
        const key = JSON.stringify([item.ingredientId, item.unit]);
        const row = demands.get(key) ?? { ingredientId: item.ingredientId, unit: item.unit, required: 0 };
        row.required = normalizeQuantity(row.required + item.quantity);
        demands.set(key, row);
      }
    }
    return [...demands.values()].map((row) => {
      const same = stock.filter((item) => item.ingredientId === row.ingredientId && item.quantity > 0);
      const matching = same.filter((item) => item.unit === row.unit);
      const available = normalizeQuantity(matching.reduce((sum, item) => sum + item.quantity, 0));
      return {
        ...row,
        available,
        shortage: Math.max(0, normalizeQuantity(row.required - available)),
        unitMismatch: same.some((item) => item.unit !== row.unit)
      };
    });
  }
  function loadShoppingList(storage = getStorage()) {
    return readStoredArray(shoppingKey, storage).filter((row) => row && typeof row.ingredientId === "string" && row.ingredientId.trim() && typeof row.unit === "string" && row.unit.trim() && Number.isFinite(row.shortage) && row.shortage > 0);
  }
  function clearShoppingList(storage = getStorage()) {
    storage.removeItem(shoppingKey);
  }
  function generateShoppingList(recipes, readStock, storage = getStorage()) {
    const rows = checkStock(recipes, readStock());
    const items = rows.filter((row) => row.shortage > 0);
    const status = rows.some((row) => row.unitMismatch) ? "unit-mismatch" : items.length ? "saved" : "covered";
    if (status === "saved") storage.setItem(shoppingKey, JSON.stringify(items));
    else clearShoppingList(storage);
    return { status, rows };
  }
  function shoppingWarning(saved, rows) {
    if (!saved.length) return "";
    if (!rows.length) return "这是上次保存的清单。请先选择菜谱，再核对缺料。";
    const key = (row) => JSON.stringify([row.ingredientId, row.unit, row.shortage]);
    const required = new Set(rows.filter((row) => row.shortage > 0).map(key));
    if (rows.some((row) => row.unitMismatch) || required.size !== saved.length || saved.some((row) => !required.has(key(row)))) {
      return "清单与当前备餐或库存不符，请核对单位并重新生成购物清单。";
    }
    return "";
  }
  function formatShoppingList(items, ingredientName, unitName) {
    return items.map((row) => ingredientName(row.ingredientId) + "：" + row.shortage + " " + unitName(row.unit)).join("\n");
  }

  // custom-recipes.js
  var customRecipeKey = "smartFridge.customRecipes";
  function validIngredient(item) {
    return item && typeof item.ingredientId === "string" && item.ingredientId.trim() && typeof item.unit === "string" && item.unit.trim() && Number.isFinite(item.quantity) && item.quantity > 0;
  }
  function loadCustomRecipes(storage = getStorage()) {
    return readStoredArray(customRecipeKey, storage).filter((recipe) => recipe && typeof recipe.id === "string" && recipe.id.startsWith("custom-") && typeof recipe.name === "string" && recipe.name.trim() && Array.isArray(recipe.ingredients) && recipe.ingredients.length > 0 && recipe.ingredients.every(validIngredient));
  }
  function addCustomRecipe(name, rows, catalog2, existingIds, storage = getStorage(), makeId = () => crypto.randomUUID()) {
    const ingredients = rows.map((row) => ({
      ingredientId: resolveIngredient(row.ingredient, catalog2, existingIds),
      unit: row.unit,
      quantity: row.quantity
    }));
    if (!name.trim() || !ingredients.length || ingredients.some((item) => !validIngredient(item) || !Object.hasOwn(catalog2.units, item.unit))) {
      throw new Error("请填写菜名及每项食材的名称、单位和正数用量。");
    }
    const recipe = { id: "custom-" + makeId(), name: name.trim(), ingredients };
    storage.setItem(customRecipeKey, JSON.stringify([...loadCustomRecipes(storage), recipe]));
    return recipe;
  }
  function removeCustomRecipe(id, storage = getStorage()) {
    const current = loadCustomRecipes(storage);
    const next = current.filter((recipe) => recipe.id !== id);
    if (next.length === current.length) return false;
    storage.setItem(customRecipeKey, JSON.stringify(next));
    return true;
  }

  // quick-actions.js
  function deductForMeal(recipes, records, today = localToday()) {
    if (!recipes.length) throw new Error("请至少选择一道菜。");
    const rows = checkStock(recipes, getUsableStock(records, today));
    if (rows.some((row) => row.unitMismatch)) throw new Error("请先人工核对库存单位，未扣减库存。");
    if (rows.some((row) => row.shortage > 0)) throw new Error("库存不足，未扣减库存。");
    const next = records.map((record) => ({ ...record }));
    const eligible = next.filter((record) => isUsableBatch(record, today)).sort((first, second) => first.expiryDate.localeCompare(second.expiryDate));
    for (const row of rows) {
      let needed = row.required;
      for (const batch of eligible) {
        if (needed === 0) break;
        if (batch.ingredientId !== row.ingredientId || batch.unit !== row.unit) continue;
        const amount = Math.min(needed, batch.quantity);
        batch.quantity = normalizeQuantity(batch.quantity - amount);
        needed = normalizeQuantity(needed - amount);
      }
      if (needed > 0) throw new Error("库存不足，未扣减库存。");
    }
    return next;
  }
  function addPurchasedToInventory(selection, expiryDate, storage = getStorage(), today = localToday(), makeId = () => crypto.randomUUID()) {
    if (!isValidDate(expiryDate) || expiryDate < today)
      throw new Error("请填写今天或将来的到期日期。");
    const key = (row) => JSON.stringify([row.ingredientId, row.unit, row.shortage]);
    const chosen = new Set(selection.map(key));
    if (!chosen.size) throw new Error("请先勾选已购买的食材。");
    const current = loadShoppingList(storage);
    if (current.filter((row) => chosen.has(key(row))).length !== chosen.size)
      throw new Error("购物清单已变化，请重新勾选。");
    const tagged = current.map((row) => chosen.has(key(row)) && !row.purchaseId ? { ...row, purchaseId: makeId() } : row);
    storage.setItem(shoppingKey, JSON.stringify(tagged));
    const inventory = loadInventory(storage);
    const existing = new Set(inventory.map((batch) => batch.id));
    const purchased = tagged.filter((row) => chosen.has(key(row)));
    const additions = purchased.filter((row) => !existing.has("purchase-" + row.purchaseId)).map((row) => ({
      id: "purchase-" + row.purchaseId,
      ingredientId: row.ingredientId,
      unit: row.unit,
      quantity: row.shortage,
      expiryDate
    }));
    saveInventory([...inventory, ...additions], storage);
    storage.setItem(shoppingKey, JSON.stringify(tagged.filter((row) => !chosen.has(key(row)))));
    return purchased.length;
  }

  // app.js
  var byId = (id) => document.getElementById(id);
  var setStatus = (id, text) => {
    byId(id).textContent = text;
  };
  var listItem = (text) => Object.assign(document.createElement("li"), { textContent: text });
  var safe = (action, status = "feature-status") => async (event) => {
    event?.preventDefault();
    setStatus(status, "");
    try {
      await action();
    } catch (error) {
      setStatus(status, error.message);
    }
  };
  function initIngredientPicker() {
    const input = byId("ingredient");
    const toggle = byId("ingredient-toggle");
    const menu = byId("ingredient-menu");
    const picker = input.parentElement;
    let active = -1;
    function close() {
      active = -1;
      menu.hidden = true;
      input.removeAttribute("aria-activedescendant");
      for (const el of [input, toggle]) el.setAttribute("aria-expanded", "false");
    }
    function choose(label) {
      input.value = label;
      input.dispatchEvent(new Event("change", { bubbles: true }));
      close();
      input.focus({ preventScroll: true });
    }
    function open(query = "") {
      close();
      menu.replaceChildren();
      for (const entry of byId("ingredient-options").options) {
        if (!entry.value.toLowerCase().includes(query.trim().toLowerCase())) continue;
        const option = document.createElement("div");
        option.id = "food-option-" + menu.childElementCount;
        option.setAttribute("role", "option");
        option.setAttribute("aria-selected", "false");
        option.textContent = entry.value;
        option.onclick = () => choose(entry.value);
        menu.append(option);
      }
      if (!menu.childElementCount) return;
      menu.hidden = false;
      menu.scrollTop = 0;
      for (const el of [input, toggle]) el.setAttribute("aria-expanded", "true");
    }
    toggle.onclick = () => {
      if (!menu.hidden) return close();
      input.focus({ preventScroll: true });
      open();
    };
    input.onclick = () => open();
    input.oninput = () => open(input.value);
    input.onkeydown = (event) => {
      if (event.isComposing) return;
      if (event.key === "Escape") return close();
      if (event.key === "Enter" && active >= 0) {
        event.preventDefault();
        return choose(menu.children[active].textContent);
      }
      if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
      event.preventDefault();
      if (menu.hidden) open();
      const size = menu.childElementCount;
      if (!size) return;
      menu.children[active]?.setAttribute("aria-selected", "false");
      active = event.key === "ArrowDown" ? (active + 1) % size : active <= 0 ? size - 1 : active - 1;
      const current = menu.children[active];
      current.setAttribute("aria-selected", "true");
      input.setAttribute("aria-activedescendant", current.id);
      current.scrollIntoView({ block: "nearest" });
    };
    menu.onmousedown = (event) => event.preventDefault();
    picker.onfocusout = (event) => {
      if (!picker.contains(event.relatedTarget)) close();
    };
    document.addEventListener("pointerdown", (event) => {
      if (!picker.contains(event.target)) close();
    });
    input.form.addEventListener("reset", close);
  }
  async function start() {
    const [catalog2, presets] = await Promise.all([loadCatalog(), loadRecipes()]);
    const name = (id) => ingredientLabel(id, catalog2);
    const unit = (code) => unitLabel(code, catalog2);
    const format = (items) => formatShoppingList(items, name, unit);
    const readStock = () => getUsableStock(loadInventory());
    const allRecipes = () => [...presets, ...loadCustomRecipes()];
    const choices = byId("recipe-choices");
    const shoppingList = byId("shopping-list");
    const dialog = byId("custom-recipe-dialog");
    const recipeForm = byId("custom-recipe-form");
    const customRows = byId("custom-recipe-ingredients");
    let displayedShopping = [];
    let lastCheck;
    let checkUpdated = false;
    let recommendationRequest = 0;
    function knownIngredientIds() {
      return [.../* @__PURE__ */ new Set([
        ...loadInventory().map((record) => record.ingredientId),
        ...allRecipes().flatMap((recipe) => recipe.ingredients.map((item) => item.ingredientId))
      ])];
    }
    function updateSuggestions() {
      const labels = /* @__PURE__ */ new Set([...catalog2.ingredients.map((item) => item.name), ...knownIngredientIds().map(name)]);
      byId("ingredient-options").replaceChildren(...Array.from(labels, (label) => new Option(label, label)));
    }
    const selectedIds = () => new Set([...choices.querySelectorAll("input:checked")].map((input) => input.value));
    function selectedRecipes() {
      const ids = selectedIds();
      const recipes = allRecipes().filter((recipe) => ids.has(recipe.id));
      if (!recipes.length) throw new Error("请至少选择一道菜。");
      return recipes;
    }
    function renderChoices(keepSelection = true) {
      const ids = keepSelection ? selectedIds() : /* @__PURE__ */ new Set();
      choices.replaceChildren(Object.assign(document.createElement("legend"), { textContent: "选择菜谱" }));
      for (const recipe of allRecipes()) {
        const label = document.createElement("label");
        const input = Object.assign(document.createElement("input"), {
          type: "checkbox",
          value: recipe.id,
          checked: ids.has(recipe.id)
        });
        label.append(input, " " + recipe.name);
        choices.append(label);
      }
    }
    async function updateRecommendations() {
      const request = ++recommendationRequest;
      try {
        const ranked = await recommendRecipes(allRecipes(), loadInventory(), {
          checkStock,
          thresholdDays: loadThreshold()
        });
        if (request !== recommendationRequest) return;
        const selected = selectedIds();
        const visible = filterRecommendations(ranked, byId("ready-only").checked);
        const items = visible.map(({ recipe, stock, expiringIngredients, missing, unitConflicts }) => {
          const title = document.createElement("strong");
          title.textContent = recipe.name;
          const item = listItem("");
          const details = missing.length ? missing.map((row) => "缺 " + name(row.ingredientId) + " " + row.shortage + " " + unit(row.unit)).join("、") : "无需补买";
          const summary = unitConflicts.length ? "请核对单位：" + [...new Set(unitConflicts.map((row) => name(row.ingredientId)))].join("、") : details;
          const detail = document.createElement("span");
          detail.textContent = summary;
          item.className = unitConflicts.length ? "conflict" : missing.length ? "missing" : "ready";
          const head = document.createElement("div");
          head.className = "rec-head";
          const info = document.createElement("div");
          const coverage = document.createElement("small");
          coverage.className = "coverage";
          coverage.textContent = "可用 / 需要：" + stock.map(
            (row) => name(row.ingredientId) + " " + row.available + "/" + row.required + " " + unit(row.unit)
          ).join("、");
          info.append(title, detail, coverage);
          const actions = document.createElement("div");
          actions.className = "rec-actions";
          const isPicked = selected.has(recipe.id);
          const pickBtn = Object.assign(document.createElement("button"), {
            type: "button",
            className: isPicked ? "pill-button is-picked" : "pill-button",
            textContent: isPicked ? "已选备餐" : "加入备餐"
          });
          pickBtn.onclick = () => {
            const box = choices.querySelector(`input[value="${CSS.escape(recipe.id)}"]`);
            if (!box) return;
            box.checked = !box.checked;
            choices.dispatchEvent(new Event("change"));
          };
          actions.append(pickBtn);
          if (recipe.id.startsWith("custom-")) {
            const delBtn = Object.assign(document.createElement("button"), {
              type: "button",
              className: "pill-button delete-button",
              textContent: "删除"
            });
            delBtn.onclick = safe(() => {
              if (!confirm(`确定删除自定义菜谱“${recipe.name}”吗？`)) return;
              const wasSelected = selectedIds().has(recipe.id);
              removeCustomRecipe(recipe.id);
              renderChoices();
              updateSuggestions();
              if (wasSelected) choices.dispatchEvent(new Event("change"));
              else updateRecommendations();
            }, "recommendation-status");
            actions.append(delBtn);
          }
          head.append(info, actions);
          item.append(head);
          if (expiringIngredients.length) {
            const tags = document.createElement("div");
            tags.className = "rec-tags";
            for (const id of expiringIngredients) {
              const tag = document.createElement("span");
              tag.className = "expiry-tag";
              tag.textContent = "临期 · " + name(id);
              tags.append(tag);
            }
            item.append(tags);
          }
          return item;
        });
        byId("recipe-recommendations").replaceChildren(...items);
        setStatus("recommendation-status", items.length ? "" : "没有符合筛选条件的菜谱。");
      } catch (error) {
        if (request === recommendationRequest) setStatus("recommendation-status", error.message);
      }
    }
    function showCheck(rows) {
      const groups = [
        ["库存足够", "stock-group-ok", rows.filter((row) => !row.unitMismatch && !row.shortage)],
        ["库存不足", "stock-group-short", rows.filter((row) => !row.unitMismatch && row.shortage > 0)],
        ["需人工核对单位", "stock-group-conflict", rows.filter((row) => row.unitMismatch)]
      ];
      const results = byId("stock-results");
      results.replaceChildren();
      for (const [title, cls, items] of groups) {
        if (!items.length) continue;
        const box = document.createElement("div");
        box.className = `stock-group ${cls}`;
        const heading = Object.assign(document.createElement("h3"), { textContent: title });
        const list2 = document.createElement("ul");
        list2.append(...items.map((row) => listItem(
          name(row.ingredientId) + "（" + unit(row.unit) + "）：需要 " + row.required + "，可用 " + row.available + "，缺 " + row.shortage
        )));
        box.append(heading, list2);
        results.append(box);
      }
    }
    function refreshPlan() {
      const ids = selectedIds();
      const rows = ids.size ? checkStock(selectedRecipes(), readStock()) : [];
      if (lastCheck) {
        if (JSON.stringify(rows) !== JSON.stringify(lastCheck)) {
          checkUpdated = true;
          setStatus("feature-status", "已按当前库存更新检查结果。");
        }
        lastCheck = rows.length ? rows : void 0;
        showCheck(rows);
      }
      const warning = byId("shopping-warning");
      warning.textContent = displayedShopping.length ? shoppingWarning(displayedShopping, rows) : "";
    }
    function syncToggleAllShopping() {
      const toggle = byId("toggle-all-shopping");
      const boxes = [...shoppingList.querySelectorAll('input[type="checkbox"]')];
      toggle.hidden = !boxes.length;
      if (!boxes.length) return;
      const allChecked = boxes.every((box) => box.checked);
      toggle.textContent = allChecked ? "取消全选" : "全选";
    }
    function showShopping(emptyMessage2 = "当前没有购物清单。") {
      displayedShopping = loadShoppingList();
      shoppingList.replaceChildren(...displayedShopping.map((row, index) => {
        const item = listItem("");
        const label = document.createElement("label");
        label.className = "inline-choice";
        const input = Object.assign(document.createElement("input"), {
          type: "checkbox",
          value: String(index)
        });
        input.onchange = syncToggleAllShopping;
        label.append(input, " " + format([row]));
        item.append(label);
        return item;
      }));
      byId("shopping-empty").hidden = displayedShopping.length > 0;
      setStatus("shopping-empty", emptyMessage2);
      for (const id of ["copy-shopping", "clear-shopping", "add-purchased"]) {
        byId(id).disabled = !displayedShopping.length;
      }
      syncToggleAllShopping();
      refreshPlan();
    }
    function addRecipeRow() {
      const row = document.createElement("div");
      row.className = "recipe-ingredient-row";
      const ingredient = Object.assign(document.createElement("input"), {
        name: "ingredient",
        required: true,
        maxLength: 60
      });
      ingredient.setAttribute("list", "ingredient-options");
      const quantity = Object.assign(document.createElement("input"), {
        name: "quantity",
        type: "number",
        step: "any",
        min: "0",
        required: true
      });
      const units = Object.assign(document.createElement("select"), { name: "unit" });
      units.replaceChildren(...Object.entries(catalog2.units).map(([id, label]) => new Option(label, id)));
      ingredient.onchange = () => {
        const id = resolveIngredient(ingredient.value, catalog2, knownIngredientIds());
        const preset = catalog2.ingredients.find((item) => item.id === id);
        if (preset) units.value = preset.unit;
      };
      for (const [title, input] of [["食材", ingredient], ["用量", quantity], ["单位", units]]) {
        const label = document.createElement("label");
        label.append(title, input);
        row.append(label);
      }
      const remove = Object.assign(document.createElement("button"), {
        type: "button",
        className: "secondary-button",
        textContent: "移除"
      });
      remove.onclick = () => {
        row.remove();
      };
      row.append(remove);
      customRows.append(row);
      return ingredient;
    }
    byId("open-custom-recipe").onclick = () => {
      recipeForm.reset();
      customRows.replaceChildren();
      setStatus("custom-recipe-status", "");
      addRecipeRow();
      dialog.showModal();
    };
    byId("add-recipe-ingredient").onclick = () => addRecipeRow().focus();
    byId("close-custom-recipe").onclick = () => dialog.close();
    byId("open-legal").onclick = () => byId("legal-dialog").showModal();
    byId("close-legal").onclick = () => byId("legal-dialog").close();
    recipeForm.onsubmit = safe(() => {
      const rows = [...customRows.children].map((row) => ({
        ingredient: row.querySelector("[name=ingredient]").value,
        quantity: row.querySelector("[name=quantity]").valueAsNumber,
        unit: row.querySelector("[name=unit]").value
      }));
      addCustomRecipe(byId("custom-recipe-name").value, rows, catalog2, knownIngredientIds());
      dialog.close();
      renderChoices();
      updateSuggestions();
      return updateRecommendations();
    }, "custom-recipe-status");
    byId("ready-only").onchange = updateRecommendations;
    choices.onchange = () => {
      checkUpdated = false;
      lastCheck = void 0;
      showCheck([]);
      setStatus("feature-status", "");
      refreshPlan();
      updateRecommendations();
    };
    byId("toggle-all-shopping").onclick = () => {
      const boxes = [...shoppingList.querySelectorAll('input[type="checkbox"]')];
      const target = !boxes.every((box) => box.checked);
      for (const box of boxes) box.checked = target;
      syncToggleAllShopping();
    };
    byId("check-stock").onclick = safe(() => {
      checkUpdated = false;
      lastCheck = checkStock(selectedRecipes(), readStock());
      showCheck(lastCheck);
    });
    byId("generate-list").onclick = safe(() => {
      const { status, rows } = generateShoppingList(selectedRecipes(), readStock);
      const changed = checkUpdated || lastCheck && JSON.stringify(lastCheck) !== JSON.stringify(rows);
      checkUpdated = false;
      lastCheck = rows;
      const messages = {
        saved: "购物清单已保存。",
        covered: "库存足够，无需购买。",
        "unit-mismatch": "单位冲突，请人工核对后再生成清单。"
      };
      showCheck(rows);
      showShopping(status === "saved" ? void 0 : messages[status]);
      setStatus("feature-status", (changed ? "库存已变化，已重新计算。" : "") + messages[status]);
    });
    byId("clear-shopping").onclick = safe(() => {
      clearShoppingList();
      showShopping();
      setStatus("feature-status", "购物清单已清空。");
    });
    byId("copy-shopping").onclick = safe(async () => {
      const value = format(loadShoppingList());
      if (!value) throw new Error("当前没有可复制的购物清单。");
      if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(value);
      else {
        const field = Object.assign(document.createElement("textarea"), { value, readOnly: true });
        document.body.append(field);
        field.select();
        try {
          if (!document.execCommand("copy")) throw new Error("复制失败，请手动复制清单。");
        } finally {
          field.remove();
        }
      }
      setStatus("feature-status", "已复制购物清单。");
    });
    byId("add-purchased").onclick = safe(() => {
      const selection = [...shoppingList.querySelectorAll("input:checked")].map((input) => displayedShopping[Number(input.value)]);
      const added = addPurchasedToInventory(selection, byId("purchase-expiry").value);
      showShopping();
      renderInventory();
      setStatus("quick-status", "已入库 " + added + " 项，清单已更新。");
    }, "quick-status");
    byId("cook-meal").onclick = safe(() => {
      const recipes = selectedRecipes();
      if (!confirm("确认制作：" + recipes.map((recipe) => recipe.name).join("、") + "？库存将按到期日优先扣减。")) return;
      saveInventory(deductForMeal(recipes, loadInventory()));
      lastCheck = checkStock(recipes, readStock());
      renderInventory();
      setStatus("quick-status", "已按到期优先顺序扣减库存。");
    }, "quick-status");
    function resetView() {
      resetForm();
      recipeForm.reset();
      customRows.replaceChildren();
      for (const id of ["inventory-search", "purchase-expiry"]) byId(id).value = "";
      byId("inventory-filter").value = "all";
      byId("inventory-sort").value = "expiry";
      byId("ready-only").checked = false;
      checkUpdated = false;
      lastCheck = void 0;
      showCheck([]);
      showShopping();
      renderChoices(false);
      for (const id of ["feature-status", "inventory-message", "quick-status", "threshold-message"]) {
        setStatus(id, "");
      }
      byId("threshold-days").value = loadThreshold();
      renderInventory();
    }
    byId("load-demo").onclick = safe(() => {
      if (!confirm("载入演示数据会替换当前库存并清空购物清单，继续吗？")) return;
      saveInventory(demoInventory());
      clearShoppingList();
      resetView();
      setStatus("demo-status", "演示数据已载入。");
    }, "demo-status");
    byId("clear-data").onclick = safe(() => {
      if (!confirm("确定清空库存、购物清单、自定义菜谱与临期设置？")) return;
      getStorage().removeItem(inventoryKey);
      clearShoppingList();
      getStorage().removeItem(customRecipeKey);
      getStorage().removeItem(thresholdKey);
      resetView();
      setStatus("demo-status", "数据已清空。");
    }, "demo-status");
    document.addEventListener("inventory-rendered", () => {
      refreshPlan();
      updateSuggestions();
      updateRecommendations();
    });
    window.addEventListener("storage", (event) => {
      if ([null, customRecipeKey].includes(event.key)) renderChoices();
      if ([null, shoppingKey].includes(event.key)) showShopping();
      if ([null, inventoryKey, thresholdKey, customRecipeKey].includes(event.key)) {
        byId("threshold-days").value = loadThreshold();
        setStatus("feature-status", "");
        renderInventory();
      }
    });
    renderChoices();
    showShopping();
    initInventory(catalog2);
    initIngredientPicker();
  }
  safe(start, "demo-status")();
})();
