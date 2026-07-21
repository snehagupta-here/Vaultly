import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, Bell, CheckCircle2, Clock3, Copy, CreditCard, Download,
  Eye, EyeOff, FileText, History, KeyRound, Lock, LogOut, Monitor, Plus, RefreshCw,
  RotateCcw, Search, Settings, Shield, ShieldCheck, Star, Trash2, Upload, Wifi,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { decryptObject, encryptObject, rewrapVaultKey } from '../crypto/vaultCrypto';
import { useSecureClipboard } from '../hooks/useSecureClipboard';
import { loadRazorpayCheckout, type RazorpayFailureResponse, type RazorpaySuccessResponse } from '../payments.razorpay';
import { createPasswordHashes, analyzeLocalSecurity, matchPwnedHashes } from '../utils/security';
import { generatePassword, getPasswordStrength, type PasswordGeneratorOptions } from '../utils/passwordGenerator';
import { emptyPayload, normalizePayload, type EncryptedItem, type VaultItem, type VaultItemType, type VaultPayload } from '../types/vault';
import { useVaultSession } from '../vault/VaultSessionContext';

type EncryptedVersion = { id:string; encryptedPayload:string; iv:string; version:number; createdAt:string };
type DecryptedVersion = EncryptedVersion & { payload: VaultPayload };
type View = 'all'|'favorites'|'LOGIN'|'SECURE_NOTE'|'API_KEY'|'CARD'|'WIFI_PASSWORD'|'RECOVERY_CODE'|'trash'|'security'|'activity'|'sessions'|'billing'|'notifications'|'operations'|'settings';
type SecurityScan = { id:string; status:string; completedPrefixCount:number; requestedPrefixCount:number; failureReason?:string|null; prefixes:Array<{prefix:string;status:string;resultText:string|null}> };
type AuditLog = { id:string; action:string; entityType:string; entityId:string|null; metadata:unknown; createdAt:string };
type Session = { id:string; userAgent:string|null; ipAddress:string|null; createdAt:string; lastActiveAt:string; expiresAt:string; current:boolean };
type Plan = { id:string; code:string; name:string; description:string[]; priceMinor:number; currency:string; credits:number; isPopular:boolean };
type BillingStatus = { subscription:null|{id:string;expiresAt:string;plan:Plan}; balance:{totalCredits:number;usedCredits:number;remainingCredits:number}; purchases:Array<{id:string;status:string;createdAt:string;plan:Plan}> };
type RazorpayPurchaseOrder = { id:string; purchaseId?:string; status:string; amountMinor:number; amount?:number; currency:string; provider:string; providerOrderId:string; orderId?:string; order_id?:string; publicKey?:string; plan:Plan };
type Notification = { id:string;type:string;title:string;message:string;readAt:string|null;createdAt:string };
type OperationsStatus = { queues:{domain:Record<string,number>;deadLetter:Record<string,number>};outbox:Array<{status:string;_count:{_all:number}}> };
type DeadLetter = { id:string;name:string;reason:string;failedAt:string;data:unknown };
type VaultConfig = { encryptedVaultKey:string;vaultKeyIv:string;kdfSalt:string;kdfIterations:number };

const defaultGeneratorOptions: PasswordGeneratorOptions = { length:20, lowercase:true, uppercase:true, numbers:true, symbols:true };
const itemViews: Array<{view:View;label:string;type?:VaultItemType;icon:typeof Shield}> = [
  {view:'all',label:'All items',icon:Shield}, {view:'favorites',label:'Favorites',icon:Star},
  {view:'LOGIN',label:'Logins',type:'LOGIN',icon:KeyRound}, {view:'SECURE_NOTE',label:'Secure notes',type:'SECURE_NOTE',icon:FileText},
  {view:'API_KEY',label:'API keys',type:'API_KEY',icon:ShieldCheck}, {view:'CARD',label:'Cards',type:'CARD',icon:CreditCard},
  {view:'WIFI_PASSWORD',label:'Wi-Fi',type:'WIFI_PASSWORD',icon:Wifi}, {view:'RECOVERY_CODE',label:'Recovery codes',type:'RECOVERY_CODE',icon:Lock},
];
const isItemView = (view: View) => itemViews.some((entry) => entry.view === view) || view === 'trash';
const formatDate = (value:string) => new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'}).format(new Date(value));
const delay = (ms:number) => new Promise((resolve) => window.setTimeout(resolve,ms));

export function VaultPage() {
  const { logout, user } = useAuth();
  const { vaultKey, lock, autoLockMinutes, setAutoLockMinutes, unlock } = useVaultSession();
  const [clipboardSeconds,setClipboardSeconds] = useState(30);
  const { copy, copiedLabel } = useSecureClipboard(clipboardSeconds*1000);
  const [items,setItems] = useState<VaultItem[]>([]); const [view,setView] = useState<View>('all'); const [query,setQuery] = useState('');
  const [editing,setEditing] = useState<VaultItem|null>(null); const [form,setForm] = useState<VaultPayload>({...emptyPayload}); const [showForm,setShowForm]=useState(false);
  const [passwordVisible,setPasswordVisible]=useState(false); const [generatorOptions,setGeneratorOptions]=useState(defaultGeneratorOptions);
  const [versions,setVersions]=useState<DecryptedVersion[]>([]); const [historyItem,setHistoryItem]=useState<VaultItem|null>(null); const [showHistory,setShowHistory]=useState(false);
  const [loading,setLoading]=useState(true); const [error,setError]=useState(''); const [busy,setBusy]=useState(false);
  const [scan,setScan]=useState<SecurityScan|null>(null); const [securityMessage,setSecurityMessage]=useState('');
  const [audit,setAudit]=useState<AuditLog[]>([]); const [sessions,setSessions]=useState<Session[]>([]); const [plans,setPlans]=useState<Plan[]>([]); const [billing,setBilling]=useState<BillingStatus|null>(null); const [billingMessage,setBillingMessage]=useState(''); const [notifications,setNotifications]=useState<Notification[]>([]); const [operations,setOperations]=useState<OperationsStatus|null>(null); const [deadLetters,setDeadLetters]=useState<DeadLetter[]>([]);
  const importRef = useRef<HTMLInputElement>(null);
  const paymentAttemptKeyRef = useRef<string|null>(null);
  const paymentInFlightRef = useRef(false);

  async function loadItems() {
    if (!vaultKey) return; setLoading(true); setError('');
    try {
      const encrypted=await api<EncryptedItem[]>('/vault/items?includeDeleted=true');
      const decrypted=await Promise.all(encrypted.map(async(item)=>({...item,payload:normalizePayload(await decryptObject<Partial<VaultPayload>>({ciphertext:item.encryptedPayload,iv:item.iv},vaultKey))})));
      setItems(decrypted);
      const settings=await api<{autoLockMinutes:number;clipboardClearSeconds:number}>('/settings'); setAutoLockMinutes(settings.autoLockMinutes); setClipboardSeconds(settings.clipboardClearSeconds);
    } catch(e){setError(e instanceof Error?e.message:'Unable to load vault');} finally{setLoading(false);}
  }
  useEffect(()=>{void loadItems();},[vaultKey]);
  useEffect(()=>{if(view==='activity')void loadAudit(); if(view==='sessions')void loadSessions(); if(view==='billing')void loadBilling(); if(view==='notifications')void loadNotifications(); if(view==='operations')void loadOperations();},[view]);

  const activeItems=useMemo(()=>items.filter((item)=>!item.deletedAt),[items]); const deletedItems=useMemo(()=>items.filter((item)=>item.deletedAt),[items]);
  const localSecurity=useMemo(()=>analyzeLocalSecurity(activeItems),[activeItems]);
  const visibleItems=useMemo(()=>{
    let source=view==='trash'?deletedItems:activeItems;
    if(view==='favorites')source=source.filter((item)=>item.payload.favorite); else if(itemViews.some((entry)=>entry.type===view))source=source.filter((item)=>item.payload.itemType===view);
    const q=query.trim().toLowerCase(); if(!q)return source;
    return source.filter((item)=>`${item.payload.title} ${item.payload.username} ${item.payload.website} ${item.payload.tags.join(' ')}`.toLowerCase().includes(q));
  },[activeItems,deletedItems,query,view]);
  const strength=useMemo(()=>getPasswordStrength(form.password),[form.password]);

  function openNew(type:VaultItemType='LOGIN'){setEditing(null);setForm({...emptyPayload,itemType:type});setPasswordVisible(false);setGeneratorOptions(defaultGeneratorOptions);setShowForm(true);setError('');}
  function openEdit(item:VaultItem){if(item.deletedAt)return;setEditing(item);setForm({...item.payload,tags:[...item.payload.tags]});setPasswordVisible(false);setShowForm(true);setError('');}
  function closeForm(){setShowForm(false);setEditing(null);setPasswordVisible(false);setError('');}
  async function save(event:React.FormEvent){event.preventDefault();if(!vaultKey)return;setBusy(true);setError('');try{const encrypted=await encryptObject(form,vaultKey);if(editing)await api(`/vault/items/${editing.id}`,{method:'PATCH',body:JSON.stringify({encryptedPayload:encrypted.ciphertext,iv:encrypted.iv,expectedVersion:editing.version})});else await api('/vault/items',{method:'POST',body:JSON.stringify({encryptedPayload:encrypted.ciphertext,iv:encrypted.iv})});closeForm();await loadItems();}catch(e){setError(e instanceof Error?e.message:'Save failed');}finally{setBusy(false);}}
  async function remove(item:VaultItem){if(!confirm(`Move “${item.payload.title}” to Recently Deleted?`))return;await api(`/vault/items/${item.id}`,{method:'DELETE'});await loadItems();}
  async function restore(item:VaultItem){await api(`/vault/items/${item.id}/restore`,{method:'POST'});await loadItems();}
  async function purge(item:VaultItem){if(!confirm('Permanently delete this encrypted item and all versions?'))return;await api(`/vault/items/${item.id}/permanent`,{method:'DELETE'});await loadItems();}
  async function toggleFavorite(item:VaultItem){if(!vaultKey)return;const payload={...item.payload,favorite:!item.payload.favorite};const encrypted=await encryptObject(payload,vaultKey);await api(`/vault/items/${item.id}`,{method:'PATCH',body:JSON.stringify({encryptedPayload:encrypted.ciphertext,iv:encrypted.iv,expectedVersion:item.version})});await loadItems();}
  async function openHistory(item:VaultItem){if(!vaultKey)return;setHistoryItem(item);setShowHistory(true);const encrypted=await api<EncryptedVersion[]>(`/vault/items/${item.id}/versions`);setVersions(await Promise.all(encrypted.map(async(v)=>({...v,payload:normalizePayload(await decryptObject<Partial<VaultPayload>>({ciphertext:v.encryptedPayload,iv:v.iv},vaultKey))}))));}
  function applyHistoricalVersion(v:DecryptedVersion){if(!historyItem)return;setEditing(historyItem);setForm({...v.payload});setShowHistory(false);setShowForm(true);}
  function createGeneratedPassword(){try{setForm((current)=>({...current,password:generatePassword(generatorOptions)}));setPasswordVisible(true);}catch(e){setError(e instanceof Error?e.message:'Unable to generate');}}
  async function copyValue(value:string,label:string){try{await copy(value,label);}catch{setError('Clipboard access was blocked');}}

  async function runSecurityScan(){if(!activeItems.some((item)=>item.payload.password)){setSecurityMessage('Add at least one password first.');return;}setBusy(true);setSecurityMessage('Hashing passwords locally…');try{
    const hashes=await createPasswordHashes(activeItems); const prefixes=[...new Set(hashes.map((entry)=>entry.hash.slice(0,5)))];
    const created=await api<{id:string}>('/security/scans',{method:'POST',body:JSON.stringify({prefixes})}); setSecurityMessage('Queued. The worker is fetching privacy-preserving hash ranges…');
    let current:SecurityScan|null=null; for(let i=0;i<90;i++){current=await api<SecurityScan>(`/security/scans/${created.id}`);setScan(current);if(current.status==='FETCH_COMPLETE'||current.status==='COMPLETED')break;if(current.status==='FAILED')throw new Error(current.failureReason??'Scan failed');await delay(1000);} if(!current||current.status!=='FETCH_COMPLETE')throw new Error('Scan is still processing. Check that the worker is running.');
    const compromised=matchPwnedHashes(hashes,current.prefixes); const score=Math.max(0,localSecurity.baseScore-compromised.length*15);
    await api(`/security/scans/${created.id}/complete`,{method:'POST',body:JSON.stringify({weakCount:localSecurity.weakIds.length,reusedCount:localSecurity.reusedIds.length,oldCount:localSecurity.oldIds.length,compromisedCount:compromised.length,score,compromisedItemIds:compromised.map((entry)=>entry.itemId)})});
    setSecurityMessage(compromised.length?`${compromised.length} compromised password(s) found.`:'No compromised passwords found.'); setScan(await api<SecurityScan>(`/security/scans/${created.id}`));
  }catch(e){setSecurityMessage(e instanceof Error?e.message:'Scan failed');}finally{setBusy(false);}}

  async function loadAudit(){setAudit(await api<AuditLog[]>('/audit'));}
  async function loadSessions(){setSessions(await api<Session[]>('/auth/sessions'));}
  async function revokeSession(id:string){await api(`/auth/sessions/${id}`,{method:'DELETE'});await loadSessions();}
  async function revokeOthers(){await api('/auth/sessions/revoke-others',{method:'POST'});await loadSessions();}
  async function loadBilling(){const [p,b]=await Promise.all([api<Plan[]>('/billing/plans'),api<BillingStatus>('/billing/status')]);setPlans(p);setBilling(b);}
  async function buyPlan(plan:Plan){
    if(paymentInFlightRef.current)return;
    paymentInFlightRef.current=true;setBusy(true);setError('');setBillingMessage('Creating a secure Razorpay order…');
    if(!paymentAttemptKeyRef.current)paymentAttemptKeyRef.current=crypto.randomUUID();
    try{
      const purchase=await api<RazorpayPurchaseOrder>('/billing/purchases',{method:'POST',headers:{'Idempotency-Key':paymentAttemptKeyRef.current},body:JSON.stringify({planCode:plan.code,provider:'RAZORPAY'})});
      const keyId=import.meta.env.VITE_RAZORPAY_KEY_ID||purchase.publicKey;
      if(!keyId)throw new Error('VITE_RAZORPAY_KEY_ID is not configured');
      const RazorpayCheckout=await loadRazorpayCheckout();
      setBillingMessage('Complete the payment in the Razorpay window.');
      await new Promise<void>((resolve,reject)=>{
        let settled=false;
        const finish=(callback:()=>void)=>{if(settled)return;settled=true;callback();};
        const checkout=new RazorpayCheckout({
          key:keyId,
          amount:purchase.amountMinor,
          currency:purchase.currency,
          name:'Vaultly',
          description:`${plan.name} password manager subscription`,
          order_id:purchase.providerOrderId,
          prefill:{email:user?.email??''},
          notes:{purchaseId:purchase.id,planCode:plan.code},
          handler:(response:RazorpaySuccessResponse)=>{
            void (async()=>{
              try{
                await api('/billing/razorpay/verify',{method:'POST',body:JSON.stringify({purchaseId:purchase.id,providerOrderId:response.razorpay_order_id,providerPaymentId:response.razorpay_payment_id,signature:response.razorpay_signature})});
                await loadBilling();finish(()=>{paymentAttemptKeyRef.current=null;setBillingMessage('Payment verified. Premium is now active.');resolve();});
              }catch(error){finish(()=>reject(error));}
            })();
          },
          modal:{confirm_close:true,ondismiss:()=>finish(()=>{paymentAttemptKeyRef.current=null;setBillingMessage('Payment was cancelled. No subscription was activated.');resolve();})},
        });
        checkout.on('payment.failed',(response:RazorpayFailureResponse)=>{
          const message=response.error?.description??response.error?.reason??'Payment failed';
          finish(()=>{paymentAttemptKeyRef.current=null;reject(new Error(message));});
        });
        checkout.open();
      });
    }catch(error){paymentAttemptKeyRef.current=null;const message=error instanceof Error?error.message:'Payment failed';setBillingMessage('');setError(message);}finally{paymentInFlightRef.current=false;setBusy(false);}
  }
  async function debitCredit(){await api('/credits/debits',{method:'POST',headers:{'Idempotency-Key':crypto.randomUUID()},body:JSON.stringify({amount:1,referenceType:'DEMO_SECURITY_SCAN',referenceId:crypto.randomUUID()})});await loadBilling();}
  async function loadNotifications(){setNotifications(await api<Notification[]>('/notifications'));}
  async function markRead(id:string){await api(`/notifications/${id}/read`,{method:'POST'});await loadNotifications();}
  async function loadOperations(){const [status,dlq]=await Promise.all([api<OperationsStatus>('/operations/status'),api<DeadLetter[]>('/operations/dead-letter')]);setOperations(status);setDeadLetters(dlq);}
  async function retryDeadLetter(id:string){await api(`/operations/dead-letter/${id}/retry`,{method:'POST'});await loadOperations();}

  async function saveSettings(event:React.FormEvent<HTMLFormElement>){event.preventDefault();const data=new FormData(event.currentTarget);const updated=await api<{autoLockMinutes:number;clipboardClearSeconds:number}>('/settings',{method:'PATCH',body:JSON.stringify({autoLockMinutes:Number(data.get('autoLockMinutes')),clipboardClearSeconds:Number(data.get('clipboardClearSeconds'))})});setAutoLockMinutes(updated.autoLockMinutes);setClipboardSeconds(updated.clipboardClearSeconds);setSecurityMessage('Settings saved.');}
  async function changeAccountPassword(event:React.FormEvent<HTMLFormElement>){event.preventDefault();const data=new FormData(event.currentTarget);await api('/auth/change-password',{method:'POST',body:JSON.stringify({currentPassword:data.get('currentPassword'),newPassword:data.get('newPassword')})});alert('Account password changed. All sessions were revoked; sign in again.');await logout();}
  async function changeMasterPassword(event:React.FormEvent<HTMLFormElement>){event.preventDefault();const data=new FormData(event.currentTarget);const oldPassword=String(data.get('oldMaster'));const newPassword=String(data.get('newMaster'));if(newPassword.length<12)throw new Error('New master password must be at least 12 characters');const config=await api<VaultConfig>('/vault');const changed=await rewrapVaultKey(oldPassword,newPassword,config);await api('/vault/key',{method:'PATCH',body:JSON.stringify({encryptedVaultKey:changed.encryptedVaultKey,vaultKeyIv:changed.vaultKeyIv,kdfSalt:changed.kdfSalt,kdfIterations:changed.kdfIterations})});unlock(changed.vaultKey);setSecurityMessage('Master password changed without re-encrypting every item.');event.currentTarget.reset();}
  async function exportBackup(){const [vault,encryptedItems]=await Promise.all([api<VaultConfig>('/vault'),api<EncryptedItem[]>('/vault/items?includeDeleted=true')]);const blob=new Blob([JSON.stringify({format:'vaultly-encrypted-backup',version:1,exportedAt:new Date().toISOString(),vault,items:encryptedItems.map(({encryptedPayload,iv,version})=>({encryptedPayload,iv,version}))},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=`vaultly-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(url);}
  async function importBackup(event:React.ChangeEvent<HTMLInputElement>){const file=event.target.files?.[0];if(!file)return;const backup=JSON.parse(await file.text()) as {format:string;items:Array<{encryptedPayload:string;iv:string;version?:number}>};if(backup.format!=='vaultly-encrypted-backup')throw new Error('Unsupported backup format');await api('/vault/items/import',{method:'POST',body:JSON.stringify({items:backup.items})});await loadItems();event.target.value='';}

  const title = itemViews.find((entry)=>entry.view===view)?.label ?? ({trash:'Recently Deleted',security:'Security dashboard',activity:'Activity log',sessions:'Sessions',billing:'Billing & credits',notifications:'Notifications',operations:'Reliability',settings:'Settings'} as Record<string,string>)[view];
  return <div className="app-shell">
    <aside><div className="logo"><div className="brand-icon small"><Lock size={20}/></div><strong>Vaultly</strong></div>
      <nav className="sidebar-scroll">
        {itemViews.map(({view:navView,label,icon:Icon})=><button key={navView} className={view===navView?'active':''} onClick={()=>{setView(navView);setQuery('');}}><Icon size={17}/>{label}{navView==='all'&&<span className="nav-count">{activeItems.length}</span>}</button>)}
        <button className={view==='trash'?'active':''} onClick={()=>setView('trash')}><Trash2 size={17}/>Recently Deleted<span className="nav-count">{deletedItems.length}</span></button>
        <div className="nav-divider"/>
        <button className={view==='security'?'active':''} onClick={()=>setView('security')}><ShieldCheck size={17}/>Security</button>
        <button className={view==='activity'?'active':''} onClick={()=>setView('activity')}><Activity size={17}/>Activity</button>
        <button className={view==='sessions'?'active':''} onClick={()=>setView('sessions')}><Monitor size={17}/>Sessions</button>
        <button className={view==='notifications'?'active':''} onClick={()=>setView('notifications')}><Bell size={17}/>Notifications</button>
        <button className={view==='billing'?'active':''} onClick={()=>setView('billing')}><CreditCard size={17}/>Billing</button>
        <button className={view==='operations'?'active':''} onClick={()=>setView('operations')}><RefreshCw size={17}/>Reliability</button>
        <button className={view==='settings'?'active':''} onClick={()=>setView('settings')}><Settings size={17}/>Settings</button>
      </nav>
      <div className="security-note"><Clock3 size={16}/>Auto-locks after {autoLockMinutes} minutes</div>
      <div className="sidebar-bottom"><button onClick={lock}><Lock size={18}/>Lock vault</button><button onClick={()=>void logout()}><LogOut size={18}/>Sign out</button></div>
    </aside>
    <main className="vault-main"><header><div><h1>{title}</h1><p>{user?.email}</p></div>{isItemView(view)&&view!=='trash'&&<button className="primary compact" onClick={()=>openNew((itemViews.find((entry)=>entry.view===view)?.type??'LOGIN'))}><Plus size={18}/>New item</button>}</header>
      {error&&<div className="error page-error">{error}</div>}
      {isItemView(view)&&<ItemsPanel view={view} items={visibleItems} query={query} setQuery={setQuery} loading={loading} onEdit={openEdit} onCopy={copyValue} onDelete={remove} onRestore={restore} onPurge={purge} onHistory={openHistory} onFavorite={toggleFavorite}/>} 
      {view==='security'&&<SecurityPanel local={localSecurity} scan={scan} message={securityMessage} busy={busy} onScan={runSecurityScan}/>} 
      {view==='activity'&&<ActivityPanel logs={audit}/>} {view==='sessions'&&<SessionsPanel sessions={sessions} onRevoke={revokeSession} onRevokeOthers={revokeOthers}/>} 
      {view==='billing'&&<BillingPanel plans={plans} billing={billing} busy={busy} message={billingMessage} onBuy={buyPlan} onDebit={debitCredit}/>} 
      {view==='notifications'&&<NotificationsPanel notifications={notifications} onRead={markRead}/>} 
      {view==='operations'&&<OperationsPanel status={operations} deadLetters={deadLetters} onRetry={retryDeadLetter}/>} 
      {view==='settings'&&<SettingsPanel autoLockMinutes={autoLockMinutes} clipboardSeconds={clipboardSeconds} onSave={saveSettings} onAccountPassword={changeAccountPassword} onMasterPassword={changeMasterPassword} onExport={exportBackup} onImportClick={()=>importRef.current?.click()}/>} 
      <input ref={importRef} hidden type="file" accept="application/json" onChange={(event)=>void importBackup(event)}/>
    </main>
    {showForm&&<ItemModal form={form} setForm={setForm} editing={editing} visible={passwordVisible} setVisible={setPasswordVisible} strength={strength} generator={generatorOptions} setGenerator={setGeneratorOptions} onGenerate={createGeneratedPassword} onCopy={copyValue} onClose={closeForm} onSave={save} busy={busy} error={error}/>} 
    {showHistory&&historyItem&&<HistoryModal item={historyItem} versions={versions} onClose={()=>setShowHistory(false)} onApply={applyHistoricalVersion}/>} 
    {copiedLabel&&<div className="toast"><CheckCircle2 size={16}/>{copiedLabel}; clipboard clears in {clipboardSeconds}s</div>}
  </div>;
}

function ItemsPanel(props:{view:View;items:VaultItem[];query:string;setQuery:(v:string)=>void;loading:boolean;onEdit:(i:VaultItem)=>void;onCopy:(v:string,l:string)=>void;onDelete:(i:VaultItem)=>void;onRestore:(i:VaultItem)=>void;onPurge:(i:VaultItem)=>void;onHistory:(i:VaultItem)=>void;onFavorite:(i:VaultItem)=>void}){
  return <><div className="search"><Search size={18}/><input placeholder="Search encrypted items" value={props.query} onChange={(e)=>props.setQuery(e.target.value)}/></div>{props.loading?<div className="empty">Decrypting vault…</div>:props.items.length===0?<div className="empty"><KeyRound size={42}/><h2>No items here</h2><p>Your encrypted items will appear here.</p></div>:<div className="item-list">{props.items.map((item)=><article key={item.id} className={item.deletedAt?'deleted-item':''} onClick={()=>props.onEdit(item)}><div className="site-icon">{item.payload.title.slice(0,1).toUpperCase()||'?'}</div><div className="item-summary"><strong>{item.payload.title||'Untitled'}</strong><span>{item.payload.username||item.payload.website||item.payload.itemType.replaceAll('_',' ')}</span><small>{item.payload.tags.join(' · ')||`Updated ${formatDate(item.updatedAt)}`}</small></div><div className="item-actions" onClick={(e)=>e.stopPropagation()}>{!item.deletedAt&&<><button className="icon-button" title="Favorite" onClick={()=>void props.onFavorite(item)}><Star size={17} fill={item.payload.favorite?'currentColor':'none'}/></button>{item.payload.username&&<button className="icon-button" title="Copy username" onClick={()=>void props.onCopy(item.payload.username,'Username copied')}><Copy size={17}/></button>}{item.payload.password&&<button className="icon-button" title="Copy secret" onClick={()=>void props.onCopy(item.payload.password,'Secret copied')}><KeyRound size={17}/></button>}<button className="icon-button" title="History" onClick={()=>void props.onHistory(item)}><History size={17}/></button><button className="icon-button danger" title="Delete" onClick={()=>void props.onDelete(item)}><Trash2 size={17}/></button></>}{item.deletedAt&&<><button className="icon-button restore" onClick={()=>void props.onRestore(item)}><RotateCcw size={17}/></button><button className="icon-button danger" onClick={()=>void props.onPurge(item)}><Trash2 size={17}/></button></>}</div></article>)}</div>}</>;
}
function SecurityPanel({local,scan,message,busy,onScan}:{local:ReturnType<typeof analyzeLocalSecurity>;scan:SecurityScan|null;message:string;busy:boolean;onScan:()=>void}){const score=Math.max(0,local.baseScore);return <div className="panel-stack"><section className="hero-card"><div><span className="eyebrow">Local analysis</span><h2>{score}/100</h2><p>Weak, reused and old-password checks run only in your browser.</p></div><ShieldCheck size={68}/></section><div className="metric-grid"><Metric label="Weak" value={local.weakIds.length}/><Metric label="Reused" value={local.reusedIds.length}/><Metric label="Older than 180 days" value={local.oldIds.length}/><Metric label="Breach prefixes fetched" value={scan?.completedPrefixCount??0}/></div><section className="content-card"><h3>Privacy-preserving breach scan</h3><p>Vaultly hashes each password in the browser, sends only the first five SHA-1 characters, queues the range requests, rate-limits the third-party provider through Redis, and matches suffixes locally.</p><button className="primary" disabled={busy} onClick={()=>void onScan()}><RefreshCw size={17}/>{busy?'Scanning…':'Run security scan'}</button>{message&&<div className="inline-message">{message}</div>}{scan&&<div className="scan-progress"><strong>{scan.status}</strong><span>{scan.completedPrefixCount}/{scan.requestedPrefixCount} ranges</span></div>}</section></div>}
function Metric({label,value}:{label:string;value:number}){return <div className="metric-card"><strong>{value}</strong><span>{label}</span></div>}
function ActivityPanel({logs}:{logs:AuditLog[]}){return <div className="content-card"><h3>Immutable audit trail</h3><div className="timeline">{logs.map((log)=><div key={log.id}><Activity size={16}/><div><strong>{log.action}</strong><span>{log.entityType} · {formatDate(log.createdAt)}</span></div></div>)}</div></div>}
function SessionsPanel({sessions,onRevoke,onRevokeOthers}:{sessions:Session[];onRevoke:(id:string)=>void;onRevokeOthers:()=>void}){return <div className="panel-stack"><div className="toolbar"><p>Active sessions are backed by revocable, hashed refresh tokens.</p><button className="secondary" onClick={()=>void onRevokeOthers()}>Revoke all others</button></div><div className="content-card session-list">{sessions.map((s)=><article key={s.id}><Monitor size={24}/><div><strong>{s.current?'Current session':'Browser session'}</strong><span>{s.userAgent||'Unknown browser'}</span><small>{s.ipAddress||'Unknown IP'} · Active {formatDate(s.lastActiveAt)}</small></div>{!s.current&&<button className="secondary" onClick={()=>void onRevoke(s.id)}>Revoke</button>}</article>)}</div></div>}
function BillingPanel({plans,billing,busy,message,onBuy,onDebit}:{plans:Plan[];billing:BillingStatus|null;busy:boolean;message:string;onBuy:(p:Plan)=>void;onDebit:()=>void}){return <div className="panel-stack"><section className="content-card"><h3>Current subscription</h3><p>{billing?.subscription?`${billing.subscription.plan.name}, active until ${formatDate(billing.subscription.expiresAt)}`:'Free plan'}</p><div className="credit-balance"><strong>{billing?.balance.remainingCredits??0}</strong><span>security credits remaining</span><button className="secondary" onClick={()=>void onDebit()}>Test atomic 1-credit debit</button></div>{message&&<div className="payment-status" role="status">{message}</div>}</section><div className="plan-grid">{plans.map((plan)=><article className={`plan-card ${plan.isPopular?'popular':''}`} key={plan.id}><h3>{plan.name}</h3><strong>{plan.priceMinor===0?'Free':`₹${(plan.priceMinor/100).toFixed(0)}`}</strong><ul>{plan.description.map((d)=><li key={d}>{d}</li>)}</ul>{plan.priceMinor>0&&<button className="primary" disabled={busy} onClick={()=>void onBuy(plan)}>{busy?'Opening checkout…':'Pay with Razorpay'}</button>}</article>)}</div></div>}
function NotificationsPanel({notifications,onRead}:{notifications:Notification[];onRead:(id:string)=>void}){return <div className="content-card timeline">{notifications.length===0?<p>No notifications yet.</p>:notifications.map((n)=><div key={n.id} className={n.readAt?'read':''}><Bell size={17}/><div><strong>{n.title}</strong><span>{n.message} · {formatDate(n.createdAt)}</span></div>{!n.readAt&&<button className="secondary compact-button" onClick={()=>void onRead(n.id)}>Mark read</button>}</div>)}</div>}

function OperationsPanel({status,deadLetters,onRetry}:{status:OperationsStatus|null;deadLetters:DeadLetter[];onRetry:(id:string)=>void}){return <div className="panel-stack"><div className="metric-grid"><Metric label="Queue waiting" value={status?.queues.domain.waiting??0}/><Metric label="Queue active" value={status?.queues.domain.active??0}/><Metric label="Queue failed" value={status?.queues.domain.failed??0}/><Metric label="Dead-letter jobs" value={deadLetters.length}/></div><section className="content-card"><h3>Outbox delivery</h3><div className="timeline">{status?.outbox.map((row)=><div key={row.status}><RefreshCw size={16}/><div><strong>{row.status}</strong><span>{row._count._all} event(s)</span></div></div>)}</div></section><section className="content-card"><h3>Dead-letter queue</h3>{deadLetters.length===0?<p>No permanently failed jobs.</p>:<div className="timeline">{deadLetters.map((job)=><div key={job.id}><AlertTriangleIcon/><div><strong>{job.name}</strong><span>{job.reason} · {job.failedAt?formatDate(job.failedAt):''}</span></div><button className="secondary compact-button" onClick={()=>void onRetry(job.id)}>Replay</button></div>)}</div>}</section></div>}
function AlertTriangleIcon(){return <span className="warning-icon">!</span>}

function SettingsPanel(p:{autoLockMinutes:number;clipboardSeconds:number;onSave:(e:React.FormEvent<HTMLFormElement>)=>void;onAccountPassword:(e:React.FormEvent<HTMLFormElement>)=>void;onMasterPassword:(e:React.FormEvent<HTMLFormElement>)=>void;onExport:()=>void;onImportClick:()=>void}){return <div className="settings-grid"><form className="content-card" onSubmit={p.onSave}><h3>Security preferences</h3><label>Auto-lock minutes<input name="autoLockMinutes" type="number" min="1" max="120" defaultValue={p.autoLockMinutes}/></label><label>Clipboard clear seconds<input name="clipboardClearSeconds" type="number" min="5" max="300" defaultValue={p.clipboardSeconds}/></label><button className="primary">Save preferences</button></form><form className="content-card" onSubmit={(e)=>void p.onMasterPassword(e)}><h3>Change master password</h3><p>Re-wraps the same random vault key; items do not need to be re-encrypted.</p><label>Current master password<input name="oldMaster" type="password" required/></label><label>New master password<input name="newMaster" type="password" minLength={12} required/></label><button className="primary">Change master password</button></form><form className="content-card" onSubmit={(e)=>void p.onAccountPassword(e)}><h3>Change account password</h3><label>Current account password<input name="currentPassword" type="password" required/></label><label>New account password<input name="newPassword" type="password" minLength={12} required/></label><button className="primary">Change and revoke sessions</button></form><section className="content-card"><h3>Encrypted backup</h3><p>Exports only ciphertext, IVs and encrypted vault-key metadata.</p><div className="toolbar"><button className="secondary" onClick={()=>void p.onExport()}><Download size={17}/>Export</button><button className="secondary" onClick={p.onImportClick}><Upload size={17}/>Import</button></div></section></div>}
function ItemModal(p:{form:VaultPayload;setForm:(v:VaultPayload)=>void;editing:VaultItem|null;visible:boolean;setVisible:(v:boolean)=>void;strength:ReturnType<typeof getPasswordStrength>;generator:PasswordGeneratorOptions;setGenerator:(v:PasswordGeneratorOptions)=>void;onGenerate:()=>void;onCopy:(v:string,l:string)=>void;onClose:()=>void;onSave:(e:React.FormEvent)=>void;busy:boolean;error:string}){return <div className="modal-backdrop" onMouseDown={p.onClose}><section className="modal" onMouseDown={(e)=>e.stopPropagation()}><div className="modal-heading"><div><h2>{p.editing?'Edit encrypted item':'New encrypted item'}</h2><p>All fields below are encrypted before upload.</p></div><button className="secondary" onClick={p.onClose}>Close</button></div><form onSubmit={p.onSave}><label>Type<select value={p.form.itemType} onChange={(e)=>p.setForm({...p.form,itemType:e.target.value as VaultItemType})}>{['LOGIN','SECURE_NOTE','API_KEY','CARD','WIFI_PASSWORD','RECOVERY_CODE'].map((t)=><option key={t}>{t}</option>)}</select></label><label>Title<input required value={p.form.title} onChange={(e)=>p.setForm({...p.form,title:e.target.value})}/></label><label>Username / account<input value={p.form.username} onChange={(e)=>p.setForm({...p.form,username:e.target.value})}/></label><label>Website / service<input value={p.form.website} onChange={(e)=>p.setForm({...p.form,website:e.target.value})}/></label><label>Secret<div className="input-with-actions password-input"><input type={p.visible?'text':'password'} value={p.form.password} onChange={(e)=>p.setForm({...p.form,password:e.target.value})}/><button type="button" className="field-action" onClick={()=>p.setVisible(!p.visible)}>{p.visible?<EyeOff size={17}/>:<Eye size={17}/>}</button><button type="button" className="field-action" onClick={()=>void p.onCopy(p.form.password,'Secret copied')}><Copy size={17}/></button></div></label><div className="strength-row"><div className="strength-track"><span style={{width:`${(p.strength.score/5)*100}%`}}/></div><small>{p.strength.label}</small></div><section className="generator-panel"><div className="generator-heading"><div><strong>Password generator</strong><span>{p.generator.length} characters</span></div><button type="button" className="secondary" onClick={p.onGenerate}><RefreshCw size={16}/>Generate</button></div><input className="length-slider" type="range" min="12" max="64" value={p.generator.length} onChange={(e)=>p.setGenerator({...p.generator,length:Number(e.target.value)})}/><div className="generator-options">{(['lowercase','uppercase','numbers','symbols'] as const).map((key)=><label className="checkbox-option" key={key}><input type="checkbox" checked={p.generator[key]} onChange={(e)=>p.setGenerator({...p.generator,[key]:e.target.checked})}/>{key}</label>)}</div></section><label>Tags<input value={p.form.tags.join(', ')} onChange={(e)=>p.setForm({...p.form,tags:e.target.value.split(',').map((v)=>v.trim()).filter(Boolean)})}/></label><label>Notes<textarea value={p.form.notes} onChange={(e)=>p.setForm({...p.form,notes:e.target.value})}/></label><label className="checkbox-option"><input type="checkbox" checked={p.form.favorite} onChange={(e)=>p.setForm({...p.form,favorite:e.target.checked})}/>Favorite</label>{p.error&&<div className="error">{p.error}</div>}<div className="modal-actions"><button type="button" onClick={p.onClose}>Cancel</button><button className="primary" disabled={p.busy}>{p.busy?'Saving…':'Save encrypted item'}</button></div></form></section></div>}
function HistoryModal({item,versions,onClose,onApply}:{item:VaultItem;versions:DecryptedVersion[];onClose:()=>void;onApply:(v:DecryptedVersion)=>void}){return <div className="modal-backdrop" onMouseDown={onClose}><section className="modal history-modal" onMouseDown={(e)=>e.stopPropagation()}><div className="modal-heading"><div><h2>Version history</h2><p>{item.payload.title}</p></div><button className="secondary" onClick={onClose}>Close</button></div><div className="history-list">{versions.map((v)=><article key={v.id}><div><strong>Version {v.version}</strong><span>{formatDate(v.createdAt)}</span></div><div className="history-preview"><span>{v.payload.username||v.payload.itemType}</span><span>{v.payload.website}</span></div><button className="secondary" onClick={()=>onApply(v)}>Use this version</button></article>)}</div></section></div>}
