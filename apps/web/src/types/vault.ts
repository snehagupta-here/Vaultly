export type VaultItemType = 'LOGIN' | 'SECURE_NOTE' | 'API_KEY' | 'CARD' | 'WIFI_PASSWORD' | 'RECOVERY_CODE';
export type VaultPayload = {
  itemType: VaultItemType;
  title: string;
  username: string;
  password: string;
  website: string;
  notes: string;
  favorite: boolean;
  tags: string[];
};
export type EncryptedItem = { id:string; encryptedPayload:string; iv:string; version:number; deletedAt:string|null; createdAt:string; updatedAt:string };
export type VaultItem = EncryptedItem & { payload: VaultPayload };
export const emptyPayload: VaultPayload = { itemType:'LOGIN', title:'', username:'', password:'', website:'', notes:'', favorite:false, tags:[] };
export function normalizePayload(value: Partial<VaultPayload>): VaultPayload { return { ...emptyPayload, ...value, tags: Array.isArray(value.tags) ? value.tags : [] }; }
