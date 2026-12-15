// The offline password unlocks the encrypted browser data, not an online account.
import { accountKeys } from './storage.js';

export const vaultKey = 'smartFridge.offlineVault.v1';
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function encode(bytes) {
  let value = '';
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    value += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  }
  return btoa(value);
}

function decode(text) {
  return Uint8Array.from(atob(text), char => char.charCodeAt(0));
}

async function deriveKey(password, salt) {
  const secret = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 },
    secret, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  );
}

function cipherOptions(username, iv) {
  return { name: 'AES-GCM', iv, additionalData: encoder.encode('Smart Fridge v1:' + username) };
}

export async function createVault(username, password, state) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const vault = { username, salt: encode(salt) };
  const key = await deriveKey(password, salt);
  return { key, vault, saved: await sealVault(vault, key, state) };
}

export async function sealVault(vault, key, state) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cleartext = encoder.encode(JSON.stringify(state));
  const ciphertext = await crypto.subtle.encrypt(cipherOptions(vault.username, iv), key, cleartext);
  return JSON.stringify({ ...vault, iv: encode(iv), ciphertext: encode(new Uint8Array(ciphertext)) });
}

export async function unlockVault(saved, username, password) {
  const vault = JSON.parse(saved);
  if (username !== vault.username) throw new Error('用户名或密码不正确。');
  const key = await deriveKey(password, decode(vault.salt));
  let cleartext;
  try {
    cleartext = await crypto.subtle.decrypt(cipherOptions(username, decode(vault.iv)), key, decode(vault.ciphertext));
  } catch {
    throw new Error('用户名或密码不正确，或本机数据已损坏。');
  }
  const decoded = JSON.parse(decoder.decode(cleartext));
  const state = accountKeys.flatMap(key => typeof decoded[key] === 'string' ? [[key, decoded[key]]] : []);
  return { key, vault: { username, salt: vault.salt }, state };
}
