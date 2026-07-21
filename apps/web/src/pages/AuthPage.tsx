import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { LockKeyhole } from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const { user, login, register } = useAuth(); const navigate=useNavigate();
  const [email,setEmail]=useState(''); const [password,setPassword]=useState(''); const [error,setError]=useState(''); const [busy,setBusy]=useState(false);
  if(user) return <Navigate to="/vault" replace/>;
  async function submit(e:React.FormEvent){e.preventDefault();setBusy(true);setError('');try{await (mode==='login'?login(email,password):register(email,password));navigate('/vault');}catch(err){setError(err instanceof Error?err.message:'Authentication failed');}finally{setBusy(false)}}
  return <main className="auth-shell"><section className="auth-card"><div className="brand-icon"><LockKeyhole size={28}/></div><h1>{mode==='login'?'Welcome back':'Create your vault'}</h1><p>Your encrypted passwords, available only to you.</p><form onSubmit={submit}><label>Email<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required autoComplete="email"/></label><label>Password<input type="password" value={password} onChange={e=>setPassword(e.target.value)} minLength={12} required autoComplete={mode==='login'?'current-password':'new-password'}/></label>{error&&<div className="error">{error}</div>}<button className="primary" disabled={busy}>{busy?'Please wait…':mode==='login'?'Sign in':'Create account'}</button></form><button className="link" onClick={()=>navigate(mode==='login'?'/register':'/login')}>{mode==='login'?'Create an account':'Already have an account?'}</button></section></main>
}
