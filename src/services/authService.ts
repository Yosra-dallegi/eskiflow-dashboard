/**
 * authService.ts — Service d'authentification serveur EskiFlow
 * =============================================================
 * - Authentification par session HttpOnly cookie côté serveur (/api/auth/*)
 * - Aucun hash ou mot de passe stocké côté client
 */

import type { AuthUser } from '../types/task';

export interface AuthResult {
  ok: boolean;
  user?: AuthUser;
  error?: string;
}

export interface AuthState {
  user: AuthUser | null;
  googleOAuthEnabled: boolean;
  passwordLoginEnabled: boolean;
}

const customEmailsCache = new Set<string>();

function normalizeEmail(email: string): string {
  return (email || '').trim().toLowerCase();
}

async function safeJson(res: Response): Promise<any> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Connexion par email et mot de passe via le serveur (/api/auth/login).
 */
export async function loginWithPassword(email: string, password: string): Promise<AuthResult> {
  const emailLower = normalizeEmail(email);
  if (!emailLower || !password) {
    return { ok: false, error: 'Email et mot de passe requis.' };
  }

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email: emailLower, password })
    });
    const data = await safeJson(res);
    if (res.ok && data?.success && data?.user) {
      return { ok: true, user: data.user as AuthUser };
    }
    return {
      ok: false,
      error: data?.error || 'Email ou mot de passe incorrect.'
    };
  } catch {
    return {
      ok: false,
      error: 'Impossible de joindre le serveur d\'authentification.'
    };
  }
}

/**
 * Connexion par jeton magique signé (/api/auth/token-login).
 */
export async function loginWithToken(token: string): Promise<AuthResult> {
  const cleanToken = (token || '').trim();
  if (!cleanToken) {
    return { ok: false, error: 'Jeton d\'accès manquant.' };
  }

  try {
    const res = await fetch('/api/auth/token-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ token: cleanToken })
    });
    const data = await safeJson(res);
    if (res.ok && data?.success && data?.user) {
      return { ok: true, user: data.user as AuthUser };
    }
    return {
      ok: false,
      error: data?.error || 'Lien d\'accès invalide ou expiré.'
    };
  } catch {
    return {
      ok: false,
      error: 'Impossible de valider le lien d\'accès.'
    };
  }
}

/**
 * Récupère l'état d'authentification et la configuration OAuth (/api/auth/me).
 */
export async function fetchAuthState(): Promise<AuthState> {
  try {
    const res = await fetch('/api/auth/me', {
      cache: 'no-store',
      credentials: 'include',
      signal: typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
        ? AbortSignal.timeout(8000)
        : undefined
    });
    if (!res.ok) return { user: null, googleOAuthEnabled: false, passwordLoginEnabled: true };
    const data = await safeJson(res);
    return {
      user: data?.authenticated && data?.user ? (data.user as AuthUser) : null,
      googleOAuthEnabled: Boolean(data?.googleOAuthEnabled),
      passwordLoginEnabled: data?.passwordLoginEnabled !== false
    };
  } catch {
    return { user: null, googleOAuthEnabled: false, passwordLoginEnabled: true };
  }
}

/**
 * Récupère la session active depuis le serveur (/api/auth/me).
 */
export async function fetchCurrentSession(): Promise<AuthUser | null> {
  const state = await fetchAuthState();
  return state.user;
}

/**
 * Déconnecte la session active côté serveur (/api/auth/logout).
 */
export async function logoutSession(): Promise<void> {
  customEmailsCache.clear();
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include'
    });
  } catch {
    // Ignore network error on logout
  }
}

/**
 * Définir ou changer le mot de passe d'un utilisateur (/api/auth/set-password).
 */
export async function setUserPassword(email: string, newPassword: string): Promise<AuthResult> {
  const emailLower = normalizeEmail(email);
  if (!emailLower || !newPassword) {
    return { ok: false, error: 'Email et mot de passe requis.' };
  }

  try {
    const res = await fetch('/api/auth/set-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email: emailLower, newPassword })
    });
    const data = await safeJson(res);
    if (res.ok) {
      customEmailsCache.add(emailLower);
      return { ok: true, user: data?.user as AuthUser | undefined };
    }
    return {
      ok: false,
      error: data?.error || (res.status === 401 ? 'Session expirée. Veuillez vous reconnecter.' : `Erreur serveur (${res.status}).`)
    };
  } catch {
    return { ok: false, error: 'Serveur inaccessible.' };
  }
}

/**
 * Réinitialiser le mot de passe d'un utilisateur (/api/auth/reset-password, Admin uniquement).
 */
export async function resetUserPassword(email: string): Promise<AuthResult> {
  const emailLower = normalizeEmail(email);
  if (!emailLower) {
    return { ok: false, error: 'Email requis.' };
  }

  try {
    const res = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email: emailLower })
    });
    const data = await safeJson(res);
    if (res.ok) {
      customEmailsCache.delete(emailLower);
      return { ok: true };
    }
    return {
      ok: false,
      error: data?.error || (res.status === 401 ? 'Session expirée. Veuillez vous reconnecter.' : `Erreur serveur (${res.status}).`)
    };
  } catch {
    return { ok: false, error: 'Serveur inaccessible.' };
  }
}

/**
 * Synchronise la liste des emails disposant d'un mot de passe personnalisé (Admin uniquement).
 */
export async function syncPasswordsStatusFromServer(): Promise<string[]> {
  try {
    const res = await fetch('/api/auth/passwords-status', {
      cache: 'no-store',
      credentials: 'include'
    });
    if (res.ok) {
      const data = await safeJson(res);
      if (data && Array.isArray(data.customEmails)) {
        customEmailsCache.clear();
        const normalized: string[] = [];
        for (const em of data.customEmails) {
          if (typeof em === 'string' && em.trim()) {
            const clean = normalizeEmail(em);
            customEmailsCache.add(clean);
            normalized.push(clean);
          }
        }
        return normalized;
      }
    }
  } catch {
    // Keep existing cache on network failure
  }
  return Array.from(customEmailsCache);
}

/**
 * Vérifie depuis le cache serveur si un utilisateur dispose d'un mot de passe personnalisé.
 */
export function hasCustomPassword(email: string): boolean {
  const emailLower = normalizeEmail(email);
  return emailLower ? customEmailsCache.has(emailLower) : false;
}

/**
 * Génère un lien magique signé côté serveur pour un utilisateur (Admin uniquement).
 */
export async function generateMagicToken(email: string): Promise<string | null> {
  const emailLower = normalizeEmail(email);
  if (!emailLower) return null;

  try {
    const res = await fetch('/api/auth/magic-token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ email: emailLower })
    });
    if (!res.ok) return null;
    const data = await safeJson(res);
    return typeof data?.token === 'string' && data.token ? data.token : null;
  } catch {
    return null;
  }
}

export interface AuthPersistenceStatus {
  mode: 'upstash' | 'gist' | 'disk' | 'ephemeral';
  dataDir: string;
  customPasswordsCount: number;
  savedUsersCount: number;
  lastRemoteSyncAt?: string | null;
  lastRemoteSyncError?: string | null;
}

/**
 * Récupère l'état de persistance des codes et comptes (Admin uniquement).
 */
export async function fetchPersistenceStatus(): Promise<AuthPersistenceStatus | null> {
  try {
    const res = await fetch('/api/auth/persistence-status', {
      cache: 'no-store',
      credentials: 'include'
    });
    if (!res.ok) return null;
    const data = await safeJson(res);
    return data && typeof data.mode === 'string' ? (data as AuthPersistenceStatus) : null;
  } catch {
    return null;
  }
}

/**
 * Télécharge la sauvegarde JSON des accès et hash de mots de passe (Admin uniquement).
 */
export async function fetchAuthBackup(): Promise<{ ok: boolean; data?: any; error?: string }> {
  try {
    const res = await fetch('/api/auth/backup', {
      cache: 'no-store',
      credentials: 'include'
    });
    const data = await safeJson(res);
    if (res.ok && data) {
      return { ok: true, data };
    }
    return { ok: false, error: data?.error || `Erreur serveur (${res.status}).` };
  } catch {
    return { ok: false, error: 'Serveur inaccessible.' };
  }
}

/**
 * Restaure les accès et mots de passe depuis une sauvegarde JSON (Admin uniquement).
 */
export async function restoreAuthBackup(payload: unknown): Promise<{
  ok: boolean;
  restoredPasswords?: number;
  restoredUsers?: number;
  error?: string;
}> {
  try {
    const res = await fetch('/api/auth/restore', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify(payload)
    });
    const data = await safeJson(res);
    if (res.ok && data?.success) {
      await syncPasswordsStatusFromServer();
      return {
        ok: true,
        restoredPasswords: Number(data.restoredPasswords || 0),
        restoredUsers: Number(data.restoredUsers || 0)
      };
    }
    return { ok: false, error: data?.error || `Erreur serveur (${res.status}).` };
  } catch {
    return { ok: false, error: 'Serveur inaccessible.' };
  }
}
