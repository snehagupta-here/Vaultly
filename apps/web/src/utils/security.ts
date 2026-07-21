import { getPasswordStrength } from './passwordGenerator';
import { sha1Upper } from '../crypto/vaultCrypto';
import type { VaultItem } from '../types/vault';
export type LocalSecurity = { weakIds:string[]; reusedIds:string[]; oldIds:string[]; baseScore:number };
export function analyzeLocalSecurity(items: VaultItem[]): LocalSecurity {
  const passwords = items.filter((item) => item.deletedAt === null && item.payload.password);
  const weakIds = passwords.filter((item) => getPasswordStrength(item.payload.password).score <= 2).map((item) => item.id);
  const counts = new Map<string, number>(); passwords.forEach((item) => counts.set(item.payload.password, (counts.get(item.payload.password) ?? 0) + 1));
  const reusedIds = passwords.filter((item) => (counts.get(item.payload.password) ?? 0) > 1).map((item) => item.id);
  const cutoff = Date.now() - 180 * 24 * 60 * 60 * 1000;
  const oldIds = passwords.filter((item) => new Date(item.updatedAt).getTime() < cutoff).map((item) => item.id);
  const baseScore = Math.max(0, 100 - weakIds.length * 8 - reusedIds.length * 6 - oldIds.length * 2);
  return { weakIds, reusedIds, oldIds, baseScore };
}
export async function createPasswordHashes(items: VaultItem[]) {
  return Promise.all(items.filter((item) => item.deletedAt === null && item.payload.password).map(async (item) => ({ itemId:item.id, hash:await sha1Upper(item.payload.password) })));
}
export function matchPwnedHashes(hashes: Array<{itemId:string;hash:string}>, prefixResults: Array<{prefix:string;resultText:string|null}>) {
  const resultMap = new Map(prefixResults.map((entry) => [entry.prefix, entry.resultText ?? '']));
  const compromised: Array<{itemId:string;count:number}> = [];
  for (const entry of hashes) {
    const lines = (resultMap.get(entry.hash.slice(0,5)) ?? '').split(/\r?\n/);
    const suffix = entry.hash.slice(5);
    const match = lines.find((line) => line.startsWith(`${suffix}:`));
    if (match) { const count = Number(match.split(':')[1] ?? 0); if (count > 0) compromised.push({ itemId: entry.itemId, count }); }
  }
  return compromised;
}
