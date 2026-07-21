const encoder = new TextEncoder();
const decoder = new TextDecoder();
export type EncryptedValue = { ciphertext: string; iv: string };
function toBase64(bytes: ArrayBuffer | Uint8Array) { const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); let binary=''; for (const byte of arr) binary += String.fromCharCode(byte); return btoa(binary); }
function fromBase64(value: string): ArrayBuffer { const binary=atob(value); const bytes=new Uint8Array(binary.length); for(let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i); return bytes.buffer as ArrayBuffer; }
export function randomBase64(bytes = 16) { return toBase64(crypto.getRandomValues(new Uint8Array(bytes))); }
export async function deriveKey(masterPassword: string, saltBase64: string, iterations = 310_000) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(masterPassword), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: fromBase64(saltBase64), iterations, hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['encrypt','decrypt']);
}
export async function createVault(masterPassword: string, iterations = 310_000) {
  const vaultKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt','decrypt']);
  const salt = randomBase64(16); const kek = await deriveKey(masterPassword, salt, iterations);
  const rawVaultKey = await crypto.subtle.exportKey('raw', vaultKey); const iv = crypto.getRandomValues(new Uint8Array(12));
  const encryptedVaultKey = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, rawVaultKey);
  return { vaultKey, encryptedVaultKey: toBase64(encryptedVaultKey), vaultKeyIv: toBase64(iv), kdfSalt: salt, kdfIterations: iterations };
}
export async function unlockVault(masterPassword: string, config: { encryptedVaultKey:string; vaultKeyIv:string; kdfSalt:string; kdfIterations:number }) {
  const kek = await deriveKey(masterPassword, config.kdfSalt, config.kdfIterations);
  const raw = await crypto.subtle.decrypt({ name:'AES-GCM', iv:fromBase64(config.vaultKeyIv) }, kek, fromBase64(config.encryptedVaultKey));
  return crypto.subtle.importKey('raw', raw, { name:'AES-GCM' }, false, ['encrypt','decrypt']);
}
export async function rewrapVaultKey(oldPassword: string, newPassword: string, config: { encryptedVaultKey:string; vaultKeyIv:string; kdfSalt:string; kdfIterations:number }) {
  const oldKek = await deriveKey(oldPassword, config.kdfSalt, config.kdfIterations);
  const raw = await crypto.subtle.decrypt({ name:'AES-GCM', iv:fromBase64(config.vaultKeyIv) }, oldKek, fromBase64(config.encryptedVaultKey));
  const salt = randomBase64(16); const newKek = await deriveKey(newPassword, salt, config.kdfIterations); const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = await crypto.subtle.encrypt({ name:'AES-GCM', iv }, newKek, raw);
  const vaultKey = await crypto.subtle.importKey('raw', raw, { name:'AES-GCM' }, false, ['encrypt','decrypt']);
  return { vaultKey, encryptedVaultKey: toBase64(encrypted), vaultKeyIv: toBase64(iv), kdfSalt: salt, kdfIterations: config.kdfIterations };
}
export async function encryptObject(value: unknown, vaultKey: CryptoKey): Promise<EncryptedValue> { const iv=crypto.getRandomValues(new Uint8Array(12)); const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv},vaultKey,encoder.encode(JSON.stringify(value))); return {ciphertext:toBase64(ciphertext),iv:toBase64(iv)}; }
export async function decryptObject<T>(encrypted: EncryptedValue, vaultKey: CryptoKey): Promise<T> { const plaintext=await crypto.subtle.decrypt({name:'AES-GCM',iv:fromBase64(encrypted.iv)},vaultKey,fromBase64(encrypted.ciphertext)); return JSON.parse(decoder.decode(plaintext)) as T; }
export async function sha1Upper(value: string) { const digest = await crypto.subtle.digest('SHA-1', encoder.encode(value)); return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2,'0')).join('').toUpperCase(); }
