import { ingredientLabel, resolveIngredient, unitLabel } from "./ingredients.js";
import { removeDepleted, saveBatch } from "./inventory-records.js";
import { deleteInventoryRecord } from "./delete-inventory.js";
import {
    loadInventory,
    saveInventory,
} from "./inventory-store.js";

import {
    getBatchStatus,
    loadThreshold,
    localToday,
    saveThreshold,
} from "./expiry.js";

const form = document.querySelector("#add-ingredient-form");
const message = document.querySelector("#inventory-message");
const list = document.querySelector("#inventory-list");
const emptyMessage = document.querySelector("#empty-inventory");
const emptyTitle = document.querySelector("#empty-title");
const emptyDescription = document.querySelector("#empty-description");
const emptyAdd = document.querySelector("#empty-add");
const clearFilters = document.querySelector("#clear-filters");

const searchInput = document.querySelector("#inventory-search");
const statusFilter = document.querySelector("#inventory-filter");
const sortInput = document.querySelector("#inventory-sort");
const inventoryCount = document.querySelector("#inventory-count");
const totalCount = document.querySelector("#count-total");
const expiringCount = document.querySelector("#count-expiring");
const expiredCount = document.querySelector("#count-expired");

const thresholdForm = document.querySelector("#threshold-form");
const thresholdInput = document.querySelector("#threshold-days");
const thresholdMessage = document.querySelector("#threshold-message");
const formTitle = document.querySelector("#form-title");

const saveButton = document.querySelector("#save-ingredient");
const cancelButton = document.querySelector("#cancel-edit");

const ingredientInput = form.elements.namedItem("ingredientId");
const quantityInput = form.elements.namedItem("quantity");
const expiryInput = form.elements.namedItem("expiryDate");
const unitInput = form.elements.namedItem("unit");
const clearDepleted = document.querySelector("#clear-depleted");
let catalog;

const statusNames = {
    normal: "正常",
    expiring: "临期",
    expired: "已过期",
    depleted: "已耗尽",
};

// A null ID means the form is adding a new batch.
let editingId = null;

// Return the form to add mode.
export function resetForm() {
    editingId = null;
    form.reset();
    unitInput.replaceChildren(...Object.entries(catalog.units)
        .map(([unit, label]) => new Option(label, unit)));
    formTitle.textContent = "新增食材";
    saveButton.textContent = "新增食材";
    cancelButton.hidden = true;
    updateEditingHighlight();
}

// Fill the form with the selected batch.
function startEditing(id) {
    try {
        // Read the latest saved record.
        const record = loadInventory().find(item => item.id === id);

        if (!record) {
            message.textContent = "这条记录已不存在，请刷新库存。";
            return;
        }

        editingId = record.id;
        ingredientInput.value = ingredientLabel(record.ingredientId, catalog);
        if (!Array.from(unitInput.options).some(option => option.value === record.unit)) {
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

// Calculate status once per batch, then render the filtered view.
export function renderInventory() {
    const records = loadInventory();
    const thresholdDays = loadThreshold();
    const today = localToday();
    const query = searchInput.value.trim().toLowerCase();
    const selectedStatus = statusFilter.value;

    const batches = records.map(record => ({
        record,
        name: ingredientLabel(record.ingredientId, catalog),
        status: getBatchStatus(record, thresholdDays, today),
    }));

    totalCount.textContent = batches.length;
    clearDepleted.disabled = !batches.some(batch => batch.status === "depleted");
    expiringCount.textContent = batches.filter(batch => batch.status === "expiring").length;
    expiredCount.textContent = batches.filter(batch => batch.status === "expired").length;

    const visibleBatches = batches.filter(({ record, name, status }) => {
        const matchesSearch = name.toLowerCase().includes(query)
            || record.ingredientId.toLowerCase().includes(query);
        return matchesSearch && (selectedStatus === "all" || status === selectedStatus);
    });

    if (sortInput.value === "expiry") {
        visibleBatches.sort((left, right) =>
            left.record.expiryDate.localeCompare(right.record.expiryDate));
    }

    inventoryCount.textContent = `显示 ${visibleBatches.length} / ${batches.length} 个批次`;
    list.replaceChildren();
    emptyMessage.hidden = visibleBatches.length > 0;

    const hasStock = batches.length > 0;
    emptyTitle.textContent = hasStock ? "没有符合条件的食材" : "冰箱里还没有食材";
    emptyDescription.textContent = hasStock
        ? "试试其他关键词，或清除筛选。"
        : "新增一条记录，就能在这里查看到期日期和状态。";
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
                    loadInventory, saveInventory, refreshInventory: renderInventory,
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

// Refresh the overview after a successful save.
function refreshAfterSave() {
    try {
        renderInventory();
    } catch (error) {
        message.textContent =
            `数据已保存，但列表刷新失败：${error.message}`;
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
        const current = records.find(record => record.id === editingId);
        const ingredientId = current && ingredientInput.value === ingredientLabel(current.ingredientId, catalog)
            ? current.ingredientId
            : resolveIngredient(ingredientInput.value, catalog, records.map(record => record.ingredientId));
        const next = saveBatch(records, {
            ingredientId,
            quantity: quantityInput.valueAsNumber,
            unit: unitInput.value,
            expiryDate: expiryInput.value,
        }, editingId);
        saveInventory(next);
    } catch (error) {
        message.textContent = `保存失败：${error.message}`;
        return;
    }

    resetForm();
    message.textContent = isEditing
        ? "修改已保存。"
        : "食材已新增。";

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

// Update the list as the search, filter, or sort changes.
searchInput.addEventListener("input", refreshInventory);
statusFilter.addEventListener("change", refreshInventory);
sortInput.addEventListener("change", refreshInventory);
clearFilters.addEventListener("click", () => {
    searchInput.value = "";
    statusFilter.value = "all";
    refreshInventory();
    searchInput.focus();
});

// Save the threshold and immediately update the status badges and counts.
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
    const preset = catalog.ingredients.find(ingredient => ingredient.id === id);
    const existing = loadInventory().find(batch => batch.ingredientId === id);
    const defaultUnit = preset?.unit ?? existing?.unit;
    if (defaultUnit && Object.hasOwn(catalog.units, defaultUnit)) unitInput.value = defaultUnit;
});

clearDepleted.addEventListener("click", () => {
    if (!confirm("确定清理所有已耗尽批次吗？")) return;
    try {
        const next = removeDepleted(loadInventory());
        saveInventory(next);
        if (editingId !== null && !next.some(record => record.id === editingId)) resetForm();
        renderInventory();
        message.textContent = "已清理耗尽记录。";
    } catch (error) {
        message.textContent = error.message;
    }
});

export function initInventory(config) {
    catalog = config;
    resetForm();
    thresholdInput.value = loadThreshold();
    refreshInventory();
}
