import { useState } from 'react';
import { KeyRound } from 'lucide-react';
import { api } from '../api/client';
import { unlockVault } from '../crypto/vaultCrypto';
import { useVaultSession } from '../vault/VaultSessionContext';
type Config={encryptedVaultKey:string;vaultKeyIv:string;kdfSalt:string;kdfIterations:number};
export function VaultUnlockPage(){const [password,setPassword]=useState('');const [error,setError]=useState('');const [busy,setBusy]=useState(false);const {unlock}=useVaultSession();async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{const config=await api<Config>('/vault');unlock(await unlockVault(password,config));}catch{setError('Unable to unlock. Check your master password.');}finally{setBusy(false)}}return <main className="auth-shell"><section className="auth-card"><div className="brand-icon"><KeyRound size={28}/></div><h1>Unlock Vaultly</h1><p>Your master password is processed only in this browser.</p><form onSubmit={submit}><label>Master password<input autoFocus type="password" value={password} onChange={e=>setPassword(e.target.value)} required/></label>{error&&<div className="error">{error}</div>}<button className="primary" disabled={busy}>{busy?'Unlocking…':'Unlock vault'}</button></form></section></main>}
