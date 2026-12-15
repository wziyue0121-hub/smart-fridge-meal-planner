// Feature modules keep their synchronous Storage interface in both modes.
export const accountKeys = [
  'smart-fridge.inventory', 'smartFridge.expiryThresholdDays',
  'smartFridge.customRecipes', 'smartFridge.shoppingList',
];

let accountStorage;
export function useAccountStorage(storage) {
  accountStorage = storage;
}

export function getStorage() {
  return accountStorage ?? globalThis.localStorage;
}
