import React, { useState, useMemo, useEffect } from 'react';
import { SlidersHorizontal, ChevronDown, Filter } from 'lucide-react';
import { TaskItem, FrigoData, FrigoItem, VisiteData } from './types/task';
import { INITIAL_TASKS, INITIAL_FRIGOS } from './data/mockData';
import { 
  CDZ_LIST, 
  ALL_COLLABORATORS,
  EMAIL_TO_NAME,
  CdzPermissions, 
  DEFAULT_CDZ_PERMISSIONS, 
  DEFAULT_MANAGERS, 
  ManagerUser, 
  CONFIDENTIEL_VISITE_EMAILS,
  isVisitesConfidentialAuthorized,
  isModuleAllowed, 
  getAuthorizedTeamEmails,
  isUserAuthorized,
  isRecordAuthorizedForCdz,
  getCdzForSupervisor,
  getSupervisorProfile,
  SUPERVISOR_PROFILES,
  SupervisorProfile
} from './data/cdzHierarchy';
import { Navbar } from './components/Navbar';
import { Sidebar } from './components/Sidebar';
import { OverviewTab } from './components/OverviewTab';
import { FrigosTab } from './components/FrigosTab';
import { VisitesTab } from './components/VisitesTab';
import { AccessControlModal } from './components/AccessControlModal';
import { AccessDeniedScreen } from './components/AccessDeniedScreen';
import { LoginScreen } from './components/LoginScreen';
import { TaskModal } from './components/TaskModal';
import { AppSheetLinksModal } from './components/AppSheetLinksModal';
import { PWAInstallModal } from './components/PWAInstallModal';
import { exportTasksExcel, exportFrigosExcel } from './services/exportService';
import { storageService } from './services/storageService';
import { loadTasksFromStaticCsv, loadFrigosFromStaticCache } from './services/excelReaderService';
import { useAppUpdate } from './hooks/useAppUpdate';
import { UpdateNotificationBanner } from './components/UpdateNotificationBanner';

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
    const isDone = /^termin/i.test(t.statut);
    const e = toDate(t.echeance);
    const isLate = !isDone && !!e && e < today;
    const etat: 'Terminée' | 'En attente' | 'En retard' = isDone
      ? 'Terminée'
      : isLate
      ? 'En retard'
      : 'En attente';
    const rawChef = t.chef ? t.chef.trim() : SANS_CHEF;
    // Résolution automatique de la Zone CDZ officielle selon la table d'affectation
    const cdzMatch = getCdzForSupervisor(rawChef);
    const chef = cdzMatch ? cdzMatch.cdzName : rawChef;
    const superviseur = t.superviseur || (cdzMatch ? rawChef : t.demandeur || '');

    const ecart =
      isDone && t.dateReal && e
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

function normalizeFrigo(f: FrigoItem): FrigoItem {
  const czRaw = String(f.chefZone || '').trim();
  const czUpper = czRaw.toUpperCase();
  let chefZone = czRaw;
  if (czUpper.includes('BOUK') || czUpper.includes('TARAK')) {
    chefZone = 'BOUKOTTAYA TAREK';
  } else if (czUpper.includes('EZZAR')) {
    chefZone = 'EZZAR SAMI';
  } else if (czUpper.includes('DABEGHI') || czUpper.includes('DEBEGHI')) {
    chefZone = 'DABEGHI LOTFI';
  } else if (czUpper.includes('JOUINI')) {
    chefZone = 'JOUINI MOHAMED';
  } else if (czUpper.includes('HASNAOUI')) {
    chefZone = 'MOURAD HASNAOUI';
  } else if (czUpper.includes('SOUDANI')) {
    chefZone = 'SOUDANI FAHMI';
  } else if (czUpper.includes('CHOUCHENE')) {
    chefZone = 'CHOUCHENE ABDELMAJID';
  }
  return {
    ...f,
    chefZone
  };
}

export default function App() {
  const { hasUpdate, applyUpdate, dismissUpdate } = useAppUpdate();

  // Mode actif : 'pOverview' (Tâches), 'pFrigos' (Frigos) ou 'pVisites' (Confidentiel 3 comptes)
  // Prise en charge automatique des liens AppSheet (?view=tasks ou ?view=frigos)
  const [activeTab, setActiveTab] = useState<'pOverview' | 'pFrigos' | 'pVisites'>(() => {
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const view = (params.get('view') || params.get('tab') || '').toLowerCase();
        const urlUser = (params.get('user') || params.get('login') || params.get('auth') || params.get('email') || storageService.loadAccessMode() || '').toLowerCase();
        if (view.includes('visite') && isVisitesConfidentialAuthorized(urlUser)) {
          return 'pVisites';
        }
        if (view.includes('frigo') || view === 'freezers') {
          return 'pFrigos';
        }
      } catch {}
    }
    return 'pOverview';
  });

  // Datasets
  const [tasks, setTasks] = useState<TaskItem[]>(() => computeTaskFields(INITIAL_TASKS));
  const [frigoData, setFrigoData] = useState<FrigoData>(INITIAL_FRIGOS);
  const [visiteData, setVisiteData] = useState<VisiteData>({ visites: [], clients: [], maj: '' });
  const [isSyncingVisites, setIsSyncingVisites] = useState<boolean>(false);

  // Mode d'accès : 'MANAGER' (tout voir) ou email d'un collaborateur
  // Prise en charge automatique des liens magiques partagés (?user=... ou ?login=... ou ?auth=...)
  const [accessMode, setAccessMode] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const urlUser = params.get('user') || params.get('login') || params.get('auth') || params.get('email');
        if (urlUser) {
          const clean = urlUser.trim().toLowerCase();
          storageService.saveAccessMode(clean);
          return clean;
        }
      } catch {}
    }
    return storageService.loadAccessMode() || '';
  });
  
  // Liste des managers autorisés (Oubaiedallah, Rafik, Yosra...)
  const [managersList, setManagersList] = useState<ManagerUser[]>(() => {
    return storageService.loadManagersList() || DEFAULT_MANAGERS;
  });

  // Permissions par CDZ et collaborateurs (modules autorisés & équipe visible)
  const [cdzPermissions, setCdzPermissions] = useState<Record<string, CdzPermissions>>(() => {
    return storageService.loadCdzPermissions() || DEFAULT_CDZ_PERMISSIONS;
  });

  const [isAccessModalOpen, setIsAccessModalOpen] = useState<boolean>(false);
  const [isAppSheetLinksOpen, setIsAppSheetLinksOpen] = useState<boolean>(false);

  // Détection URL magique et vue en continu
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const params = new URLSearchParams(window.location.search);
        const urlUser = params.get('user') || params.get('login') || params.get('auth') || params.get('email');
        if (urlUser) {
          const clean = urlUser.trim().toLowerCase();
          if (clean && clean !== accessMode) {
            setAccessMode(clean);
            storageService.saveAccessMode(clean);
          }
        }
        const view = (params.get('view') || params.get('tab') || '').toLowerCase();
        if (view.includes('visite') && isVisitesConfidentialAuthorized(accessMode) && activeTab !== 'pVisites') {
          setActiveTab('pVisites');
        } else if (view.includes('frigo') && activeTab !== 'pFrigos') {
          setActiveTab('pFrigos');
        } else if ((view === 'tasks' || view === 'taches' || view === 'overview') && activeTab !== 'pOverview') {
          setActiveTab('pOverview');
        }
      } catch {}
    }
  }, [accessMode, activeTab]);

  // Admin exclusif : yosra.dallegi@vilavi.tn (gère aussi l'alias yosra.dallgi@vilavi.tn)
  const ADMIN_EMAILS = ['yosra.dallegi@vilavi.tn', 'yosra.dallgi@vilavi.tn'];
  const isAdmin = ADMIN_EMAILS.includes((accessMode || '').toLowerCase());
  // Export réservé à l'admin uniquement
  const canExport = isAdmin;
  // Accès strictement confidentiel au module Visites Clients (Sofiene Gafsi, Oubaiedallah, Yosra Dallegi uniquement)
  const canAccessVisites = useMemo(() => isVisitesConfidentialAuthorized(accessMode), [accessMode]);

  // Est-ce un accès à 360° total (sans restriction de données) ?
  const isGlobalUser = useMemo(() => {
    if (!accessMode) return false;
    if (accessMode === 'MANAGER') return true;
    const em = accessMode.trim().toLowerCase();
    if (ADMIN_EMAILS.includes(em)) return true;

    const perm = cdzPermissions[em];
    if (perm && perm.isGlobalManager !== undefined) {
      return perm.isGlobalManager === true;
    }

    return (managersList || []).some((m) => m?.email && m.email.toLowerCase() === em);
  }, [accessMode, cdzPermissions, managersList]);

  const isManager = useMemo(() => {
    return isGlobalUser;
  }, [isGlobalUser]);

  const isCdz = useMemo(() => {
    return CDZ_LIST.some((c) => c?.email && c.email.toLowerCase() === (accessMode || '').toLowerCase());
  }, [accessMode]);

  const supervisorProfile = useMemo(() => {
    return getSupervisorProfile(accessMode || '');
  }, [accessMode]);

  const isSupervisor = useMemo(() => {
    return Boolean(supervisorProfile);
  }, [supervisorProfile]);

  const isCollab = useMemo(() => {
    const em = (accessMode || '').trim().toLowerCase();
    return ALL_COLLABORATORS.some((c) => c?.email && c.email.toLowerCase() === em);
  }, [accessMode]);

  const isCustomUser = useMemo(() => {
    const em = (accessMode || '').trim().toLowerCase();
    return Boolean(em && cdzPermissions && cdzPermissions[em]);
  }, [accessMode, cdzPermissions]);

  // Zéro blocage injustifié : tout collaborateur, manager ou utilisateur avec email valide est autorisé
  const isAuthorized = Boolean(
    accessMode &&
    (isManager || isCdz || isSupervisor || isCollab || isCustomUser || accessMode.includes('@') || accessMode === 'MANAGER')
  );

  const handleSaveCdzPermissions = (updated: Record<string, CdzPermissions>) => {
    setCdzPermissions(updated);
    storageService.saveCdzPermissions(updated);
  };

  const handleSaveManagersList = (updated: ManagerUser[]) => {
    setManagersList(updated);
    storageService.saveManagersList(updated);
  };

  const handleAccessModeChange = (mode: string) => {
    setAccessMode(mode);
    storageService.saveAccessMode(mode);
    const modeLower = (mode || '').toLowerCase();
    const perm = cdzPermissions[modeLower] || DEFAULT_CDZ_PERMISSIONS[modeLower];
    const isGlobal =
      mode === 'MANAGER' ||
      ADMIN_EMAILS.includes(modeLower) ||
      (perm && perm.isGlobalManager !== undefined
        ? perm.isGlobalManager === true
        : (managersList || []).some((m) => m?.email && m.email.toLowerCase() === modeLower));

    if (!isGlobal) {
      const cdz = CDZ_LIST.find((c) => c?.email && c.email.toLowerCase() === modeLower);
      if (cdz) {
        setFilterChefs([cdz.name.trim().toUpperCase()]);
        setZChefs([]);
      } else {
        setFilterChefs([]);
        setZChefs([]);
      }
      if (perm && Array.isArray(perm.allowedModules) && perm.allowedModules.length > 0) {
        if (!perm.allowedModules.includes(activeTab)) {
          setActiveTab(perm.allowedModules[0] || 'pOverview');
        }
      }
    } else {
      setFilterChefs([]);
      setZChefs([]);
    }
  };

  const [lastMaj, setLastMaj] = useState<string>(() => {
    return storageService.loadLastMaj() || '20/10/2026 18:15';
  });

  // Synchronisation des permissions CDZ et des Managers depuis le serveur
  useEffect(() => {
    storageService.fetchCdzPermissions().then((perms) => {
      if (perms) setCdzPermissions(perms);
    });
    storageService.fetchManagersList().then((mgrs) => {
      if (mgrs) {
        const merged = [...mgrs];
        DEFAULT_MANAGERS.forEach((dm) => {
          if (!merged.some((m) => m?.email && m.email.toLowerCase() === dm.email.toLowerCase())) {
            merged.push(dm);
          }
        });
        setManagersList(merged);
      }
    });
  }, []);

  // Garde-fou automatique : si un utilisateur a des vues restreintes ou n'est pas autorisé sur pVisites
  useEffect(() => {
    if (activeTab === 'pVisites' && !canAccessVisites) {
      setActiveTab('pOverview');
      return;
    }
    if (!isAdmin && accessMode) {
      const em = accessMode.trim().toLowerCase();
      const perms = cdzPermissions[em] || DEFAULT_CDZ_PERMISSIONS[em];
      if (perms && Array.isArray(perms.allowedModules) && perms.allowedModules.length > 0) {
        if (!perms.allowedModules.includes(activeTab as any) && !(activeTab === 'pVisites' && canAccessVisites)) {
          setActiveTab((perms.allowedModules[0] as any) || 'pOverview');
        }
      }
    }
  }, [accessMode, isAdmin, cdzPermissions, activeTab, canAccessVisites]);

  // Fonction de synchronisation confidentielle des Visites Clients (uniquement pour les 3 comptes autorisés)
  const syncVisitesFromServer = async (userEmail: string, showFeedback = false) => {
    if (!isVisitesConfidentialAuthorized(userEmail)) return;
    const cleanEmail = userEmail.trim().toLowerCase();
    setIsSyncingVisites(true);
    try {
      const forceParam = showFeedback ? '&force=1' : '';
      const res = await fetch(`/api/sync-drive?type=visites&userEmail=${encodeURIComponent(cleanEmail)}${forceParam}&_t=${Date.now()}`, {
        headers: { 'x-user-email': cleanEmail }
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Erreur synchronisation Visites Clients.');
      }
      const nextVisData: VisiteData = {
        visites: data.visites || [],
        clients: data.clients || [],
        maj: data.maj || '',
        totalVisites: data.totalVisites,
        totalClients: data.totalClients
      };
      setVisiteData(nextVisData);
      await storageService.saveVisitesData(nextVisData);
      if (showFeedback) {
        setSyncFeedback({
          type: 'success',
          message: `Visites synchronisées : ${(nextVisData.visites.length).toLocaleString('fr-FR')} visites rapprochées avec ${(nextVisData.clients.length).toLocaleString('fr-FR')} clients Base.`
        });
        setTimeout(() => setSyncFeedback(null), 8000);
      }
    } catch (err: any) {
      if (showFeedback) {
        setSyncFeedback({ type: 'error', message: err.message });
        setTimeout(() => setSyncFeedback(null), 8000);
      }
    } finally {
      setIsSyncingVisites(false);
    }
  };

  // Chargement des données confidentielles Visites Clients uniquement si l'utilisateur fait partie des 3 autorisés
  useEffect(() => {
    if (!canAccessVisites) {
      setVisiteData({ visites: [], clients: [], maj: '' });
      storageService.clearVisitesData();
      return;
    }
    let cancelled = false;
    storageService.loadVisitesData().then((cached) => {
      if (!cancelled && cached && (cached.visites?.length > 0 || cached.clients?.length > 0)) {
        setVisiteData(cached);
      }
    });
    syncVisitesFromServer(accessMode, false);
    return () => {
      cancelled = true;
    };
  }, [canAccessVisites, accessMode]);

  // Chargement exhaustif des données : IndexedDB + Serveur / Cache statique (10 000+ tâches et 7 100+ frigos)
  useEffect(() => {
    async function loadSavedData() {
      try {
        let loadedTasksCount = 0;
        let loadedFrigosCount = 0;

        // 1. Charger depuis le cache local IndexedDB
        const savedTasks = await storageService.loadTasks();
        if (savedTasks && savedTasks.length > 20) {
          setTasks(computeTaskFields(savedTasks));
          loadedTasksCount = savedTasks.length;
        }

        const savedFrigos = await storageService.loadFrigos();
        if (savedFrigos && savedFrigos.frigos && savedFrigos.frigos.length > 20) {
          const normData = { ...savedFrigos, frigos: savedFrigos.frigos.map(normalizeFrigo) };
          setFrigoData(normData);
          loadedFrigosCount = normData.frigos.length;
        }

        const maj = storageService.loadLastMaj();
        if (maj) setLastMaj(maj);

        // 2. Si le cache local est insuffisant, charger immédiatement les fichiers statiques pré-embarqués
        if (loadedTasksCount < 100) {
          loadTasksFromStaticCsv().then((staticTasks) => {
            if (staticTasks && staticTasks.length > 0) {
              const computed = computeTaskFields(staticTasks);
              setTasks(computed);
              storageService.saveTasks(computed);
            }
          });
        }
        if (loadedFrigosCount < 20) {
          loadFrigosFromStaticCache().then((cachedFrz) => {
            if (cachedFrz && cachedFrz.frigos && cachedFrz.frigos.length > 0) {
              const normData = { ...cachedFrz, frigos: cachedFrz.frigos.map(normalizeFrigo) };
              setFrigoData(normData);
              storageService.saveFrigos(normData);
            }
          });
        }

        // 3. Synchronisation automatique en arrière-plan depuis le serveur
        const overviewEndpoint = '/api/sync-drive?type=overview';

        let lastSyncTime = Date.now();

        const runAutoSync = (force = false) => {
          // Évite de consommer des ressources si l'onglet est masqué ou minimisé
          if (!force && typeof document !== 'undefined' && document.hidden) {
            return;
          }

          lastSyncTime = Date.now();

          fetch(`${overviewEndpoint}&_t=${Date.now()}`)
            .then((res) => res.json())
            .then((data) => {
              if (data.success && data.tasks && data.tasks.length > 0) {
                const computed = computeTaskFields(data.tasks);
                setTasks(computed);
                storageService.saveTasks(computed);
                if (data.maj) {
                  setLastMaj(data.maj);
                  storageService.saveLastMaj(data.maj);
                }
              }
            })
            .catch((e) => console.warn('Auto-sync tasks error:', e));

          fetch(`/api/sync-drive?type=frigos&_t=${Date.now()}`)
            .then((res) => res.json())
            .then((data) => {
              if (data.success && data.frigos && data.frigos.length > 0) {
                const normData = { frigos: data.frigos.map(normalizeFrigo), maj: data.maj };
                setFrigoData(normData);
                storageService.saveFrigos(normData);
              }
            })
            .catch((e) => console.warn('Auto-sync frigos error:', e));
        };

        // Exécution immédiate au démarrage
        runAutoSync(true);

        // Rafraîchissement automatique toutes les 5 minutes (uniquement si l'onglet est actif)
        syncInterval = setInterval(() => runAutoSync(false), 5 * 60 * 1000);

        // Quand l'utilisateur revient sur l'onglet après plus de 5 minutes d'absence, synchronisation instantanée
        visibilityHandler = () => {
          if (!document.hidden && Date.now() - lastSyncTime > 5 * 60 * 1000) {
            runAutoSync(true);
          }
        };
        document.addEventListener('visibilitychange', visibilityHandler);
      } catch (e) {
        console.warn('Erreur chargement données:', e);
      }
    }
    let syncInterval: any;
    let visibilityHandler: any;
    loadSavedData();

    return () => {
      if (syncInterval) clearInterval(syncInterval);
      if (visibilityHandler) document.removeEventListener('visibilitychange', visibilityHandler);
    };
  }, []);

  // Modals state
  const [isTaskModalOpen, setIsTaskModalOpen] = useState<boolean>(false);
  const [viewingTask, setViewingTask] = useState<TaskItem | null>(null);
  const [isInstallModalOpen, setIsInstallModalOpen] = useState<boolean>(false);
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState<boolean>(false);

  // ==========================================
  // ISOLATION DES DONNÉES PAR ACCÈS (SCOPED DATA)
  // ==========================================
  const managerEmails = useMemo(() => (managersList || []).map((m) => m?.email).filter(Boolean) as string[], [managersList]);

  // Tâches autorisées pour l'utilisateur connecté (Admin & Managers = 100% des tâches)
  const scopedTasks = useMemo(() => {
    if (isManager || isAdmin) return tasks;
    return tasks.filter((t) => isRecordAuthorizedForCdz({
      chefZone: t.chef,
      superviseur: t.superviseur || t.demandeur,
      demandeur: t.demandeur,
      realisePar: t.realisePar,
      repr: t.repr,
      codeClient: t.code
    }, accessMode, cdzPermissions, managerEmails));
  }, [tasks, isManager, isAdmin, accessMode, cdzPermissions, managerEmails]);

  // Frigos autorisés pour l'utilisateur connecté
  const scopedFrigos = useMemo(() => {
    if (isManager || isAdmin) return frigoData.frigos;
    return frigoData.frigos.filter((f) => isRecordAuthorizedForCdz({
      chefZone: f.chefZone,
      superviseur: f.superviseur,
      emailCdz: f.emailCdz,
      emailSup: f.emailSup,
      repr: f.nomRep || f.codeRep,
      codeClient: f.codeClient
    }, accessMode, cdzPermissions, managerEmails));
  }, [frigoData.frigos, isManager, isAdmin, accessMode, cdzPermissions, managerEmails]);

  const scopedFrigoData = useMemo(() => ({
    ...frigoData,
    frigos: scopedFrigos
  }), [frigoData, scopedFrigos]);

  // ==========================================
  // ÉTATS DES FILTRES À CHOIX MULTIPLES
  // ==========================================

  // Overview Filters (Multi-select)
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

  // Frigos Filters (Multi-select)
  const [zSerial, setZSerial] = useState<string>('');
  const [zStatuts, setZStatuts] = useState<string[]>([]);
  const [zAnnees, setZAnnees] = useState<string[]>([]);
  const [zContrats, setZContrats] = useState<string[]>([]);
  const [zReps, setZReps] = useState<string[]>([]);
  const [zSups, setZSups] = useState<string[]>([]);
  const [zChefs, setZChefs] = useState<string[]>([]);
  const [zRisques, setZRisques] = useState<string[]>([]);
  const [zActions, setZActions] = useState<string[]>([]);

  // Visites Confidentielles Filters (Rapprochement Base Client)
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
  const uniqueFrzProp = (key: keyof typeof frigoData.frigos[0]) => {
    return Array.from(
      new Set(scopedFrigos.map((f) => String(f[key] || '').trim()).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
  };

  const uniqueFrzStatuts = useMemo(() => uniqueFrzProp('statutFrz'), [scopedFrigos]);
  const uniqueFrzAnnees = useMemo(() => uniqueFrzProp('annee'), [scopedFrigos]);
  const uniqueFrzContrats = useMemo(() => uniqueFrzProp('contrat'), [scopedFrigos]);
  const uniqueFrzReps = useMemo(() => uniqueFrzProp('nomRep'), [scopedFrigos]);
  const uniqueFrzSups = useMemo(() => uniqueFrzProp('superviseur'), [scopedFrigos]);
  const uniqueFrzChefs = useMemo(() => uniqueFrzProp('chefZone'), [scopedFrigos]);
  const uniqueFrzRisques = useMemo(() => uniqueFrzProp('risque'), [scopedFrigos]);
  const uniqueFrzActions = useMemo(() => uniqueFrzProp('actions'), [scopedFrigos]);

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

  // Reset Filters Handlers
  const handleResetOverview = () => {
    if (isManager || isAdmin) {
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

  // Filtered Tasks (supporte 10 000+ tâches sans les tronquer)
  const filteredTasks = useMemo(() => {
    const q = filterSearch.trim().toLowerCase();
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
    filterSearch
  ]);

  // Active filters count badge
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
    }
    return count;
  }, [
    activeTab, filterChefs, filterSuperviseurs, filterCdrs, filterTitres, filterEtats, filterDemandeurs, filterFid,
    filterFrom, filterTo, filterCaMin, filterCaMax, filterSearch,
    zSerial, zStatuts, zAnnees, zContrats, zReps, zSups, zChefs, zRisques, zActions,
    vDateFrom, vDateTo, vSearch, vChefs, vCdrs, vReps, vStatutsClient, vClasses, vConformites, vVisiteurs
  ]);

  // Consultation modal handler
  const handleConsultTask = (task: TaskItem) => {
    setViewingTask(task);
    setIsTaskModalOpen(true);
  };

  const [isSyncingDrive, setIsSyncingDrive] = useState<boolean>(false);
  const [syncFeedback, setSyncFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const updateLastMaj = () => {
    const now = new Date();
    const z = (n: number) => ('0' + n).slice(-2);
    const dateStr = `${z(now.getDate())}/${z(now.getMonth() + 1)}/${now.getFullYear()} ${z(now.getHours())}:${z(now.getMinutes())}`;
    setLastMaj(dateStr);
    storageService.saveLastMaj(dateStr);
  };

  const handleRefresh = async () => {
    if (activeTab === 'pVisites' && canAccessVisites) {
      await syncVisitesFromServer(accessMode, true);
      return;
    }
    setIsSyncingDrive(true);
    setSyncFeedback(null);
    try {
      let endpoint = '/api/sync-drive?type=frigos';

      if (activeTab === 'pOverview') {
        const storedTasksId = storageService.loadTasksFileId();
        endpoint = storedTasksId
          ? `/api/sync-drive?type=overview&tasksFileId=${encodeURIComponent(storedTasksId)}`
          : '/api/sync-drive?type=overview';
      }

      const res = await fetch(`${endpoint}${endpoint.includes('?') ? '&' : '?'}_t=${Date.now()}`);
      const data = await res.json();

      if (!data.success) {
        throw new Error(data.error || 'Erreur lors de la lecture des données.');
      }

      if (data.type === 'tasks' && data.tasks) {
        const computed = computeTaskFields(data.tasks);
        setTasks(computed);
        await storageService.saveTasks(computed);
        setSyncFeedback({
          type: 'success',
          message: `Synchronisation réussie : ${data.tasks.length.toLocaleString('fr-FR')} tâches chargées.`
        });
      } else if (data.type === 'frigos' && data.frigos) {
        const newFrzData = { frigos: data.frigos.map(normalizeFrigo), maj: data.maj };
        setFrigoData(newFrzData);
        await storageService.saveFrigos(newFrzData);
        setSyncFeedback({
          type: 'success',
          message: `Synchronisation réussie : ${data.frigos.length.toLocaleString('fr-FR')} frigos chargés.`
        });
      }

      if (data.maj) {
        setLastMaj(data.maj);
        storageService.saveLastMaj(data.maj);
      }

      setTimeout(() => setSyncFeedback(null), 8000);
    } catch (err: any) {
      updateLastMaj();
      setSyncFeedback({
        type: 'error',
        message: `Mise à jour : ${err.message}`
      });
      setTimeout(() => setSyncFeedback(null), 10000);
    } finally {
      setIsSyncingDrive(false);
    }
  };

  // Export handler
  const handleExport = () => {
    if (activeTab === 'pOverview') {
      exportTasksExcel(filteredTasks);
    } else if (activeTab === 'pFrigos') {
      const q = zSerial.trim().toLowerCase();
      const filtered = scopedFrigos.filter((f) => {
        if (q && !String(f.serial).toLowerCase().includes(q)) return false;
        if (zStatuts.length > 0 && !zStatuts.includes(f.statutFrz)) return false;
        if (zAnnees.length > 0 && !zAnnees.includes(f.annee)) return false;
        if (zContrats.length > 0 && !zContrats.includes(f.contrat)) return false;
        if (zReps.length > 0 && !zReps.includes(f.nomRep)) return false;
        if (zSups.length > 0 && !zSups.includes(f.superviseur)) return false;
        if (zChefs.length > 0 && !zChefs.includes(f.chefZone)) return false;
        if (zRisques.length > 0 && !zRisques.includes(f.risque)) return false;
        if (zActions.length > 0 && !zActions.includes(f.actions)) return false;
        return true;
      });
      exportFrigosExcel(filtered);
    }
  };

  // --- ÉCRAN DE LOGIN : si aucun email saisi ---
  const handleLogin = (email: string) => {
    handleAccessModeChange(email);
  };

  const checkIsKnownEmail = (email: string): boolean => {
    const lower = (email || '').toLowerCase().trim();
    if (!lower) return false;
    if (ADMIN_EMAILS.includes(lower)) return true;
    if (CONFIDENTIEL_VISITE_EMAILS.includes(lower)) return true;
    if ((managersList || []).some((m) => m?.email && m.email.toLowerCase() === lower)) return true;
    if (CDZ_LIST.some((c) => c?.email && c.email.toLowerCase() === lower)) return true;
    if (SUPERVISOR_PROFILES.some((s) => s.email.toLowerCase() === lower)) return true;
    if (cdzPermissions && cdzPermissions[lower]) return true;
    if (ALL_COLLABORATORS.some((c) => c?.email && c.email.toLowerCase() === lower)) return true;
    return lower.includes('@');
  };

  if (!accessMode) {
    return (
      <LoginScreen
        onLoginSuccess={handleLogin}
        checkIsKnownEmail={checkIsKnownEmail}
      />
    );
  }

  // --- ACCÈS REFUSÉ (très rare, seulement si format invalide) ---
  if (!isAuthorized) {
    return (
      <AccessDeniedScreen
        currentEmail={accessMode}
        onSwitchEmail={() => {
          storageService.saveAccessMode('');
          setAccessMode('');
        }}
        managersList={managersList}
      />
    );
  }

  const isVisitesView = activeTab === 'pVisites' && canAccessVisites;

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
    onResetVisites: handleResetVisites
  };

  return (
    <div
      className={`min-h-screen font-sans antialiased p-2.5 sm:p-5 pb-24 md:pb-8 ${
        isVisitesView
          ? 'bg-gradient-to-br from-[#F4EAE0] via-[#EDE0D3] to-[#E5D3C2] text-[#231B16]'
          : 'bg-gradient-to-br from-slate-100 via-blue-50/70 to-indigo-50/50 text-[#14213D]'
      }`}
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
          allowedModules={
            (() => {
              if (isAdmin) return undefined;
              const em = (accessMode || '').trim().toLowerCase();
              const perm = cdzPermissions[em] || DEFAULT_CDZ_PERMISSIONS[em];
              if (perm && Array.isArray(perm.allowedModules)) {
                return perm.allowedModules;
              }
              if (isGlobalUser) return undefined;
              return ['pOverview', 'pFrigos'];
            })()
          }
          lastMaj={lastMaj}
          onRefresh={handleRefresh}
          onExport={handleExport}
          onOpenInstallModal={isAdmin ? () => setIsInstallModalOpen(true) : undefined}
          onOpenAccessControl={isAdmin ? () => setIsAccessModalOpen(true) : undefined}
          onOpenAppSheetLinks={isAdmin ? () => setIsAppSheetLinksOpen(true) : undefined}
          isAutonome={true}
          isRefreshing={isSyncingDrive || isSyncingVisites}
          hasUpdate={hasUpdate}
          onApplyUpdate={applyUpdate}
          isAdmin={isAdmin}
          canExport={canExport}
          onLogout={() => {
            storageService.saveAccessMode('');
            setAccessMode('');
          }}
        />

        {/* Feedback notification */}
        {syncFeedback && (
          <div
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
              onClick={() => setSyncFeedback(null)}
              className="text-slate-400 hover:text-slate-700 font-bold px-1 text-sm cursor-pointer shrink-0"
            >
              ×
            </button>
          </div>
        )}

        {/* Mobile Filter Toggle Drawer */}
        <div className="lg:hidden mb-3">
          <button
            type="button"
            onClick={() => setIsMobileFiltersOpen(!isMobileFiltersOpen)}
            className="w-full flex items-center justify-between px-3.5 py-2.5 bg-white border border-slate-200 rounded-xl shadow-xs text-xs font-semibold text-slate-800 transition cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </div>
              <span className="font-bold">Filtres de recherche</span>
              {activeFiltersCount > 0 && (
                <span className="bg-blue-600 text-white text-[10px] font-bold px-2 py-0.5 rounded-full shadow-xs">
                  {activeFiltersCount} actif{activeFiltersCount > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-blue-600 font-semibold text-xs">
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

          {/* Main Content Area */}
          <main className="min-w-0">
            {activeTab === 'pOverview' && (
              <OverviewTab
                tasks={filteredTasks}
                allTasksCount={scopedTasks.length}
                onConsultTask={handleConsultTask}
              />
            )}

            {activeTab === 'pFrigos' && (
              <FrigosTab
                frigoData={scopedFrigoData}
                zSerial={zSerial}
                zStatuts={zStatuts}
                zAnnees={zAnnees}
                zContrats={zContrats}
                zReps={zReps}
                zSups={zSups}
                zChefs={zChefs}
                zRisques={zRisques}
                zActions={zActions}
              />
            )}

            {isVisitesView && (
              <VisitesTab
                visiteData={visiteData}
                isLoading={isSyncingVisites}
                onRefresh={() => syncVisitesFromServer(accessMode, true)}
                vDateFrom={vDateFrom}
                vDateTo={vDateTo}
                vChefs={vChefs}
                vCdrs={vCdrs}
                vReps={vReps}
                vStatutsClient={vStatutsClient}
                vClasses={vClasses}
                vConformites={vConformites}
                vVisiteurs={vVisiteurs}
                vSearch={vSearch}
                onQuickFilterConformite={setVConformites}
              />
            )}
          </main>
        </div>

        {/* Modals */}
        <TaskModal
          isOpen={isTaskModalOpen}
          onClose={() => {
            setIsTaskModalOpen(false);
            setViewingTask(null);
          }}
          task={viewingTask}
        />

        {/* Liens d'Intégration AppSheet */}
        <AppSheetLinksModal
          isOpen={isAppSheetLinksOpen}
          onClose={() => setIsAppSheetLinksOpen(false)}
        />

        {/* PWA / Mobile Install Modal */}
        <PWAInstallModal
          isOpen={isInstallModalOpen}
          onClose={() => setIsInstallModalOpen(false)}
        />

        {/* Modal de Gestion des Accès et Permissions par CDZ */}
        <AccessControlModal
          isOpen={isAccessModalOpen}
          onClose={() => setIsAccessModalOpen(false)}
          permissions={cdzPermissions}
          onSavePermissions={handleSaveCdzPermissions}
          currentAccessMode={accessMode}
          onSelectAccessMode={handleAccessModeChange}
          managersList={managersList}
          onSaveManagersList={handleSaveManagersList}
        />
      </div>
    </div>
  );
}
