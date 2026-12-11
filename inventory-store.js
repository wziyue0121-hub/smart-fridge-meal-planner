const STORAGE_KEY = "smart-fridge.inventory";

// Read saved batches from this browser.
export function loadInventory() {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === null ? [] : JSON.parse(saved);
}

// Save the full inventory as JSON.
export function saveInventory(records) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records));
}
