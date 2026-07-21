import { describe, expect, it } from 'vitest';
import { analyzeLocalSecurity, matchPwnedHashes } from './security';
import type { VaultItem } from '../types/vault';
const item=(id:string,password:string,updatedAt=new Date().toISOString()):VaultItem=>({id,encryptedPayload:'x',iv:'y',version:1,deletedAt:null,createdAt:updatedAt,updatedAt,payload:{itemType:'LOGIN',title:id,username:'',website:'',password,notes:'',favorite:false,tags:[]}});
describe('security analysis',()=>{
  it('detects reused and old passwords',()=>{const old=new Date(Date.now()-200*86400000).toISOString();const result=analyzeLocalSecurity([item('a','same',old),item('b','same')]);expect(result.reusedIds).toHaveLength(2);expect(result.oldIds).toEqual(['a']);});
  it('matches suffixes locally',()=>{const found=matchPwnedHashes([{itemId:'a',hash:'ABCDEFFFF'}],[{prefix:'ABCDE',resultText:'FFFF:42\n0000:0'}]);expect(found).toEqual([{itemId:'a',count:42}]);});
});
