import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext';
import { AuthPage } from './pages/AuthPage';
import { VaultPage } from './pages/VaultPage';
import { VaultSetupPage } from './pages/VaultSetupPage';
import { VaultUnlockPage } from './pages/VaultUnlockPage';
import { VaultSessionProvider, useVaultSession } from './vault/VaultSessionContext';
function VaultRoute(){const {user,vaultInitialized,loading}=useAuth();const {unlocked}=useVaultSession();if(loading)return <div className="loading">Loading Vaultly…</div>;if(!user)return <Navigate to="/login" replace/>;if(!vaultInitialized)return <VaultSetupPage/>;if(!unlocked)return <VaultUnlockPage/>;return <VaultPage/>}
export function App(){return <VaultSessionProvider><Routes><Route path="/login" element={<AuthPage mode="login"/>}/><Route path="/register" element={<AuthPage mode="register"/>}/><Route path="/vault" element={<VaultRoute/>}/><Route path="*" element={<Navigate to="/vault" replace/>}/></Routes></VaultSessionProvider>}
