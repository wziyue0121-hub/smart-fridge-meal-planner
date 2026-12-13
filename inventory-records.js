import { isValidDate, localToday } from './expiry.js';

export function saveBatch(records, fields, editingId = null, makeId = () => crypto.randomUUID()) {
  const { ingredientId, quantity, unit, expiryDate } = fields;
  if (!ingredientId?.trim() || !unit?.trim() ||
      !Number.isFinite(quantity) || quantity < 0 || !isValidDate(expiryDate)) {
    throw new Error('请填写食材、单位、非负数量和有效的到期日期。');
  }
  if (editingId === null) return [...records, { id: makeId(), ...fields }];
  if (!records.some(record => record.id === editingId)) {
    throw new Error('该记录已被删除，请取消编辑。');
  }
  return records.map(record => record.id === editingId ? { ...record, ...fields } : record);
}

export function removeDepleted(records) {
  return records.filter(record => record.quantity !== 0);
}

export function demoInventory(date = new Date(), makeId = () => crypto.randomUUID()) {
  const examples = [
    ['egg', 6, 'pcs', 0], ['tomato', 3, 'pcs', 2], ['milk', 300, 'ml', 5],
    ['carrot', 120, 'g', 7], ['spinach', 100, 'g', -1], ['noodles', 0, 'bag', -1],
  ];
  return examples.map(([ingredientId, quantity, unit, days]) => {
    const expiry = new Date(date);
    expiry.setDate(expiry.getDate() + days);
    return { id: makeId(), ingredientId, quantity, unit, expiryDate: localToday(expiry) };
  });
}
