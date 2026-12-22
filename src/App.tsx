import React, { useState, useMemo, useEffect, useRef, useCallback, lazy, Suspense, useDeferredValue } from 'react';
import { SlidersHorizontal, ChevronDown, Loader2, Snowflake } from 'lucide-react';
import { AuthUser, TaskItem, FrigoData, VisiteData, InventaireData } from './types/task';
import {
  CDZ_LIST,
  EMAIL_TO_NAME,
  CdzPermissions,
  DEFAULT_CDZ_PERMISSIONS,
  DEFAULT_MANAGERS,
  ManagerUser,
  ModuleKey,
  isVisitesConfidentialAuthorized,
  isInventaireAuthorized,
  isModuleAllowed,
  isUserAuthorized,
  isRecordAuthorizedForCdz,
  getCdzForSupervisor
} from './data/cdzHierarchy';
import {
  fetchAuthState,
  loginWithToken,
  logoutSession
} from './services/authService';
import { normalizeFrigo, filterFrigos, computeInventaireStatutFrigo, INVENTAIRE_SPARE_PART_LABELS } from './utils/helpers';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { AccessDeniedScreen } from './components/AccessDeniedScreen';
import { LoginScreen } from './components/LoginScreen';
import { ForcePasswordChangeScreen } from './components/ForcePasswordChangeScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { exportTasksExcel, exportFrigosExcel, exportInventaireExcel } from './services/exportService';
import { storageService } from './services/storageService';
import { useAppUpdate } from './hooks/useAppUpdate';
import { UpdateNotificationBanner } from './components/UpdateNotificationBanner';

const OverviewTab = lazy(() => import('./components/OverviewTab').then((m) => ({ default: m.OverviewTab })));
const FrigosTab = lazy(() => import('./components/FrigosTab').then((m) => ({ default: m.FrigosTab })));
const VisitesTab = lazy(() => import('./components/VisitesTab').then((m) => ({ default: m.VisitesTab })));
const InventaireTab = lazy(() => import('./components/InventaireTab').then((m) => ({ default: m.InventaireTab })));
const AccessControlModal = lazy(() => import('./components/AccessControlModal').then((m) => ({ default: m.AccessControlModal })));
const TaskModal = lazy(() => import('./components/TaskModal').then((m) => ({ default: m.TaskModal })));
const AppSheetLinksModal = lazy(() => import('./components/AppSheetLinksModal').then((m) => ({ default: m.AppSheetLinksModal })));
const PWAInstallModal = lazy(() => import('./components/PWAInstallModal').then((m) => ({ default: m.PWAInstallModal })));

const TabLoadingFallback = () => (
  <div className="bg-white border border-slate-200 rounded-2xl p-10 flex items-center justify-center gap-2.5 text-slate-500 text-xs font-medium shadow-xs">
    <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
    <span>Chargement de la vue...</span>
  </div>
);

const SANS_CHEF = '— Non rattaché —';

const toDate = (s?: string) => {
  if (!s) return null;
  const p = s.split('-');
  return new Date(+p[0], +p[1] - 1, +p[2]);
};

function computeTaskFields(rawTasks: TaskItem[]): TaskItem[] {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  return rawTasks.map((t) => {
    const hasServerEstado = typeof t.done === 'boolean' && typeof t.late === 'boolean' && Boolean(t.etat);
    const isDone = hasServerEstado ? Boolean(t.done) : /^termin/i.test(t.statut);
    const e = toDate(t.echeance);
    const isLate = hasServerEstado ? Boolean(t.late) : !isDone && !!e && e < today;
    const etat: 'Terminée' | 'En attente' | 'En retard' = hasServerEstado
      ? (t.etat as 'Terminée' | 'En attente' | 'En retard')
      : isDone
      ? 'Terminée'
      : isLate
      ? 'En retard'
      : 'En attente';
    const rawChef = t.chef ? t.chef.trim() : SANS_CHEF;
    const cdzMatch = getCdzForSupervisor(rawChef);
    const chef = cdzMatch ? cdzMatch.cdzName : rawChef;
    const superviseur = t.superviseur || (cdzMatch ? rawChef : t.demandeur || '');

    const ecart =
      t.ecart !== undefined
        ? t.ecart
        : isDone && t.dateReal && e
        ? Math.round((toDate(t.dateReal)!.getTime() - e.getTime()) / 864e5)
        : null;

    return {
      ...t,
      done: isDone,
      late: isLate,
      etat,
      chef,
      superviseur,
      ecart
    };
  });
}

async function parseJsonSafe(res: Response): Promise<any> {
  let rawText = '';
  try {
    rawText = await res.text();
  } catch (err: any) {
    if (err?.name === 'AbortError') throw err;
    return null;
  }
  if (!rawText) return null;
  try {
    return JSON.parse(rawText);
  } catch {
    return { _parseError: true, _contentType: res.headers.get('content-type') || '' };
  }
}

export default function App() {
  const { hasUpdate, applyUpdate, dismissUpdate } = useAppUpdate();

  // Vue initiale lue UNE SEULE FOIS au montage (?view=tasks | ?view=frigos | ?view=visites)
  const initialRequestedViewRef = useRef<ModuleKey | null>(null);
  const [activeTab, setActiveTab] = useState<ModuleKey>(() => {
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const view = (params.get('view') || params.get('tab') || '').toLowerCase();
        if (view.includes('inventaire')) {
          initialRequestedViewRef.current = 'pInventaire';
        } else if (view.includes('visite')) {
          initialRequestedViewRef.current = 'pVisites';
        } else if (view.includes('frigo') || view === 'freezers') {
          initialRequestedViewRef.current = 'pFrigos';
          return 'pFrigos';
        } else if (view === 'tasks' || view === 'taches' || view === 'overview') {
          initialRequestedViewRef.current = 'pOverview';
          return 'pOverview';
        }
      } catch {}
    }
    return 'pOverview';
  });

  // Authentification serveur (cookie HttpOnly + jeton signé ?token=...)
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [googleOAuthEnabled, setGoogleOAuthEnabled] = useState<boolean>(false);
  const [passwordLoginEnabled, setPasswordLoginEnabled] = useState<boolean>(true);
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(true);
  const [initialLoginEmail, setInitialLoginEmail] = useState<string>('');
  const [authError, setAuthError] = useState<string | null>(null);

  // Mode d'accès actif (initialisé à l'email authentifié ; l'Admin peut prévisualiser un autre périmètre)
  const [accessMode, setAccessMode] = useState<string>('');

  // Datasets (aucune donnée fictive au démarrage)
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [frigoData, setFrigoData] = useState<FrigoData>({ frigos: [], maj: '' });
  const [visiteData, setVisiteData] = useState<VisiteData>({ visites: [], clients: [], maj: '' });
  const [inventaireData, setInventaireData] = useState<InventaireData>({ items: [], maj: '' });
  const [isSyncingOverview, setIsSyncingOverview] = useState<boolean>(false);
  const [isSyncingFrigos, setIsSyncingFrigos] = useState<boolean>(false);
  const [isSyncingVisites, setIsSyncingVisites] = useState<boolean>(false);
  const [isSyncingInventaire, setIsSyncingInventaire] = useState<boolean>(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [frigosError, setFrigosError] = useState<string | null>(null);
  const [visitesError, setVisitesError] = useState<string | null>(null);
  const [inventaireError, setInventaireError] = useState<string | null>(null);

  // Liste des managers et permissions par CDZ/collaborateur
  const [managersList, setManagersList] = useState<ManagerUser[]>(() => {
    return storageService.loadManagersList() || DEFAULT_MANAGERS;
  });
  const [cdzPermissions, setCdzPermissions] = useState<Record<string, CdzPermissions>>(() => {
    return storageService.loadCdzPermissions() || DEFAULT_CDZ_PERMISSIONS;
  });

  const [isAccessModalOpen, setIsAccessModalOpen] = useState<boolean>(false);
  const [isAppSheetLinksOpen, setIsAppSheetLinksOpen] = useState<boolean>(false);
  const [isTaskModalOpen, setIsTaskModalOpen] = useState<boolean>(false);
  const [viewingTask, setViewingTask] = useState<TaskItem | null>(null);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState<boolean>(false);
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState<boolean>(false);

  const [lastMaj, setLastMaj] = useState<string>(() => {
    return storageService.loadLastMaj() || '';
  });
  const [isSyncingDrive, setIsSyncingDrive] = useState<boolean>(false);
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const overviewAbortRef = useRef<AbortController | null>(null);
  const overviewBgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const overviewBgRetryCountRef = useRef<number>(0);
  const frigosAbortRef = useRef<AbortController | null>(null);
  const frigosBgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frigosBgRetryCountRef = useRef<number>(0);
  const visitesAbortRef = useRef<AbortController | null>(null);
  const visitesBgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const visitesBgRetryCountRef = useRef<number>(0);
  const inventaireAbortRef = useRef<AbortController | null>(null);
  const inventaireBgTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inventaireBgRetryCountRef = useRef<number>(0);
  const hasFetchedVisitesRef = useRef<boolean>(false);
  const hasFetchedInventaireRef = useRef<boolean>(false);
  const visitesServerLoadedRef = useRef<boolean>(false);
  const inventaireServerLoadedRef = useRef<boolean>(false);
  const lastTabSyncAtRef = useRef<Record<string, number>>({});
  const tasksLenRef = useRef<number>(0);
  const frigosLenRef = useRef<number>(0);
  const visitesLenRef = useRef<number>(0);
  const inventaireLenRef = useRef<number>(0);
  const activeTabRef = useRef<ModuleKey>(activeTab);
  const refreshAbortRef = useRef<AbortController | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  tasksLenRef.current = tasks.length;
  frigosLenRef.current = frigoData.frigos.length;
  visitesLenRef.current = visiteData.clients.length + visiteData.visites.length;
  inventaireLenRef.current = inventaireData.items.length;
  activeTabRef.current = activeTab;

  const showSyncFeedback = useCallback((next: { type: 'success' | 'error'; message: string }, durationMs = 8000) => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setSyncFeedback(next);
    feedbackTimerRef.current = setTimeout(() => {
      setSyncFeedback(null);
      feedbackTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (overviewBgTimerRef.current) clearTimeout(overviewBgTimerRef.current);
      if (frigosBgTimerRef.current) clearTimeout(frigosBgTimerRef.current);
      if (visitesBgTimerRef.current) clearTimeout(visitesBgTimerRef.current);
      if (inventaireBgTimerRef.current) clearTimeout(inventaireBgTimerRef.current);
      if (refreshAbortRef.current) refreshAbortRef.current.abort();
      if (overviewAbortRef.current) overviewAbortRef.current.abort();
      if (frigosAbortRef.current) frigosAbortRef.current.abort();
      if (visitesAbortRef.current) visitesAbortRef.current.abort();
      if (inventaireAbortRef.current) inventaireAbortRef.current.abort();
    };
  }, []);

  // Filtres Overview
  const [filterChefs, setFilterChefs] = useState<string[]>([]);
  const [filterSuperviseurs, setFilterSuperviseurs] = useState<string[]>([]);
  const [filterCdrs, setFilterCdrs] = useState<string[]>([]);
  const [filterTitres, setFilterTitres] = useState<string[]>([]);
  const [filterEtats, setFilterEtats] = useState<string[]>([]);
  const [filterDemandeurs, setFilterDemandeurs] = useState<string[]>([]);
  const [filterFid, setFilterFid] = useState<string>('');
  const [filterFrom, setFilterFrom] = useState<string>('');
  const [filterTo, setFilterTo] = useState<string>('');
  const [filterCaMin, setFilterCaMin] = useState<string>('');
  const [filterCaMax, setFilterCaMax] = useState<string>('');
  const [filterSearch, setFilterSearch] = useState<string>('');

  // Filtres Frigos
  const [zSerial, setZSerial] = useState<string>('');
  const [zStatuts, setZStatuts] = useState<string[]>([]);
  const [zAnnees, setZAnnees] = useState<string[]>([]);
  const [zContrats, setZContrats] = useState<string[]>([]);
  const [zReps, setZReps] = useState<string[]>([]);
  const [zSups, setZSups] = useState<string[]>([]);
  const [zChefs, setZChefs] = useState<string[]>([]);
  const [zRisques, setZRisques] = useState<string[]>([]);
  const [zActions, setZActions] = useState<string[]>([]);

  // Filtres Visites Confidentielles
  const [vDateFrom, setVDateFrom] = useState<string>('');
  const [vDateTo, setVDateTo] = useState<string>('');
  const [vChefs, setVChefs] = useState<string[]>([]);
  const [vCdrs, setVCdrs] = useState<string[]>([]);
  const [vReps, setVReps] = useState<string[]>([]);
  const [vStatutsClient, setVStatutsClient] = useState<string[]>([]);
  const [vClasses, setVClasses] = useState<string[]>([]);
  const [vConformites, setVConformites] = useState<string[]>([]);
  const [vVisiteurs, setVVisiteurs] = useState<string[]>([]);
  const [vSearch, setVSearch] = useState<string>('');

  // Filtres Inventaire Frigos (Direction & Logistique)
  const [iSearch, setISearch] = useState<string>('');
  const [iDateFrom, setIDateFrom] = useState<string>('');
  const [iDateTo, setIDateTo] = useState<string>('');
  const [iDepots, setIDepots] = useState<string[]>([]);
  const [iHabillages, setIHabillages] = useState<string[]>([]);
  const [iEtats, setIEtats] = useState<string[]>([]);
  const [iStatutsFrigo, setIStatutsFrigo] = useState<string[]>([]);
  const [iStatuts, setIStatuts] = useState<string[]>([]);
  const [iUsers, setIUsers] = useState<string[]>([]);
  const [iPieces, setIPieces] = useState<string[]>([]);

  const deferredSearch = useDeferredValue(filterSearch);
  const deferredZSerial = useDeferredValue(zSerial);
  const deferredVSearch = useDeferredValue(vSearch);
  const deferredISearch = useDeferredValue(iSearch);

  const applyAuthenticatedUser = useCallback((user: AuthUser) => {
    const emailLower = user.email.trim().toLowerCase();
    void storageService.ensureUserScope(emailLower);
    setAuthUser(user);
    setAuthError(null);
    setAccessMode(emailLower);

    // Appliquer ?view= une seule fois après authentification si autorisé
    if (initialRequestedViewRef.current) {
      const requested = initialRequestedViewRef.current;
      initialRequestedViewRef.current = null;
      if (requested === 'pVisites') {
        if (user.canAccessVisites && isVisitesConfidentialAuthorized(emailLower)) {
          setActiveTab('pVisites');
          return;
        }
      } else if (requested === 'pInventaire') {
        if (
          user.isAdmin ||
          user.canAccessInventaire ||
          user.allowedModules.includes('pInventaire') ||
          isInventaireAuthorized(emailLower)
        ) {
          setActiveTab('pInventaire');
          return;
        }
      } else if (user.isAdmin || user.allowedModules.includes(requested)) {
        setActiveTab(requested);
        return;
      }
    }

    if (!user.isAdmin && user.allowedModules.length > 0 && !user.allowedModules.includes('pOverview')) {
      setActiveTab(user.allowedModules[0]);
    }
  }, []);

  // Vérification initiale de la session serveur (/api/auth/me ou ?token=...)
  useEffect(() => {
    let cancelled = false;

    async function bootstrapSession() {
      setIsCheckingSession(true);
      try {
        const params = new URLSearchParams(window.location.search);
        const token = params.get('token');
        const oauthError = params.get('auth_error');
        const urlUser = params.get('user') || params.get('login') || params.get('auth') || params.get('email');

        // ?user= pré-remplit uniquement l'email de connexion (jamais d'auto-login)
        if (urlUser && urlUser.trim()) {
          setInitialLoginEmail(urlUser.trim().toLowerCase());
        }

        if (oauthError && oauthError.trim()) {
          try {
            params.delete('auth_error');
            const qs = params.toString();
            const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash || ''}`;
            window.history.replaceState({}, '', cleanUrl);
          } catch {}
          if (!cancelled) {
            setAuthError(oauthError.trim());
          }
        }

        if (token && token.trim()) {
          const result = await loginWithToken(token.trim());
          // Retirer le token sensible de la barre d'adresse
          try {
            params.delete('token');
            const qs = params.toString();
            const cleanUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash || ''}`;
            window.history.replaceState({}, '', cleanUrl);
          } catch {}

          if (!cancelled) {
            if (result.ok && result.user) {
              applyAuthenticatedUser(result.user);
            } else {
              setAuthError(result.error || "Le lien d'accès est invalide ou expiré. Veuillez vous connecter.");
            }
          }
        }

        const authState = await fetchAuthState();
        if (!cancelled) {
          setGoogleOAuthEnabled(authState.googleOAuthEnabled);
          setPasswordLoginEnabled(authState.passwordLoginEnabled);
          if (authState.user) {
            applyAuthenticatedUser(authState.user);
          }
        }
      } catch {
        // Reste sur LoginScreen
      } finally {
        if (!cancelled) {
          setIsCheckingSession(false);
        }
      }
    }

    bootstrapSession();
    return () => {
      cancelled = true;
    };
  }, [applyAuthenticatedUser]);

  // L'Admin authentifié conserve son panneau Admin même lorsqu'il prévisualise un autre profil
  const isAdmin = Boolean(authUser?.isAdmin);

  // Accès au module Visites Clients selon le périmètre affiché (strictement les 3 comptes confidentiels)
  const canAccessVisites = useMemo(() => isVisitesConfidentialAuthorized(accessMode), [accessMode]);

  // Accès au module Inventaire Frigos (Directeurs & Service Logistique)
  const canAccessInventaire = useMemo(() => {
    if (!authUser || !accessMode) return false;
    const em = accessMode.trim().toLowerCase();
    if (isAdmin && em === authUser.email.toLowerCase()) return true;
    if (isInventaireAuthorized(em, cdzPermissions)) return true;
    if (!isAdmin && em === authUser.email.toLowerCase()) {
      return Boolean(authUser.canAccessInventaire) || authUser.allowedModules.includes('pInventaire');
    }
    const perm = cdzPermissions[em] || DEFAULT_CDZ_PERMISSIONS[em];
    if (perm && Array.isArray(perm.allowedModules)) {
      return perm.allowedModules.includes('pInventaire');
    }
    return false;
  }, [authUser, isAdmin, accessMode, cdzPermissions]);

  const canExport = isAdmin || (activeTab === 'pInventaire' && canAccessInventaire);

  const managerEmails = useMemo(
    () => (managersList || []).map((m) => m?.email).filter(Boolean) as string[],
    [managersList]
  );

  const isGlobalUser = useMemo(() => {
    if (!authUser || !accessMode) return false;
    const em = accessMode.trim().toLowerCase();
    if (!isAdmin && em === authUser.email.toLowerCase()) {
      return Boolean(authUser.isGlobalManager);
    }
    const perm = cdzPermissions[em];
    if (perm && perm.isGlobalManager !== undefined) {
      return perm.isGlobalManager === true;
    }
    return (managersList || []).some((m) => m?.email && m.email.toLowerCase() === em);
  }, [authUser, isAdmin, accessMode, cdzPermissions, managersList]);

  const isManager = isGlobalUser || (isAdmin && accessMode.toLowerCase() === authUser?.email.toLowerCase());

  const isAuthorized = useMemo(() => {
    if (!authUser || !accessMode) return false;
    if (!isAdmin && accessMode.trim().toLowerCase() === authUser.email.toLowerCase()) {
      return true;
    }
    return isUserAuthorized(accessMode, managersList, cdzPermissions);
  }, [authUser, isAdmin, accessMode, managersList, cdzPermissions]);

  const handleSaveCdzPermissions = async (updated: Record<string, CdzPermissions>): Promise<boolean> => {
    setCdzPermissions(updated);
    return await storageService.saveCdzPermissions(updated);
  };

  const handleSaveManagersList = async (updated: ManagerUser[]): Promise<boolean> => {
    setManagersList(updated);
    return await storageService.saveManagersList(updated);
  };

  const handleAccessModeChange = (mode: string) => {
    const cleanMode = (mode || '').trim().toLowerCase();
    setAccessMode(cleanMode);
    const perm = cdzPermissions[cleanMode] || DEFAULT_CDZ_PERMISSIONS[cleanMode];
    const isGlobal =
      (perm && perm.isGlobalManager !== undefined
        ? perm.isGlobalManager === true
        : (managersList || []).some((m) => m?.email && m.email.toLowerCase() === cleanMode));

    if (!isGlobal) {
      const cdz = CDZ_LIST.find((c) => c?.email && c.email.toLowerCase() === cleanMode);
      if (cdz) {
        setFilterChefs([cdz.name.trim().toUpperCase()]);
        setZChefs([]);
      } else {
        setFilterChefs([]);
        setZChefs([]);
      }
    } else {
      setFilterChefs([]);
      setZChefs([]);
    }
    if (perm && Array.isArray(perm.allowedModules) && perm.allowedModules.length > 0) {
      const targetMods = [...perm.allowedModules];
      if (isInventaireAuthorized(cleanMode, cdzPermissions) && !targetMods.includes('pInventaire')) {
        targetMods.push('pInventaire');
      }
      if (!targetMods.includes(activeTab)) {
        setActiveTab(targetMods[0] || 'pOverview');
      }
    }
  };

  const handleSessionExpired = useCallback(() => {
    if (refreshAbortRef.current) refreshAbortRef.current.abort();
    if (overviewAbortRef.current) overviewAbortRef.current.abort();
    if (frigosAbortRef.current) frigosAbortRef.current.abort();
    if (visitesAbortRef.current) visitesAbortRef.current.abort();
    if (inventaireAbortRef.current) inventaireAbortRef.current.abort();
    if (overviewBgTimerRef.current) {
      clearTimeout(overviewBgTimerRef.current);
      overviewBgTimerRef.current = null;
    }
    if (frigosBgTimerRef.current) {
      clearTimeout(frigosBgTimerRef.current);
      frigosBgTimerRef.current = null;
    }
    if (visitesBgTimerRef.current) {
      clearTimeout(visitesBgTimerRef.current);
      visitesBgTimerRef.current = null;
    }
    if (inventaireBgTimerRef.current) {
      clearTimeout(inventaireBgTimerRef.current);
      inventaireBgTimerRef.current = null;
    }
    hasFetchedVisitesRef.current = false;
    hasFetchedInventaireRef.current = false;
    visitesServerLoadedRef.current = false;
    inventaireServerLoadedRef.current = false;
    lastTabSyncAtRef.current = {};
    void storageService.clearAll();
    setInitialLoginEmail((prev) => prev || authUser?.email || '');
    setAuthError('Votre session a expiré. Veuillez vous reconnecter.');
    setAuthUser(null);
    setAccessMode('');
    setTasks([]);
    setFrigoData({ frigos: [], maj: '' });
    setVisiteData({ visites: [], clients: [], maj: '' });
    setInventaireData({ items: [], maj: '' });
    setSyncFeedback(null);
    setOverviewError(null);
    setFrigosError(null);
    setVisitesError(null);
    setInventaireError(null);
    setIsSyncingDrive(false);
    setIsSyncingOverview(false);
    setIsSyncingFrigos(false);
    setIsSyncingVisites(false);
    setIsSyncingInventaire(false);
  }, [authUser?.email]);

  const handleLogout = useCallback(async () => {
    if (refreshAbortRef.current) refreshAbortRef.current.abort();
    if (overviewAbortRef.current) overviewAbortRef.current.abort();
    if (frigosAbortRef.current) frigosAbortRef.current.abort();
    if (visitesAbortRef.current) visitesAbortRef.current.abort();
    if (inventaireAbortRef.current) inventaireAbortRef.current.abort();
    if (overviewBgTimerRef.current) {
      clearTimeout(overviewBgTimerRef.current);
      overviewBgTimerRef.current = null;
    }
    if (frigosBgTimerRef.current) {
      clearTimeout(frigosBgTimerRef.current);
      frigosBgTimerRef.current = null;
    }
    if (visitesBgTimerRef.current) {
      clearTimeout(visitesBgTimerRef.current);
      visitesBgTimerRef.current = null;
    }
    if (inventaireBgTimerRef.current) {
      clearTimeout(inventaireBgTimerRef.current);
      inventaireBgTimerRef.current = null;
    }
    hasFetchedVisitesRef.current = false;
    hasFetchedInventaireRef.current = false;
    visitesServerLoadedRef.current = false;
    inventaireServerLoadedRef.current = false;
    lastTabSyncAtRef.current = {};
    await logoutSession();
    await storageService.clearAll();
    setAuthUser(null);
    setAccessMode('');
    setAuthError(null);
    setTasks([]);
    setFrigoData({ frigos: [], maj: '' });
    setVisiteData({ visites: [], clients: [], maj: '' });
    setInventaireData({ items: [], maj: '' });
    setOverviewError(null);
    setFrigosError(null);
    setVisitesError(null);
    setInventaireError(null);
    setIsSyncingOverview(false);
    setIsSyncingFrigos(false);
    setIsSyncingVisites(false);
    setIsSyncingInventaire(false);
    setLastMaj('');
    setSyncFeedback(null);
    setIsAccessModalOpen(false);
    setIsAppSheetLinksOpen(false);
    setIsInstallModalOpen(false);
    setIsTaskModalOpen(false);
    setViewingTask(null);
    setActiveTab('pOverview');
  }, []);

  // Synchronisation des permissions CDZ et des Managers depuis le serveur (Admin uniquement : les autres profils utilisent /api/auth/me)
  useEffect(() => {
    if (!authUser || !authUser.isAdmin) return;
    let cancelled = false;

    storageService.fetchCdzPermissions().then((perms) => {
      if (!cancelled && perms) setCdzPermissions(perms);
    });
    storageService.fetchManagersList().then((mgrs) => {
      if (!cancelled && mgrs) {
        const merged = [...mgrs];
        DEFAULT_MANAGERS.forEach((dm) => {
          if (!merged.some((m) => m?.email && m.email.toLowerCase() === dm.email.toLowerCase())) {
            merged.push(dm);
          }
        });
        setManagersList(merged);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [authUser]);

  // Garde-fou automatique : si un utilisateur n'est pas autorisé sur l'onglet actif
  useEffect(() => {
    if (!authUser || !accessMode) return;
    if (activeTab === 'pVisites' && !canAccessVisites) {
      setActiveTab(authUser.allowedModules[0] || (canAccessInventaire ? 'pInventaire' : 'pOverview'));
      return;
    }
    if (activeTab === 'pInventaire' && !canAccessInventaire) {
      setActiveTab(authUser.allowedModules[0] || 'pOverview');
      return;
    }
    if (!isAdmin) {
      const allowedSet = new Set<ModuleKey>(authUser.allowedModules);
      if (canAccessInventaire) allowedSet.add('pInventaire');
      if (!allowedSet.has(activeTab)) {
        setActiveTab(authUser.allowedModules[0] || (canAccessInventaire ? 'pInventaire' : 'pOverview'));
      }
    }
  }, [authUser, accessMode, isAdmin, activeTab, canAccessVisites, canAccessInventaire]);

  // Synchronisation confidentielle des Visites Clients (à la demande + ETag 304)
  const syncVisitesFromServer = useCallback(async (showFeedback = false) => {
    if (!authUser || !isVisitesConfidentialAuthorized(accessMode)) return;

    if (visitesAbortRef.current) {
      visitesAbortRef.current.abort();
    }
    const controller = new AbortController();
    visitesAbortRef.current = controller;

    setIsSyncingVisites(true);
    setVisitesError(null);
    try {
      const forceParam = showFeedback ? '&force=1' : '';
      const headers: Record<string, string> = {};
      if (!showFeedback && visitesLenRef.current > 0) {
        const savedEtag = storageService.loadSyncEtag('visites');
        if (savedEtag) headers['If-None-Match'] = savedEtag;
      }
      const res = await fetch(`/api/sync-drive?type=visites${forceParam}`, {
        credentials: 'include',
        headers,
        signal: controller.signal
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      hasFetchedVisitesRef.current = true;
      lastTabSyncAtRef.current.pVisites = Date.now();
      if (res.status === 304) {
        visitesServerLoadedRef.current = true;
        setVisitesError(null);
        return;
      }
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        if (controller.signal.aborted) return;
        const fallbackMsg = data?._parseError
          ? `Réponse invalide du serveur (${res.status}). Appuyez sur Réessayer.`
          : `Erreur serveur (${res.status}) lors de la synchronisation Visites Clients.`;
        throw new Error(data?.error || fallbackMsg);
      }
      const etag = res.headers.get('ETag');
      if (etag) storageService.saveSyncEtag('visites', etag);
      const nextVisData: VisiteData = {
        visites: data.visites || [],
        clients: data.clients || [],
        maj: data.maj || '',
        totalVisites: data.totalVisites,
        totalClients: data.totalClients
      };
      visitesServerLoadedRef.current = true;
      setVisiteData(nextVisData);
      setVisitesError(null);
      await storageService.saveVisitesData(nextVisData);
      if (visitesBgTimerRef.current) {
        clearTimeout(visitesBgTimerRef.current);
        visitesBgTimerRef.current = null;
      }
      if (data.backgroundRefreshing && !showFeedback && visitesBgRetryCountRef.current < 2) {
        visitesBgRetryCountRef.current += 1;
        visitesBgTimerRef.current = setTimeout(() => {
          syncVisitesFromServer(false);
        }, 7000);
      } else if (!data.backgroundRefreshing) {
        visitesBgRetryCountRef.current = 0;
      }
      if (showFeedback) {
        showSyncFeedback({
          type: 'success',
          message: `Visites synchronisées : ${nextVisData.visites.length.toLocaleString('fr-FR')} visites rapprochées avec ${nextVisData.clients.length.toLocaleString('fr-FR')} clients Base.`
        });
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      hasFetchedVisitesRef.current = true;
      const errMsg = err?.message || 'Impossible de charger les Visites Clients depuis le serveur.';
      setVisitesError(errMsg);
      if (showFeedback) {
        showSyncFeedback({ type: 'error', message: errMsg });
      }
    } finally {
      if (visitesAbortRef.current === controller) {
        visitesAbortRef.current = null;
        setIsSyncingVisites(false);
      }
    }
  }, [authUser, accessMode, showSyncFeedback, handleSessionExpired]);

  // Hydratation IndexedDB des Visites Clients (sans requête réseau tant que l'onglet n'est pas ouvert)
  useEffect(() => {
    if (!authUser || !canAccessVisites) {
      setVisiteData({ visites: [], clients: [], maj: '' });
      if (!authUser) {
        storageService.clearVisitesData();
      }
      return;
    }
    if (authUser.mustChangePassword) return;
    let cancelled = false;

    storageService.loadVisitesData().then((cached) => {
      if (!cancelled && !visitesServerLoadedRef.current && cached && (cached.visites?.length > 0 || cached.clients?.length > 0)) {
        setVisiteData(cached);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [authUser, canAccessVisites]);

  // Chargement à la demande lorsque l'utilisateur ouvre ou revient sur l'onglet Visites
  useEffect(() => {
    if (activeTab !== 'pVisites' || !authUser || authUser.mustChangePassword || !canAccessVisites) return;
    if (isSyncingVisites || visitesError) return;
    const isEmpty = visiteData.clients.length === 0 && visiteData.visites.length === 0;
    const lastTs = lastTabSyncAtRef.current.pVisites || 0;
    const isStale = Date.now() - lastTs > 5 * 60 * 1000;
    if ((!hasFetchedVisitesRef.current && isEmpty) || isStale) {
      syncVisitesFromServer(false);
    }
  }, [
    activeTab,
    authUser,
    canAccessVisites,
    isSyncingVisites,
    visitesError,
    visiteData.clients.length,
    visiteData.visites.length,
    syncVisitesFromServer
  ]);

  // Synchronisation de l'Inventaire Frigos (Directeurs & Service Logistique, à la demande + ETag 304)
  const syncInventaireFromServer = useCallback(async (showFeedback = false) => {
    if (!authUser || !canAccessInventaire) return;

    if (inventaireAbortRef.current) {
      inventaireAbortRef.current.abort();
    }
    const controller = new AbortController();
    inventaireAbortRef.current = controller;

    setIsSyncingInventaire(true);
    setInventaireError(null);
    try {
      const forceParam = showFeedback ? '&force=1' : '';
      const headers: Record<string, string> = {};
      if (!showFeedback && inventaireLenRef.current > 0) {
        const savedEtag = storageService.loadSyncEtag('inventaire');
        if (savedEtag) headers['If-None-Match'] = savedEtag;
      }
      const res = await fetch(`/api/sync-drive?type=inventaire${forceParam}`, {
        credentials: 'include',
        headers,
        signal: controller.signal
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      hasFetchedInventaireRef.current = true;
      lastTabSyncAtRef.current.pInventaire = Date.now();
      if (res.status === 304) {
        inventaireServerLoadedRef.current = true;
        setInventaireError(null);
        return;
      }
      const data = await parseJsonSafe(res);
      if (!res.ok || !data?.success) {
        if (controller.signal.aborted) return;
        const fallbackMsg = data?._parseError
          ? `Réponse invalide du serveur (${res.status}). Appuyez sur Réessayer.`
          : `Erreur serveur (${res.status}) lors de la synchronisation Inventaire Frigos.`;
        throw new Error(data?.error || fallbackMsg);
      }
      const etag = res.headers.get('ETag');
      if (etag) storageService.saveSyncEtag('inventaire', etag);
      const nextInvData: InventaireData = {
        items: (data.items || []).map(computeInventaireStatutFrigo),
        maj: data.maj || '',
        total: data.total,
        source: data.source
      };
      inventaireServerLoadedRef.current = true;
      setInventaireData(nextInvData);
      setInventaireError(null);
      await storageService.saveInventaireData(nextInvData);
      if (inventaireBgTimerRef.current) {
        clearTimeout(inventaireBgTimerRef.current);
        inventaireBgTimerRef.current = null;
      }
      if (data.backgroundRefreshing && !showFeedback && inventaireBgRetryCountRef.current < 2) {
        inventaireBgRetryCountRef.current += 1;
        inventaireBgTimerRef.current = setTimeout(() => {
          syncInventaireFromServer(false);
        }, 7000);
      } else if (!data.backgroundRefreshing) {
        inventaireBgRetryCountRef.current = 0;
      }
      if (showFeedback) {
        showSyncFeedback({
          type: 'success',
          message: `Inventaire synchronisé : ${nextInvData.items.length.toLocaleString('fr-FR')} contrôles frigos chargés.`
        });
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      hasFetchedInventaireRef.current = true;
      const errMsg = err?.message || "Impossible de charger l'Inventaire Frigos depuis le serveur.";
      setInventaireError(errMsg);
      if (showFeedback) {
        showSyncFeedback({ type: 'error', message: errMsg });
      }
    } finally {
      if (inventaireAbortRef.current === controller) {
        inventaireAbortRef.current = null;
        setIsSyncingInventaire(false);
      }
    }
  }, [authUser, canAccessInventaire, showSyncFeedback, handleSessionExpired]);

  // Hydratation IndexedDB de l'Inventaire Frigos (sans requête réseau tant que l'onglet n'est pas ouvert)
  useEffect(() => {
    if (!authUser || !canAccessInventaire) {
      setInventaireData({ items: [], maj: '' });
      if (!authUser) {
        storageService.clearInventaireData();
      }
      return;
    }
    if (authUser.mustChangePassword) return;
    let cancelled = false;

    storageService.loadInventaireData().then((cached) => {
      if (!cancelled && !inventaireServerLoadedRef.current && cached && Array.isArray(cached.items) && cached.items.length > 0) {
        setInventaireData({ ...cached, items: cached.items.map(computeInventaireStatutFrigo) });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [authUser, canAccessInventaire]);

  // Chargement à la demande lorsque l'utilisateur ouvre ou revient sur Inventaire
  useEffect(() => {
    if (activeTab !== 'pInventaire' || !authUser || authUser.mustChangePassword || !canAccessInventaire) return;
    if (isSyncingInventaire || inventaireError) return;
    const isEmpty = inventaireData.items.length === 0;
    const lastTs = lastTabSyncAtRef.current.pInventaire || 0;
    const isStale = Date.now() - lastTs > 5 * 60 * 1000;
    if ((!hasFetchedInventaireRef.current && isEmpty) || isStale) {
      syncInventaireFromServer(false);
    }
  }, [
    activeTab,
    authUser,
    canAccessInventaire,
    isSyncingInventaire,
    inventaireError,
    inventaireData.items.length,
    syncInventaireFromServer
  ]);

  // Synchronisation Overview (Tâches) avec ETag 304
  const syncOverviewFromServer = useCallback(async (showFeedback = false) => {
    if (!authUser || authUser.mustChangePassword) return;
    if (!authUser.isAdmin && !authUser.allowedModules.includes('pOverview')) return;

    if (overviewAbortRef.current) {
      overviewAbortRef.current.abort();
    }
    const controller = new AbortController();
    overviewAbortRef.current = controller;

    setIsSyncingOverview(true);
    setOverviewError(null);
    try {
      const storedTasksId = authUser.isAdmin && showFeedback ? storageService.loadTasksFileId() : '';
      const baseEndpoint = storedTasksId
        ? `/api/sync-drive?type=overview&tasksFileId=${encodeURIComponent(storedTasksId)}`
        : '/api/sync-drive?type=overview';
      const url = showFeedback ? `${baseEndpoint}&force=1` : baseEndpoint;
      const headers: Record<string, string> = {};
      if (!showFeedback && tasksLenRef.current > 0) {
        const savedEtag = storageService.loadSyncEtag('overview');
        if (savedEtag) headers['If-None-Match'] = savedEtag;
      }

      const res = await fetch(url, {
        credentials: 'include',
        headers,
        signal: controller.signal
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      lastTabSyncAtRef.current.pOverview = Date.now();
      if (res.status === 304) {
        setOverviewError(null);
        return;
      }
      const data = await parseJsonSafe(res);
      if (controller.signal.aborted) return;
      if (!res.ok || !data?.success) {
        const msg = data?._parseError
          ? `Réponse invalide lors de la synchronisation des tâches (${res.status}).`
          : (data?.error || `Erreur sync overview (${res.status})`);
        throw new Error(msg);
      }
      const etag = res.headers.get('ETag');
      if (etag) storageService.saveSyncEtag('overview', etag);
      setOverviewError(null);
      if (data.tasks) {
        const computed = computeTaskFields(data.tasks);
        setTasks(computed);
        storageService.saveTasks(computed).catch(() => {});
        if (data.maj) {
          setLastMaj(data.maj);
          storageService.saveLastMaj(data.maj);
        }
        if (showFeedback) {
          showSyncFeedback({
            type: 'success',
            message: `Synchronisation réussie : ${data.tasks.length.toLocaleString('fr-FR')} tâches chargées.`
          });
        }
      }
      if (overviewBgTimerRef.current) {
        clearTimeout(overviewBgTimerRef.current);
        overviewBgTimerRef.current = null;
      }
      if (data.backgroundRefreshing && !showFeedback && overviewBgRetryCountRef.current < 1) {
        overviewBgRetryCountRef.current += 1;
        overviewBgTimerRef.current = setTimeout(() => {
          syncOverviewFromServer(false);
        }, 7000);
      } else if (!data.backgroundRefreshing) {
        overviewBgRetryCountRef.current = 0;
      }
    } catch (e: any) {
      if (e?.name === 'AbortError' || controller.signal.aborted) return;
      const errMsg = e?.message || 'Erreur lors de la synchronisation des tâches.';
      setOverviewError(errMsg);
      if (showFeedback) {
        showSyncFeedback({ type: 'error', message: `Échec de synchronisation : ${errMsg}` }, 10000);
      }
    } finally {
      if (overviewAbortRef.current === controller) {
        overviewAbortRef.current = null;
        setIsSyncingOverview(false);
      }
    }
  }, [authUser, showSyncFeedback, handleSessionExpired]);

  // Synchronisation Frigos avec ETag 304
  const syncFrigosFromServer = useCallback(async (showFeedback = false) => {
    if (!authUser || authUser.mustChangePassword) return;
    if (!authUser.isAdmin && !authUser.allowedModules.includes('pFrigos')) return;

    if (frigosAbortRef.current) {
      frigosAbortRef.current.abort();
    }
    const controller = new AbortController();
    frigosAbortRef.current = controller;

    setIsSyncingFrigos(true);
    setFrigosError(null);
    try {
      const url = showFeedback ? '/api/sync-drive?type=frigos&force=1' : '/api/sync-drive?type=frigos';
      const headers: Record<string, string> = {};
      if (!showFeedback && frigosLenRef.current > 0) {
        const savedEtag = storageService.loadSyncEtag('frigos');
        if (savedEtag) headers['If-None-Match'] = savedEtag;
      }

      const res = await fetch(url, {
        credentials: 'include',
        headers,
        signal: controller.signal
      });
      if (res.status === 401) {
        handleSessionExpired();
        return;
      }
      lastTabSyncAtRef.current.pFrigos = Date.now();
      if (res.status === 304) {
        setFrigosError(null);
        return;
      }
      const data = await parseJsonSafe(res);
      if (controller.signal.aborted) return;
      if (!res.ok || !data?.success) {
        const msg = data?._parseError
          ? `Réponse invalide lors de la synchronisation frigos (${res.status}).`
          : (data?.error || `Erreur sync frigos (${res.status})`);
        throw new Error(msg);
      }
      const etag = res.headers.get('ETag');
      if (etag) storageService.saveSyncEtag('frigos', etag);
      setFrigosError(null);
      if (data.frigos) {
        const normData = { frigos: data.frigos.map(normalizeFrigo), maj: data.maj };
        setFrigoData(normData);
        storageService.saveFrigos(normData).catch(() => {});
        if (data.maj) {
          setLastMaj(data.maj);
          storageService.saveLastMaj(data.maj);
        }
        if (showFeedback) {
          showSyncFeedback({
            type: 'success',
            message: `Synchronisation réussie : ${data.frigos.length.toLocaleString('fr-FR')} frigos chargés.`
          });
        }
      }
      if (frigosBgTimerRef.current) {
        clearTimeout(frigosBgTimerRef.current);
        frigosBgTimerRef.current = null;
      }
      if (data.backgroundRefreshing && !showFeedback && frigosBgRetryCountRef.current < 1) {
        frigosBgRetryCountRef.current += 1;
        frigosBgTimerRef.current = setTimeout(() => {
          syncFrigosFromServer(false);
        }, 7000);
      } else if (!data.backgroundRefreshing) {
        frigosBgRetryCountRef.current = 0;
      }
    } catch (e: any) {
      if (e?.name === 'AbortError' || controller.signal.aborted) return;
      const errMsg = e?.message || 'Erreur lors de la synchronisation des frigos.';
      setFrigosError(errMsg);
      if (showFeedback) {
        showSyncFeedback({ type: 'error', message: `Échec de synchronisation : ${errMsg}` }, 10000);
      }
    } finally {
      if (frigosAbortRef.current === controller) {
        frigosAbortRef.current = null;
        setIsSyncingFrigos(false);
      }
    }
  }, [authUser, showSyncFeedback, handleSessionExpired]);

  // Hydratation IndexedDB (uniquement pour les modules autorisés) + synchro périodique de l'onglet actif
  useEffect(() => {
    if (!authUser || authUser.mustChangePassword) return;

    let cancelled = false;
    const allowOverview = Boolean(authUser.isAdmin || authUser.allowedModules.includes('pOverview'));
    const allowFrigos = Boolean(authUser.isAdmin || authUser.allowedModules.includes('pFrigos'));

    async function hydrateAuthorizedCaches() {
      try {
        const [savedTasks, savedFrigos] = await Promise.all([
          allowOverview ? storageService.loadTasks() : Promise.resolve(null),
          allowFrigos ? storageService.loadFrigos() : Promise.resolve(null)
        ]);

        if (!cancelled && savedTasks && savedTasks.length > 0 && tasksLenRef.current === 0) {
          setTasks(computeTaskFields(savedTasks));
        }
        if (!cancelled && savedFrigos && savedFrigos.frigos && savedFrigos.frigos.length > 0 && frigosLenRef.current === 0) {
          setFrigoData({ ...savedFrigos, frigos: savedFrigos.frigos.map(normalizeFrigo) });
        }

        const maj = storageService.loadLastMaj();
        if (!cancelled && maj) setLastMaj(maj);
      } catch (e) {
        console.warn('Erreur hydratation cache:', e);
      }
    }

    hydrateAuthorizedCaches();

    const syncCurrentActiveTab = () => {
      if (cancelled || (typeof document !== 'undefined' && document.hidden)) return;
      const curTab = activeTabRef.current;
      if (curTab === 'pOverview' && allowOverview) {
        void syncOverviewFromServer(false);
      } else if (curTab === 'pFrigos' && allowFrigos) {
        void syncFrigosFromServer(false);
      } else if (curTab === 'pVisites' && canAccessVisites) {
        void syncVisitesFromServer(false);
      } else if (curTab === 'pInventaire' && canAccessInventaire) {
        void syncInventaireFromServer(false);
      }
    };

    const syncInterval = setInterval(syncCurrentActiveTab, 5 * 60 * 1000);

    const visibilityHandler = () => {
      if (document.hidden) return;
      const curTab = activeTabRef.current;
      const lastTs = lastTabSyncAtRef.current[curTab] || 0;
      if (Date.now() - lastTs > 5 * 60 * 1000) {
        syncCurrentActiveTab();
      }
    };
    document.addEventListener('visibilitychange', visibilityHandler);

    return () => {
      cancelled = true;
      clearInterval(syncInterval);
      document.removeEventListener('visibilitychange', visibilityHandler);
      if (overviewAbortRef.current) overviewAbortRef.current.abort();
      if (frigosAbortRef.current) frigosAbortRef.current.abort();
    };
  }, [authUser, canAccessVisites, canAccessInventaire, syncOverviewFromServer, syncFrigosFromServer, syncVisitesFromServer, syncInventaireFromServer]);

  // Chargement à la demande quand l'utilisateur ouvre ou bascule sur Tâches / Frigos
  useEffect(() => {
    if (!authUser || authUser.mustChangePassword) return;
    if (activeTab === 'pOverview') {
      if (!authUser.isAdmin && !authUser.allowedModules.includes('pOverview')) return;
      const lastTs = lastTabSyncAtRef.current.pOverview || 0;
      if (tasks.length === 0 || Date.now() - lastTs > 5 * 60 * 1000) {
        void syncOverviewFromServer(false);
      }
    } else if (activeTab === 'pFrigos') {
      if (!authUser.isAdmin && !authUser.allowedModules.includes('pFrigos')) return;
      const lastTs = lastTabSyncAtRef.current.pFrigos || 0;
      if (frigoData.frigos.length === 0 || Date.now() - lastTs > 5 * 60 * 1000) {
        void syncFrigosFromServer(false);
      }
    }
  }, [activeTab, authUser, tasks.length, frigoData.frigos.length, syncOverviewFromServer, syncFrigosFromServer]);

  // ==========================================
  // ISOLATION DES DONNÉES PAR ACCÈS (SCOPED DATA)
  // ==========================================
  const scopedTasks = useMemo(() => {
    if (isManager) return tasks;
    return tasks.filter((t) =>
      isRecordAuthorizedForCdz(
        {
          chefZone: t.chef,
          superviseur: t.superviseur || t.demandeur,
          demandeur: t.demandeur,
          realisePar: t.realisePar,
          repr: t.repr,
          codeClient: t.code
        },
        accessMode,
        cdzPermissions,
        managerEmails
      )
    );
  }, [tasks, isManager, accessMode, cdzPermissions, managerEmails]);

  const scopedFrigos = useMemo(() => {
    if (isManager) return frigoData.frigos;
    return frigoData.frigos.filter((f) =>
      isRecordAuthorizedForCdz(
        {
          chefZone: f.chefZone,
          superviseur: f.superviseur,
          emailCdz: f.emailCdz,
          emailSup: f.emailSup,
          repr: f.nomRep || f.codeRep,
          codeClient: f.codeClient
        },
        accessMode,
        cdzPermissions,
        managerEmails
      )
    );
  }, [frigoData.frigos, isManager, accessMode, cdzPermissions, managerEmails]);

  const scopedFrigoData = useMemo(
    () => ({
      ...frigoData,
      frigos: scopedFrigos
    }),
    [frigoData, scopedFrigos]
  );

  // Unique options for Overview filters
  const uniqueChefs = useMemo(() => {
    return Array.from(new Set(scopedTasks.map((t) => t.chef).filter(Boolean))).sort();
  }, [scopedTasks]);

  const uniqueSuperviseurs = useMemo(() => {
    return Array.from(
      new Set(scopedTasks.map((t) => String(t.superviseur || '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
  }, [scopedTasks]);

  const uniqueCdrs = useMemo(() => {
    return Array.from(new Set(scopedTasks.map((t) => t.cdr).filter(Boolean))).sort();
  }, [scopedTasks]);

  const uniqueTitres = useMemo(() => {
    return Array.from(new Set(scopedTasks.map((t) => t.titre).filter(Boolean))).sort();
  }, [scopedTasks]);

  const uniqueDemandeurs = useMemo(() => {
    return Array.from(
      new Set(scopedTasks.map((t) => String(t.demandeur || '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
  }, [scopedTasks]);

  // Unique options for Frigos
  const uniqueFrzProp = useCallback(
    (key: keyof FrigoData['frigos'][0]) => {
      return Array.from(
        new Set(scopedFrigos.map((f) => String(f[key] || '').trim()).filter(Boolean))
      ).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
    },
    [scopedFrigos]
  );

  const uniqueFrzStatuts = useMemo(() => uniqueFrzProp('statutFrz'), [uniqueFrzProp]);
  const uniqueFrzAnnees = useMemo(() => uniqueFrzProp('annee'), [uniqueFrzProp]);
  const uniqueFrzContrats = useMemo(() => uniqueFrzProp('contrat'), [uniqueFrzProp]);
  const uniqueFrzReps = useMemo(() => uniqueFrzProp('nomRep'), [uniqueFrzProp]);
  const uniqueFrzSups = useMemo(() => uniqueFrzProp('superviseur'), [uniqueFrzProp]);
  const uniqueFrzChefs = useMemo(() => uniqueFrzProp('chefZone'), [uniqueFrzProp]);
  const uniqueFrzRisques = useMemo(() => uniqueFrzProp('risque'), [uniqueFrzProp]);
  const uniqueFrzActions = useMemo(() => uniqueFrzProp('actions'), [uniqueFrzProp]);

  // Unique options for Visites Confidentielles
  const uniqueVisChefs = useMemo(() => {
    const s = new Set<string>();
    (visiteData.clients || []).forEach((c) => {
      const raw = (c.chef || '').trim();
      const match = getCdzForSupervisor(raw);
      s.add(match ? match.cdzName : raw || '— Non rattaché —');
    });
    return Array.from(s).filter(Boolean).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [visiteData.clients]);

  const uniqueVisCdrs = useMemo(() => {
    return Array.from(new Set((visiteData.clients || []).map((c) => String(c.cdr || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [visiteData.clients]);

  const uniqueVisReps = useMemo(() => {
    return Array.from(new Set((visiteData.clients || []).map((c) => String(c.repr || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [visiteData.clients]);

  const uniqueVisStatutsClient = useMemo(() => {
    return Array.from(new Set((visiteData.clients || []).map((c) => String(c.statut || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [visiteData.clients]);

  const uniqueVisClasses = useMemo(() => {
    return Array.from(new Set((visiteData.clients || []).map((c) => String(c.classe || '').trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [visiteData.clients]);

  const uniqueVisVisiteurs = useMemo(() => {
    const s = new Set<string>();
    (visiteData.visites || []).forEach((v) => {
      const em = (v.visiteurEmail || '').trim().toLowerCase();
      if (em) s.add(EMAIL_TO_NAME[em] || v.visiteurNom || em);
    });
    return Array.from(s).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [visiteData.visites]);

  // Unique options & filtered items for Inventaire Frigos
  const uniqueInvDepots = useMemo(() => {
    return Array.from(
      new Set((inventaireData.items || []).map((i) => String(i.depot || '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [inventaireData.items]);

  const uniqueInvHabillages = useMemo(() => {
    return Array.from(
      new Set((inventaireData.items || []).map((i) => String(i.habillage || '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [inventaireData.items]);

  const uniqueInvStatuts = useMemo(() => {
    return Array.from(
      new Set((inventaireData.items || []).map((i) => String(i.statut || '').trim() || 'Non défini'))
    ).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [inventaireData.items]);

  const uniqueInvUsers = useMemo(() => {
    return Array.from(
      new Set((inventaireData.items || []).map((i) => String(i.utilisateur || '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, 'fr'));
  }, [inventaireData.items]);

  const uniqueInvPieces = useMemo(() => INVENTAIRE_SPARE_PART_LABELS.map((p) => p.label), []);

  const filteredInventaireItems = useMemo(() => {
    const q = deferredISearch.trim().toLowerCase();
    return (inventaireData.items || []).filter((rawItem) => {
      const item = rawItem.statutFrigo && Array.isArray(rawItem.piecesRechange)
        ? rawItem
        : computeInventaireStatutFrigo(rawItem);
      if (iDateFrom && !(item.date && item.date >= iDateFrom)) return false;
      if (iDateTo && !(item.date && item.date <= iDateTo)) return false;
      if (iDepots.length > 0 && !iDepots.includes(String(item.depot || '').trim())) return false;
      if (iEtats.length > 0 && !iEtats.includes(item.etatGlobal)) return false;
      if (iStatutsFrigo.length > 0 && !iStatutsFrigo.includes(item.statutFrigo || '')) return false;
      if (iHabillages.length > 0 && !iHabillages.includes(String(item.habillage || '').trim())) return false;
      if (iStatuts.length > 0 && !iStatuts.includes(String(item.statut || '').trim() || 'Non défini')) return false;
      if (iUsers.length > 0 && !iUsers.includes(String(item.utilisateur || '').trim())) return false;
      if (iPieces.length > 0) {
        if (item.statutFrigo !== 'Irréparable') return false;
        const labels = (item.piecesRechange || []).map((p) => p.label);
        if (!iPieces.some((wanted) => labels.includes(wanted))) return false;
      }

      if (
        q &&
        ![item.serial, item.id, item.depot, item.utilisateur, item.habillage, item.statutFrigo, item.statut, item.etatGlobal]
          .join(' ')
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [
    inventaireData.items,
    deferredISearch,
    iDateFrom,
    iDateTo,
    iDepots,
    iEtats,
    iStatutsFrigo,
    iHabillages,
    iStatuts,
    iUsers,
    iPieces
  ]);

  // Reset Filters Handlers
  const handleResetOverview = () => {
    if (isManager) {
      setFilterChefs([]);
    } else {
      const cdz = CDZ_LIST.find((c) => c?.email && c.email.toLowerCase() === (accessMode || '').toLowerCase());
      setFilterChefs(cdz ? [cdz.name.trim().toUpperCase()] : []);
    }
    setFilterSuperviseurs([]);
    setFilterCdrs([]);
    setFilterTitres([]);
    setFilterEtats([]);
    setFilterDemandeurs([]);
    setFilterFid('');
    setFilterFrom('');
    setFilterTo('');
    setFilterCaMin('');
    setFilterCaMax('');
    setFilterSearch('');
  };

  const handleResetFrigos = () => {
    setZSerial('');
    setZStatuts([]);
    setZAnnees([]);
    setZContrats([]);
    setZReps([]);
    setZSups([]);
    setZChefs([]);
    setZRisques([]);
    setZActions([]);
  };

  const handleResetVisites = () => {
    setVDateFrom('');
    setVDateTo('');
    setVChefs([]);
    setVCdrs([]);
    setVReps([]);
    setVStatutsClient([]);
    setVClasses([]);
    setVConformites([]);
    setVVisiteurs([]);
    setVSearch('');
  };

  const handleResetInventaire = () => {
    setISearch('');
    setIDateFrom('');
    setIDateTo('');
    setIDepots([]);
    setIHabillages([]);
    setIEtats([]);
    setIStatutsFrigo([]);
    setIStatuts([]);
    setIUsers([]);
    setIPieces([]);
  };

  // Filtered Tasks (recherche différée pour garder la saisie fluide)
  const filteredTasks = useMemo(() => {
    const q = deferredSearch.trim().toLowerCase();
    const filtreClient = filterCaMin !== '' || filterCaMax !== '' || filterFid !== '';

    return scopedTasks.filter((t) => {
      if (filterChefs.length > 0 && !filterChefs.some((c) => c.trim().toLowerCase() === (t.chef || '').trim().toLowerCase())) return false;
      if (filterSuperviseurs.length > 0 && !filterSuperviseurs.some((s) => s.trim().toLowerCase() === String(t.superviseur || '').trim().toLowerCase())) return false;
      if (filterCdrs.length > 0 && !filterCdrs.includes(t.cdr)) return false;
      if (filterTitres.length > 0 && !filterTitres.includes(t.titre)) return false;
      if (filterEtats.length > 0 && !filterEtats.includes(t.etat || '')) return false;
      if (filterDemandeurs.length > 0 && !filterDemandeurs.includes(String(t.demandeur || '').trim())) return false;
      if (filterFrom && !(t.echeance && t.echeance >= filterFrom)) return false;
      if (filterTo && !(t.echeance && t.echeance <= filterTo)) return false;

      if (filtreClient) {
        if (!t.trouve) return false;
        if (filterCaMin !== '' && !(t.ca26 >= +filterCaMin)) return false;
        if (filterCaMax !== '' && !(t.ca26 <= +filterCaMax)) return false;
        if (filterFid === 'oui' && !t.inscrit) return false;
        if (filterFid === 'non' && t.inscrit) return false;
      }

      if (
        q &&
        ![t.code, t.clientNom, t.titre, t.chef, t.cdr, t.repr, t.demandeur, t.realisePar, t.desc, t.id]
          .join(' ')
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }

      return true;
    });
  }, [
    scopedTasks,
    filterChefs,
    filterSuperviseurs,
    filterCdrs,
    filterTitres,
    filterEtats,
    filterDemandeurs,
    filterFrom,
    filterTo,
    filterCaMin,
    filterCaMax,
    filterFid,
    deferredSearch
  ]);

  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (activeTab === 'pOverview') {
      count += filterChefs.length;
      count += filterSuperviseurs.length;
      count += filterCdrs.length;
      count += filterTitres.length;
      count += filterEtats.length;
      count += filterDemandeurs.length;
      if (filterFid) count++;
      if (filterFrom) count++;
      if (filterTo) count++;
      if (filterCaMin) count++;
      if (filterCaMax) count++;
      if (filterSearch) count++;
    } else if (activeTab === 'pFrigos') {
      if (zSerial) count++;
      count += zStatuts.length;
      count += zAnnees.length;
      count += zContrats.length;
      count += zReps.length;
      count += zSups.length;
      count += zChefs.length;
      count += zRisques.length;
      count += zActions.length;
    } else if (activeTab === 'pVisites') {
      if (vDateFrom) count++;
      if (vDateTo) count++;
      if (vSearch) count++;
      count += vChefs.length + vCdrs.length + vReps.length + vStatutsClient.length + vClasses.length + vConformites.length + vVisiteurs.length;
    } else if (activeTab === 'pInventaire') {
      if (iSearch) count++;
      if (iDateFrom) count++;
      if (iDateTo) count++;
      count += iDepots.length + iEtats.length + iStatutsFrigo.length + iHabillages.length + iStatuts.length + iUsers.length + iPieces.length;
    }
    return count;
  }, [
    activeTab, filterChefs, filterSuperviseurs, filterCdrs, filterTitres, filterEtats, filterDemandeurs, filterFid,
    filterFrom, filterTo, filterCaMin, filterCaMax, filterSearch,
    zSerial, zStatuts, zAnnees, zContrats, zReps, zSups, zChefs, zRisques, zActions,
    vDateFrom, vDateTo, vSearch, vChefs, vCdrs, vReps, vStatutsClient, vClasses, vConformites, vVisiteurs,
    iSearch, iDateFrom, iDateTo, iDepots, iEtats, iStatutsFrigo, iHabillages, iStatuts, iUsers, iPieces
  ]);

  const handleConsultTask = (task: TaskItem) => {
    setViewingTask(task);
    setIsTaskModalOpen(true);
  };

  const handleRefresh = async () => {
    if (activeTab === 'pVisites' && canAccessVisites) {
      await syncVisitesFromServer(true);
      return;
    }
    if (activeTab === 'pInventaire' && canAccessInventaire) {
      await syncInventaireFromServer(true);
      return;
    }
    if (activeTab === 'pOverview') {
      await syncOverviewFromServer(true);
      return;
    }
    if (activeTab === 'pFrigos') {
      await syncFrigosFromServer(true);
      return;
    }
  };

  const handleExport = async () => {
    try {
      if (activeTab === 'pOverview') {
        const res = await exportTasksExcel(filteredTasks);
        if (!res.ok && res.message) {
          showSyncFeedback({ type: 'error', message: res.message });
        }
      } else if (activeTab === 'pFrigos') {
        const filtered = filterFrigos(scopedFrigos, {
          zSerial,
          zStatuts,
          zAnnees,
          zContrats,
          zReps,
          zSups,
          zChefs,
          zRisques,
          zActions
        });
        const res = await exportFrigosExcel(filtered);
        if (!res.ok && res.message) {
          showSyncFeedback({ type: 'error', message: res.message });
        }
      } else if (activeTab === 'pInventaire' && canAccessInventaire) {
        const res = await exportInventaireExcel(filteredInventaireItems);
        if (!res.ok && res.message) {
          showSyncFeedback({ type: 'error', message: res.message });
        }
      }
    } catch (err: any) {
      showSyncFeedback({ type: 'error', message: err?.message || 'Erreur lors de la génération Excel.' });
    }
  };

  // --- ÉCRAN DE CHARGEMENT DE SESSION ---
  if (isCheckingSession) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 font-['Inter',sans-serif]">
        <div className="bg-white border border-slate-200 rounded-2xl p-7 text-center shadow-sm space-y-4 max-w-xs w-full">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-xl bg-[#0F172A] text-white mx-auto">
            <Snowflake className="w-6 h-6" />
          </div>
          <div className="flex items-center justify-center gap-2 text-slate-900 text-sm font-semibold">
            <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
            <span>Vérification de la session...</span>
          </div>
          <p className="text-xs text-slate-500">Eskiflow · Vilavi</p>
        </div>
      </div>
    );
  }

  // --- ÉCRAN DE CONNEXION ---
  if (!authUser) {
    return (
      <LoginScreen
        onLoginSuccess={applyAuthenticatedUser}
        initialEmail={initialLoginEmail}
        initialError={authError}
        googleEnabled={googleOAuthEnabled}
        passwordEnabled={passwordLoginEnabled}
      />
    );
  }

  // --- ACCÈS REFUSÉ ---
  if (!isAuthorized) {
    return (
      <AccessDeniedScreen
        currentEmail={accessMode}
        onBackToLogin={handleLogout}
      />
    );
  }

  // --- CHANGEMENT OBLIGATOIRE DU MOT DE PASSE INITIAL ---
  if (authUser.mustChangePassword) {
    return (
      <ForcePasswordChangeScreen
        user={authUser}
        onPasswordUpdated={applyAuthenticatedUser}
        onLogout={handleLogout}
      />
    );
  }

  const isVisitesView = activeTab === 'pVisites' && canAccessVisites;
  const isInventaireView = activeTab === 'pInventaire' && canAccessInventaire;

  const sidebarProps = {
    activeTab,
    filterChefs,
    setFilterChefs,
    uniqueChefs,
    filterSuperviseurs,
    setFilterSuperviseurs,
    uniqueSuperviseurs,
    filterCdrs,
    setFilterCdrs,
    uniqueCdrs,
    filterTitres,
    setFilterTitres,
    uniqueTitres,
    filterEtats,
    setFilterEtats,
    filterDemandeurs,
    setFilterDemandeurs,
    uniqueDemandeurs,
    filterFid,
    setFilterFid,
    filterFrom,
    setFilterFrom,
    filterTo,
    setFilterTo,
    filterCaMin,
    setFilterCaMin,
    filterCaMax,
    setFilterCaMax,
    filterSearch,
    setFilterSearch,
    onResetOverview: handleResetOverview,
    zSerial,
    setZSerial,
    zStatuts,
    setZStatuts,
    uniqueFrzStatuts,
    zAnnees,
    setZAnnees,
    uniqueFrzAnnees,
    zContrats,
    setZContrats,
    uniqueFrzContrats,
    zReps,
    setZReps,
    uniqueFrzReps,
    zSups,
    setZSups,
    uniqueFrzSups,
    zChefs,
    setZChefs,
    uniqueFrzChefs,
    zRisques,
    setZRisques,
    uniqueFrzRisques,
    zActions,
    setZActions,
    uniqueFrzActions,
    onResetFrigos: handleResetFrigos,
    vDateFrom,
    setVDateFrom,
    vDateTo,
    setVDateTo,
    vChefs,
    setVChefs,
    uniqueVisChefs,
    vCdrs,
    setVCdrs,
    uniqueVisCdrs,
    vReps,
    setVReps,
    uniqueVisReps,
    vStatutsClient,
    setVStatutsClient,
    uniqueVisStatutsClient,
    vClasses,
    setVClasses,
    uniqueVisClasses,
    vConformites,
    setVConformites,
    vVisiteurs,
    setVVisiteurs,
    uniqueVisVisiteurs,
    vSearch,
    setVSearch,
    onResetVisites: handleResetVisites,
    iSearch,
    setISearch,
    iDateFrom,
    setIDateFrom,
    iDateTo,
    setIDateTo,
    iDepots,
    setIDepots,
    uniqueInvDepots,
    iHabillages,
    setIHabillages,
    uniqueInvHabillages,
    iEtats,
    setIEtats,
    iStatutsFrigo,
    setIStatutsFrigo,
    iStatuts,
    setIStatuts,
    uniqueInvStatuts,
    iUsers,
    setIUsers,
    uniqueInvUsers,
    iPieces,
    setIPieces,
    uniqueInvPieces,
    onResetInventaire: handleResetInventaire
  };

  return (
    <div
      className="min-h-screen antialiased p-2.5 sm:p-5 pb-24 md:pb-8 bg-[#F8FAFC] text-slate-900 font-['Inter',sans-serif]"
    >
      {/* Notification de mise à jour */}
      <UpdateNotificationBanner
        hasUpdate={hasUpdate}
        onApplyUpdate={applyUpdate}
        onDismiss={dismissUpdate}
      />

      <div className="max-w-[1600px] mx-auto">
        {/* Navbar */}
        <Navbar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          accessMode={accessMode}
          onAccessModeChange={handleAccessModeChange}
          managersList={managersList}
          canAccessVisites={canAccessVisites}
          canAccessInventaire={canAccessInventaire}
          allowedModules={(() => {
            const em = (accessMode || '').trim().toLowerCase();
            if (isAdmin && em === authUser.email.toLowerCase()) return undefined;
            if (!isAdmin && em === authUser.email.toLowerCase()) {
              return authUser.allowedModules;
            }
            const perm = cdzPermissions[em] || DEFAULT_CDZ_PERMISSIONS[em];
            if (perm && Array.isArray(perm.allowedModules)) {
              if (isInventaireAuthorized(em, cdzPermissions) && !perm.allowedModules.includes('pInventaire')) {
                return [...perm.allowedModules, 'pInventaire'];
              }
              return perm.allowedModules;
            }
            if (isGlobalUser) return undefined;
            return isInventaireAuthorized(em, cdzPermissions)
              ? ['pOverview', 'pFrigos', 'pInventaire']
              : ['pOverview', 'pFrigos'];
          })()}
          lastMaj={lastMaj}
          onRefresh={handleRefresh}
          onExport={handleExport}
          onOpenInstallModal={() => setIsInstallModalOpen(true)}
          onOpenAccessControl={isAdmin ? () => setIsAccessModalOpen(true) : undefined}
          onOpenAppSheetLinks={isAdmin ? () => setIsAppSheetLinksOpen(true) : undefined}
          isRefreshing={
            isSyncingDrive ||
            (activeTab === 'pOverview' && isSyncingOverview) ||
            (activeTab === 'pFrigos' && isSyncingFrigos) ||
            (activeTab === 'pVisites' && isSyncingVisites) ||
            (activeTab === 'pInventaire' && isSyncingInventaire)
          }
          hasUpdate={hasUpdate}
          onApplyUpdate={applyUpdate}
          isAdmin={isAdmin}
          canExport={canExport}
          onLogout={handleLogout}
        />

        {/* Feedback notification */}
        {syncFeedback && (
          <div
            role={syncFeedback.type === 'error' ? 'alert' : 'status'}
            className={`mb-3 p-3 rounded-xl text-xs font-medium flex items-center justify-between shadow-xs ${
              syncFeedback.type === 'success'
                ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                : 'bg-amber-50 text-amber-900 border border-amber-200'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-semibold shrink-0">{syncFeedback.type === 'success' ? 'Synchronisation :' : 'Information :'}</span>
              <span className="truncate">{syncFeedback.message}</span>
            </div>
            <button
              type="button"
              aria-label="Fermer la notification de synchronisation"
              onClick={() => setSyncFeedback(null)}
              className="text-slate-500 hover:text-slate-800 font-bold px-1 text-sm cursor-pointer shrink-0"
            >
              ×
            </button>
          </div>
        )}

        {/* Mobile Filter Toggle Drawer */}
        <div className="lg:hidden mb-3">
          <button
            type="button"
            aria-expanded={isMobileFiltersOpen}
            onClick={() => setIsMobileFiltersOpen(!isMobileFiltersOpen)}
            className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl shadow-xs text-xs font-semibold transition cursor-pointer border ${
              isVisitesView
                ? 'bg-[#0B0F17] border-slate-800 text-slate-100'
                : 'bg-white border-slate-200 text-slate-800'
            }`}
          >
            <div className="flex items-center gap-2">
              <div className={`w-6 h-6 rounded-lg flex items-center justify-center shrink-0 ${
                isVisitesView ? 'bg-emerald-500/15 text-emerald-400' : 'bg-blue-50 text-blue-600'
              }`}>
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </div>
              <span className="font-bold">Filtres de recherche</span>
              {activeFiltersCount > 0 && (
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs ${
                  isVisitesView ? 'bg-emerald-500 text-slate-950' : 'bg-blue-600 text-white'
                }`}>
                  {activeFiltersCount} actif{activeFiltersCount > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <div className={`flex items-center gap-1.5 font-semibold text-xs ${
              isVisitesView ? 'text-emerald-400' : 'text-blue-600'
            }`}>
              <span>{isMobileFiltersOpen ? 'Masquer' : 'Modifier les filtres'}</span>
              <ChevronDown className={`w-4 h-4 transition-transform duration-200 ${isMobileFiltersOpen ? 'rotate-180' : ''}`} />
            </div>
          </button>

          {isMobileFiltersOpen && (
            <div className="mt-2.5 animate-in fade-in slide-in-from-top-2 duration-200">
              <Sidebar {...sidebarProps} />
            </div>
          )}
        </div>

        {/* Layout: Sidebar + Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4 items-start">
          {/* Desktop Sidebar */}
          <div className="hidden lg:block">
            <Sidebar {...sidebarProps} />
          </div>

          {/* Main Content Area — each tab isolated in its own ErrorBoundary */}
          <main className="min-w-0">
            <Suspense fallback={<TabLoadingFallback />}>
              {activeTab === 'pOverview' && (
                <ErrorBoundary scopeLabel="Suivi des Tâches">
                  <OverviewTab
                    tasks={filteredTasks}
                    allTasksCount={scopedTasks.length}
                    isLoading={isSyncingOverview || isSyncingDrive}
                    error={overviewError}
                    onRetry={handleRefresh}
                    onConsultTask={handleConsultTask}
                  />
                </ErrorBoundary>
              )}

              {activeTab === 'pFrigos' && (
                <ErrorBoundary scopeLabel="Suivi des Frigos">
                  <FrigosTab
                    frigoData={scopedFrigoData}
                    isLoading={isSyncingFrigos || isSyncingDrive}
                    error={frigosError}
                    onRetry={handleRefresh}
                    zSerial={deferredZSerial}
                    zStatuts={zStatuts}
                    zAnnees={zAnnees}
                    zContrats={zContrats}
                    zReps={zReps}
                    zSups={zSups}
                    zChefs={zChefs}
                    zRisques={zRisques}
                    zActions={zActions}
                    onResetFilters={handleResetFrigos}
                  />
                </ErrorBoundary>
              )}

              {isVisitesView && (
                <ErrorBoundary scopeLabel="Visites Clients">
                  <VisitesTab
                    visiteData={visiteData}
                    isLoading={isSyncingVisites}
                    error={visitesError}
                    onRefresh={() => syncVisitesFromServer(true)}
                    vDateFrom={vDateFrom}
                    vDateTo={vDateTo}
                    vChefs={vChefs}
                    vCdrs={vCdrs}
                    vReps={vReps}
                    vStatutsClient={vStatutsClient}
                    vClasses={vClasses}
                    vConformites={vConformites}
                    vVisiteurs={vVisiteurs}
                    vSearch={deferredVSearch}
                    onQuickFilterConformite={setVConformites}
                  />
                </ErrorBoundary>
              )}

              {isInventaireView && (
                <ErrorBoundary scopeLabel="Inventaire Frigos">
                  <InventaireTab
                    items={filteredInventaireItems}
                    allItemsCount={inventaireData.items.length}
                    maj={inventaireData.maj}
                    source={inventaireData.source}
                    isLoading={isSyncingInventaire}
                    error={inventaireError}
                    onRefresh={() => syncInventaireFromServer(true)}
                    canExport={canExport}
                    selectedStatutsFrigo={iStatutsFrigo}
                    selectedPieces={iPieces}
                    onQuickFilterEtat={setIEtats}
                    onQuickFilterStatutFrigo={setIStatutsFrigo}
                    onQuickFilterPieces={setIPieces}
                  />
                </ErrorBoundary>
              )}
            </Suspense>
          </main>
        </div>

        {/* Modals */}
        <Suspense fallback={null}>
          {isTaskModalOpen && (
            <TaskModal
              isOpen={isTaskModalOpen}
              onClose={() => {
                setIsTaskModalOpen(false);
                setViewingTask(null);
              }}
              task={viewingTask}
            />
          )}

          {isAppSheetLinksOpen && (
            <AppSheetLinksModal
              isOpen={isAppSheetLinksOpen}
              onClose={() => setIsAppSheetLinksOpen(false)}
            />
          )}

          {isInstallModalOpen && (
            <PWAInstallModal
              isOpen={isInstallModalOpen}
              onClose={() => setIsInstallModalOpen(false)}
            />
          )}

          {isAdmin && isAccessModalOpen && (
            <AccessControlModal
              isOpen={isAccessModalOpen}
              onClose={() => setIsAccessModalOpen(false)}
              permissions={cdzPermissions}
              onSavePermissions={handleSaveCdzPermissions}
              onSelectAccessMode={handleAccessModeChange}
              managersList={managersList}
              onSaveManagersList={handleSaveManagersList}
            />
          )}
        </Suspense>
      </div>
    </div>
  );
}
