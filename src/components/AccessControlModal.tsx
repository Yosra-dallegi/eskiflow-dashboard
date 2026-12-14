import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  ShieldCheck,
  Check,
  RotateCcw,
  Users,
  CheckSquare,
  Square,
  Crown,
  UserPlus,
  Trash2,
  KeyRound,
  Eye,
  EyeOff,
  Search,
  ExternalLink,
  Share2,
  Copy,
  CheckCheck,
  Link2,
  Send,
  Info,
  AlertCircle,
  Loader2,
  Download,
  Upload,
  HardDrive,
  CheckCircle2
} from 'lucide-react';
import {
  CDZ_LIST,
  SUPERVISOR_PROFILES,
  ALL_MODULES,
  ALL_COLLABORATORS,
  ModuleKey,
  CdzPermissions,
  DEFAULT_CDZ_PERMISSIONS,
  ManagerUser
} from '../data/cdzHierarchy';
import {
  setUserPassword,
  resetUserPassword,
  hasCustomPassword,
  syncPasswordsStatusFromServer,
  generateMagicToken,
  AuthPersistenceStatus,
  fetchPersistenceStatus,
  fetchAuthBackup,
  restoreAuthBackup
} from '../services/authService';

interface AccessControlModalProps {
  isOpen: boolean;
  onClose: () => void;
  permissions: Record<string, CdzPermissions>;
  onSavePermissions: (updated: Record<string, CdzPermissions>) => Promise<boolean>;
  onSelectAccessMode: (mode: string) => void;
  managersList: ManagerUser[];
  onSaveManagersList: (managers: ManagerUser[]) => Promise<boolean>;
}

export const AccessControlModal: React.FC<AccessControlModalProps> = ({
  isOpen,
  onClose,
  permissions,
  onSavePermissions,
  onSelectAccessMode,
  managersList,
  onSaveManagersList
}) => {
  const [activeTab, setActiveTab] = useState<'users' | 'passwords'>('users');

  const [localPerms, setLocalPerms] = useState<Record<string, CdzPermissions>>(() => ({
    ...(permissions || {})
  }));
  const [localManagers, setLocalManagers] = useState<ManagerUser[]>(() => [
    ...(managersList || [])
  ]);

  const [editingEmail, setEditingEmail] = useState<string>('mohamed.jouini@vilavi.tn');

  // Create form state
  const [showCreateForm, setShowCreateForm] = useState<boolean>(false);
  const [newNom, setNewNom] = useState<string>('');
  const [newEmail, setNewEmail] = useState<string>('');
  const [newRole, setNewRole] = useState<string>('Chef de Zone');
  const [newIsGlobal, setNewIsGlobal] = useState<boolean>(false);
  const [newModules, setNewModules] = useState<ModuleKey[]>(['pOverview', 'pFrigos']);
  const [newTeamEmails, setNewTeamEmails] = useState<string[]>([]);
  const [createFormError, setCreateFormError] = useState<string | null>(null);
  const [isCreatingUser, setIsCreatingUser] = useState<boolean>(false);

  // Search, banners & inline delete confirmation
  const [searchCollab, setSearchCollab] = useState<string>('');
  const [searchUser, setSearchUser] = useState<string>('');
  const [savedBanner, setSavedBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [pendingDeleteEmail, setPendingDeleteEmail] = useState<string | null>(null);

  // Magic link state (?token=...)
  const [magicLinksByEmail, setMagicLinksByEmail] = useState<Record<string, string>>({});
  const [generatingLinkEmail, setGeneratingLinkEmail] = useState<string | null>(null);
  const [copiedLinkEmail, setCopiedLinkEmail] = useState<string | null>(null);
  const [createdUserShareInfo, setCreatedUserShareInfo] = useState<{ email: string; nom: string; link: string } | null>(null);

  // Password management state
  const [selectedPwdEmail, setSelectedPwdEmail] = useState<string>('yosra.dallegi@vilavi.tn');
  const [newPasswordInput, setNewPasswordInput] = useState<string>('');
  const [showPwdInput, setShowPwdInput] = useState<boolean>(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [isUpdatingPwd, setIsUpdatingPwd] = useState<boolean>(false);
  const [, setPwdVersion] = useState<number>(0);
  const [persistenceStatus, setPersistenceStatus] = useState<AuthPersistenceStatus | null>(null);
  const [isRestoringBackup, setIsRestoringBackup] = useState<boolean>(false);
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (permissions) {
      setLocalPerms({ ...permissions });
    }
  }, [permissions]);

  useEffect(() => {
    if (managersList) {
      setLocalManagers([...managersList]);
    }
  }, [managersList]);

  useEffect(() => {
    if (!isOpen) return;
    syncPasswordsStatusFromServer().then(() => {
      setPwdVersion((v) => v + 1);
    });
    fetchPersistenceStatus().then((st) => {
      if (st) setPersistenceStatus(st);
    });
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const timersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, []);

  const allUserAccounts = useMemo(() => {
    const map = new Map<string, { email: string; nom: string; role: string; isManager: boolean; isCdz: boolean }>();

    map.set('yosra.dallegi@vilavi.tn', {
      email: 'yosra.dallegi@vilavi.tn',
      nom: 'Yosra Dallegi',
      role: 'Direction Commerciale (Admin Total)',
      isManager: true,
      isCdz: false
    });

    (localManagers || []).forEach((m) => {
      if (m?.email && !map.has(m.email.toLowerCase())) {
        map.set(m.email.toLowerCase(), {
          email: m.email.toLowerCase(),
          nom: m.nom || m.email,
          role: m.role || 'Manager Commercial',
          isManager: true,
          isCdz: false
        });
      }
    });

    CDZ_LIST.forEach((c) => {
      const em = c.email.toLowerCase();
      if (!map.has(em)) {
        map.set(em, {
          email: em,
          nom: c.name,
          role: 'Chef de Zone',
          isManager: false,
          isCdz: true
        });
      }
    });

    SUPERVISOR_PROFILES.forEach((s) => {
      const em = s.email.toLowerCase();
      if (!map.has(em)) {
        map.set(em, {
          email: em,
          nom: s.nom,
          role: `Superviseur (${s.cdzName})`,
          isManager: false,
          isCdz: false
        });
      }
    });

    ALL_COLLABORATORS.forEach((c) => {
      const em = c.email.toLowerCase();
      if (!map.has(em)) {
        map.set(em, {
          email: em,
          nom: c.nom,
          role: c.role,
          isManager: false,
          isCdz: false
        });
      }
    });

    Object.keys(localPerms).forEach((em) => {
      const lower = em.toLowerCase();
      if (!map.has(lower)) {
        const p = localPerms[lower];
        map.set(lower, {
          email: lower,
          nom: p.nom || lower,
          role: p.role || 'Collaborateur personnalisé',
          isManager: !!p.isGlobalManager,
          isCdz: false
        });
      }
    });

    return Array.from(map.values());
  }, [localManagers, localPerms]);

  if (!isOpen) return null;

  const scheduleTimer = (fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current = timersRef.current.filter((t) => t !== id);
      fn();
    }, ms);
    timersRef.current.push(id);
  };

  const showError = (msg: string) => {
    setErrorBanner(msg);
    scheduleTimer(() => setErrorBanner((curr) => (curr === msg ? null : curr)), 5000);
  };

  const showSuccess = (msg: string, duration = 3500) => {
    setErrorBanner(null);
    setSavedBanner(msg);
    scheduleTimer(() => setSavedBanner((curr) => (curr === msg ? null : curr)), duration);
  };

  const copyTextWithFallback = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
        return true;
      }
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const handleGenerateAndCopyMagicLink = async (email: string, nom: string, shouldCopy = true): Promise<string | null> => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return null;

    setGeneratingLinkEmail(cleanEmail);
    setErrorBanner(null);
    try {
      const token = await generateMagicToken(cleanEmail);
      if (!token) {
        showError(`Impossible de générer un lien d'accès signé pour ${nom}. Vérifiez votre session Administrateur.`);
        return null;
      }
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://eskiflow-dashboard.onrender.com';
      const link = `${origin}/?token=${encodeURIComponent(token)}`;
      setMagicLinksByEmail((prev) => ({ ...prev, [cleanEmail]: link }));

      if (shouldCopy) {
        const copied = await copyTextWithFallback(link);
        if (copied) {
          setCopiedLinkEmail(cleanEmail);
          showSuccess(`Lien sécurisé généré et copié pour ${nom} !`);
          scheduleTimer(() => setCopiedLinkEmail((curr) => (curr === cleanEmail ? null : curr)), 3000);
        } else {
          showError(`Lien sécurisé généré pour ${nom}, mais la copie automatique a été refusée. Copiez-le manuellement ci-dessous.`);
        }
      }
      return link;
    } catch {
      showError(`Erreur réseau lors de la génération du lien pour ${nom}.`);
      return null;
    } finally {
      setGeneratingLinkEmail(null);
    }
  };

  const currentEditingUser = allUserAccounts.find((u) => u.email === editingEmail.toLowerCase()) || allUserAccounts[0];
  const currentEditingEmail = currentEditingUser?.email.toLowerCase() || '';
  const currentEditingMagicLink = magicLinksByEmail[currentEditingEmail] || '';

  const currentConfig: CdzPermissions = localPerms[currentEditingEmail] || DEFAULT_CDZ_PERMISSIONS[currentEditingEmail] || {
    allowedModules: ['pOverview', 'pFrigos'],
    allowedTeamEmails: (() => {
      const c = CDZ_LIST.find((x) => x.email.toLowerCase() === currentEditingEmail);
      return c ? c.teamEmails : [currentEditingEmail];
    })(),
    isGlobalManager: currentEditingUser?.isManager || false,
    nom: currentEditingUser?.nom,
    role: currentEditingUser?.role
  };

  const handleToggleModule = (moduleKey: ModuleKey) => {
    const current = currentConfig.allowedModules || ['pOverview', 'pFrigos'];
    let updated: ModuleKey[];
    if (current.includes(moduleKey)) {
      if (current.length === 1) {
        showError("Chaque utilisateur doit conserver l'accès à au moins une vue.");
        return;
      }
      updated = current.filter((m) => m !== moduleKey);
    } else {
      updated = [...current, moduleKey];
    }

    setLocalPerms((prev) => ({
      ...prev,
      [currentEditingEmail]: {
        ...currentConfig,
        allowedModules: updated
      }
    }));
  };

  const handleToggleCollaborator = (collabEmail: string) => {
    const currentEmails = (currentConfig.allowedTeamEmails || []).map((e) => e.toLowerCase());
    const target = collabEmail.toLowerCase();
    const updated = currentEmails.includes(target)
      ? currentEmails.filter((e) => e !== target)
      : [...currentEmails, target];

    setLocalPerms((prev) => ({
      ...prev,
      [currentEditingEmail]: {
        ...currentConfig,
        allowedTeamEmails: updated
      }
    }));
  };

  const handleSelectAllCollabs = () => {
    const all = ALL_COLLABORATORS.map((c) => c.email.toLowerCase());
    setLocalPerms((prev) => ({
      ...prev,
      [currentEditingEmail]: {
        ...currentConfig,
        allowedTeamEmails: all
      }
    }));
  };

  const handleSelectSelfOnly = () => {
    setLocalPerms((prev) => ({
      ...prev,
      [currentEditingEmail]: {
        ...currentConfig,
        allowedTeamEmails: [currentEditingEmail]
      }
    }));
  };

  const handleToggleGlobalManager = (isGlobal: boolean) => {
    setLocalPerms((prev) => ({
      ...prev,
      [currentEditingEmail]: {
        ...currentConfig,
        isGlobalManager: isGlobal
      }
    }));

    if (isGlobal) {
      if (!localManagers.some((m) => m.email.toLowerCase() === currentEditingEmail)) {
        setLocalManagers((prev) => [
          ...prev,
          {
            email: currentEditingEmail,
            nom: currentEditingUser?.nom || currentEditingEmail,
            role: currentEditingUser?.role || 'Manager Commercial'
          }
        ]);
      }
    }
  };

  const handleCreateNewAccess = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateFormError(null);
    const cleanEmail = newEmail.trim().toLowerCase();
    const cleanNom = newNom.trim();
    if (!cleanEmail || !cleanNom) {
      setCreateFormError('Veuillez renseigner un nom complet et une adresse email valide.');
      return;
    }
    if (allUserAccounts.some((u) => u.email === cleanEmail)) {
      setCreateFormError(`Un compte avec l'adresse "${cleanEmail}" existe déjà.`);
      return;
    }

    setIsCreatingUser(true);
    try {
      const newPerm: CdzPermissions = {
        allowedModules: newModules.length > 0 ? newModules : ['pOverview', 'pFrigos'],
        allowedTeamEmails: newIsGlobal ? [] : (newTeamEmails.length > 0 ? newTeamEmails : [cleanEmail]),
        isGlobalManager: newIsGlobal,
        nom: cleanNom,
        role: newRole.trim() || 'Collaborateur'
      };

      const updatedPerms = {
        ...localPerms,
        [cleanEmail]: newPerm
      };
      setLocalPerms(updatedPerms);

      let updatedManagers = localManagers;
      if (newIsGlobal) {
        updatedManagers = [
          ...localManagers,
          { email: cleanEmail, nom: cleanNom, role: newRole.trim() || 'Manager Commercial' }
        ];
        setLocalManagers(updatedManagers);
      }

      // 3. Sauvegarde et synchronisation serveur IMMÉDIATE avant génération du lien signé
      const [permsSaved, mgrsSaved] = await Promise.all([
        onSavePermissions(updatedPerms),
        newIsGlobal ? onSaveManagersList(updatedManagers) : Promise.resolve(true)
      ]);
      if (!permsSaved || !mgrsSaved) {
        setCreateFormError("Échec de l'enregistrement sur le serveur. Vérifiez votre session Administrateur.");
        return;
      }

      const magicLink = await handleGenerateAndCopyMagicLink(cleanEmail, cleanNom, false);
      if (magicLink) {
        setCreatedUserShareInfo({
          email: cleanEmail,
          nom: cleanNom,
          link: magicLink
        });
      }

      setNewNom('');
      setNewEmail('');
      setNewRole('Chef de Zone');
      setNewIsGlobal(false);
      setNewModules(['pOverview', 'pFrigos']);
      setNewTeamEmails([]);
      setShowCreateForm(false);
      setEditingEmail(cleanEmail);

      showSuccess(`Compte "${cleanNom}" (${cleanEmail}) créé et synchronisé sur le serveur !`, 5000);
    } finally {
      setIsCreatingUser(false);
    }
  };

  const requestRemoveUser = (emailToRemove: string) => {
    const em = emailToRemove.toLowerCase();
    if (em === 'yosra.dallegi@vilavi.tn' || em === 'yosra.dallgi@vilavi.tn') {
      showError('Le compte principal de Direction ne peut pas être supprimé.');
      return;
    }
    setPendingDeleteEmail(em);
  };

  const confirmRemoveUser = async (emailToRemove: string) => {
    const em = emailToRemove.toLowerCase();
    setPendingDeleteEmail(null);

    const updatedPerms = { ...localPerms };
    delete updatedPerms[em];
    setLocalPerms(updatedPerms);

    const updatedManagers = localManagers.filter((m) => m.email.toLowerCase() !== em);
    setLocalManagers(updatedManagers);

    const [permsSaved, mgrsSaved] = await Promise.all([
      onSavePermissions(updatedPerms),
      onSaveManagersList(updatedManagers)
    ]);
    if (!permsSaved || !mgrsSaved) {
      showError(`Échec de synchronisation serveur lors du retrait de ${emailToRemove}.`);
      return;
    }

    if (editingEmail.toLowerCase() === em) {
      setEditingEmail('mohamed.jouini@vilavi.tn');
    }

    showSuccess(`Accès pour ${emailToRemove} retiré et synchronisé.`);
  };

  const handleSaveAll = async () => {
    const [permsSaved, mgrsSaved] = await Promise.all([
      onSavePermissions(localPerms),
      onSaveManagersList(localManagers)
    ]);
    if (!permsSaved || !mgrsSaved) {
      showError("Échec de l'enregistrement sur le serveur. Vérifiez votre session Administrateur.");
      return;
    }
    showSuccess('Toutes les modifications de sécurité et vues ont été enregistrées avec succès !', 2000);
    scheduleTimer(() => {
      onClose();
    }, 1200);
  };

  const filteredCollabs = ALL_COLLABORATORS.filter((c) => {
    const q = searchCollab.trim().toLowerCase();
    if (!q) return true;
    return c.nom.toLowerCase().includes(q) || c.email.toLowerCase().includes(q) || c.role.toLowerCase().includes(q);
  });

  const filteredUsers = allUserAccounts.filter((u) => {
    const q = searchUser.trim().toLowerCase();
    if (!q) return true;
    return u.nom.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || u.role.toLowerCase().includes(q);
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="access-control-title"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-slate-900/70 backdrop-blur-xs animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-5xl max-h-[92vh] flex flex-col bg-white rounded-3xl shadow-2xl border border-blue-100 overflow-hidden"
      >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="p-2.5 rounded-2xl bg-white/10 backdrop-blur-md shadow-inner text-sky-300 shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 id="access-control-title" className="text-base sm:text-lg font-bold leading-tight flex items-center gap-2 flex-wrap">
                <span>Gestion des Droits d'Accès, Vues & Données</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-blue-500/30 text-sky-200 border border-blue-400/30">
                  {allUserAccounts.length} comptes
                </span>
              </h2>
              <p className="text-xs text-blue-200 mt-0.5">
                Créez de nouveaux accès, choisissez précisément les vues autorisées et délimitez le périmètre des données.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer la gestion des accès"
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/90 hover:text-white transition cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="bg-slate-100 px-4 sm:px-6 pt-2.5 flex items-center gap-2 border-b border-slate-200 shrink-0 overflow-x-auto no-scrollbar">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition flex items-center gap-2 border-t-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'users'
                ? 'bg-white text-blue-600 border-blue-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 border-transparent'
            }`}
          >
            <Users className="w-4 h-4 text-blue-600" />
            <span>Utilisateurs, Vues & Périmètre de Données</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('passwords')}
            className={`px-4 py-2.5 text-xs font-bold rounded-t-xl transition flex items-center gap-2 border-t-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'passwords'
                ? 'bg-white text-blue-600 border-blue-600 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 border-transparent'
            }`}
          >
            <KeyRound className="w-4 h-4 text-indigo-600" />
            <span>Gestion des Mots de Passe</span>
          </button>
        </div>

        {/* Inline Notification Banners */}
        {savedBanner && (
          <div role="status" className="bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-bold px-6 py-2.5 flex items-center justify-between gap-2 shadow-sm animate-in slide-in-from-top-2 shrink-0">
            <div className="flex items-center gap-2">
              <Check className="w-4 h-4 shrink-0" />
              <span>{savedBanner}</span>
            </div>
            <button
              type="button"
              aria-label="Fermer la notification"
              onClick={() => setSavedBanner(null)}
              className="text-white/80 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {errorBanner && (
          <div role="alert" className="bg-rose-600 text-white text-xs font-bold px-6 py-2.5 flex items-center justify-between gap-2 shadow-sm animate-in slide-in-from-top-2 shrink-0">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorBanner}</span>
            </div>
            <button
              type="button"
              aria-label="Fermer l'alerte"
              onClick={() => setErrorBanner(null)}
              className="text-white/80 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* TAB 1 : Users */}
        {activeTab === 'users' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            <div className="flex items-center justify-between gap-4 flex-wrap bg-gradient-to-r from-blue-50 via-indigo-50 to-sky-50 p-4 rounded-2xl border border-blue-100">
              <div>
                <h3 className="text-sm font-bold text-blue-950 flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-blue-600" />
                  Créer un nouvel accès sur mesure
                </h3>
                <p className="text-xs text-blue-800/80 mt-0.5">
                  Attribuez un identifiant avec choix exact des <strong>vues à afficher</strong> et des <strong>données visibles</strong>.
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowCreateForm(!showCreateForm);
                  setCreateFormError(null);
                }}
                className="px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold rounded-xl shadow-md shadow-blue-500/20 transition cursor-pointer flex items-center gap-1.5"
              >
                <UserPlus className="w-4 h-4" />
                {showCreateForm ? 'Masquer le formulaire' : '+ Créer un Nouvel Accès'}
              </button>
            </div>

            {showCreateForm && (
              <form onSubmit={handleCreateNewAccess} className="p-5 bg-white border-2 border-blue-300 rounded-2xl shadow-lg space-y-4 animate-in fade-in duration-150">
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 flex-wrap gap-2">
                  <h4 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <UserPlus className="w-4 h-4 text-blue-600" />
                    Nouveau Collaborateur / Compte
                  </h4>
                  <span className="text-xs text-slate-500">
                    Mot de passe initial communiqué par l'Admin (changement requis à la 1ʳᵉ connexion)
                  </span>
                </div>

                {createFormError && (
                  <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    <span>{createFormError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="create-user-name" className="block text-xs font-semibold text-slate-700 mb-1">Nom complet</label>
                    <input
                      id="create-user-name"
                      type="text"
                      placeholder="Ex: Sami Ben Ali"
                      value={newNom}
                      onChange={(e) => { setNewNom(e.target.value); setCreateFormError(null); }}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="create-user-email" className="block text-xs font-semibold text-slate-700 mb-1">Adresse email Vilavi</label>
                    <input
                      id="create-user-email"
                      type="email"
                      placeholder="sami.benali@vilavi.tn"
                      value={newEmail}
                      onChange={(e) => { setNewEmail(e.target.value); setCreateFormError(null); }}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="create-user-role" className="block text-xs font-semibold text-slate-700 mb-1">Rôle / Fonction</label>
                    <select
                      id="create-user-role"
                      value={newRole}
                      onChange={(e) => {
                        const val = e.target.value;
                        setNewRole(val);
                        if (val === 'Service Logistique') {
                          setNewModules(['pInventaire']);
                          setNewIsGlobal(false);
                        }
                      }}
                      className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                    >
                      <option value="Chef de Zone">Chef de Zone</option>
                      <option value="Superviseur">Superviseur</option>
                      <option value="Service Logistique">Service Logistique</option>
                      <option value="Manager Commercial">Manager Commercial</option>
                      <option value="Auditeur & Contrôle">Auditeur & Contrôle</option>
                      <option value="Direction">Direction</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <span className="block text-xs font-bold text-slate-800">
                    1. Vues (onglets) autorisées pour ce compte :
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {ALL_MODULES.map((mod) => {
                      const isChecked = newModules.includes(mod.key);
                      return (
                        <button
                          key={mod.key}
                          type="button"
                          onClick={() => {
                            if (isChecked) {
                              if (newModules.length > 1) {
                                setNewModules(newModules.filter((m) => m !== mod.key));
                              } else {
                                setCreateFormError('Sélectionnez au moins un module.');
                              }
                            } else {
                              setNewModules([...newModules, mod.key]);
                            }
                          }}
                          className={`p-2.5 rounded-xl border transition cursor-pointer flex items-center gap-2 text-left ${
                            isChecked
                              ? 'bg-blue-50 border-blue-300 text-blue-900 font-bold'
                              : 'bg-slate-50 border-slate-200 text-slate-500'
                          }`}
                        >
                          {isChecked ? <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" /> : <Square className="w-4 h-4 text-slate-400 shrink-0" />}
                          <span className="text-xs truncate">{mod.label.split('(')[0].trim()}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2 pt-2 border-t border-slate-100">
                  <span className="block text-xs font-bold text-slate-800">
                    2. Périmètre des données visibles :
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label
                      className={`p-3 rounded-xl border flex items-center gap-3 cursor-pointer transition ${
                        newIsGlobal ? 'bg-amber-50 border-amber-300 text-amber-950 font-bold shadow-xs' : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="newScope"
                        checked={newIsGlobal}
                        onChange={() => setNewIsGlobal(true)}
                        className="text-amber-600"
                      />
                      <div>
                        <div className="text-xs font-bold">Accès Total 360° (Manager / Direction)</div>
                        <div className="text-[11px] text-slate-500 font-normal">Accès sans filtre à toutes les données de l'entreprise</div>
                      </div>
                    </label>

                    <label
                      className={`p-3 rounded-xl border flex items-center gap-3 cursor-pointer transition ${
                        !newIsGlobal ? 'bg-blue-50 border-blue-300 text-blue-950 font-bold shadow-xs' : 'bg-slate-50 border-slate-200 text-slate-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="newScope"
                        checked={!newIsGlobal}
                        onChange={() => setNewIsGlobal(false)}
                        className="text-blue-600"
                      />
                      <div>
                        <div className="text-xs font-bold">Accès Restreint par Équipe / Collaborateurs</div>
                        <div className="text-[11px] text-slate-500 font-normal">Sélection fine des personnes dont il voit les données</div>
                      </div>
                    </label>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3">
                  <button
                    type="button"
                    onClick={() => setShowCreateForm(false)}
                    className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-800 bg-slate-100 rounded-xl cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={isCreatingUser}
                    className="px-5 py-2 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-bold rounded-xl shadow-md transition cursor-pointer flex items-center gap-1.5 disabled:opacity-50"
                  >
                    {isCreatingUser ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                    <span>Enregistrer l'accès & Générer le lien signé</span>
                  </button>
                </div>
              </form>
            )}

            {/* Share banner after creation */}
            {createdUserShareInfo && (
              <div className="p-5 bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-2xl shadow-xl border border-blue-400/40 space-y-3 animate-in zoom-in-95 duration-200">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-300 flex items-center justify-center font-bold text-lg border border-emerald-400/40 shrink-0">
                      <Check className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-2 flex-wrap">
                        <span>Compte créé et synchronisé : {createdUserShareInfo.nom}</span>
                        <span className="text-[10px] bg-emerald-500/30 text-emerald-200 px-2 py-0.5 rounded-full border border-emerald-400/30 font-bold">
                          Lien signé prêt
                        </span>
                      </h4>
                      <p className="text-xs text-blue-200/90 mt-0.5">
                        Lien personnel signé (?token=...) à transmettre au collaborateur :
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label="Fermer la bannière de lien"
                    onClick={() => setCreatedUserShareInfo(null)}
                    className="text-slate-300 hover:text-white p-1 rounded-lg transition cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                  <input
                    type="text"
                    readOnly
                    aria-label="Lien d'accès signé"
                    value={createdUserShareInfo.link}
                    className="flex-1 min-w-[200px] px-3 py-2 text-xs font-mono bg-white/10 border border-white/20 rounded-xl text-sky-200 select-all focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextWithFallback(createdUserShareInfo.link);
                      if (ok) {
                        setCopiedLinkEmail(createdUserShareInfo.email);
                        showSuccess(`Lien sécurisé copié pour ${createdUserShareInfo.nom} !`);
                        setTimeout(() => setCopiedLinkEmail(null), 3000);
                      } else {
                        showError('Copie automatique refusée. Sélectionnez le lien manuellement.');
                      }
                    }}
                    className="px-3.5 py-2 bg-gradient-to-r from-blue-500 to-indigo-500 hover:from-blue-600 hover:to-indigo-600 text-white text-xs font-bold rounded-xl shadow-md transition flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    {copiedLinkEmail === createdUserShareInfo.email ? (
                      <>
                        <CheckCheck className="w-4 h-4 text-emerald-300" />
                        <span>Lien Copié !</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Copier le lien</span>
                      </>
                    )}
                  </button>
                  <a
                    href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`Bonjour ${createdUserShareInfo.nom}, voici votre lien d'accès personnel pour l'application Eskiflow Vilavi :\n${createdUserShareInfo.link}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-md transition flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Share2 className="w-4 h-4" />
                    <span>WhatsApp</span>
                  </a>
                  <a
                    href={`mailto:${createdUserShareInfo.email}?subject=${encodeURIComponent('Votre accès à Eskiflow Vilavi')}&body=${encodeURIComponent(`Bonjour ${createdUserShareInfo.nom},\n\nVotre accès à l'application Eskiflow Vilavi a été configuré.\n\nVous pouvez y accéder via ce lien personnel sécurisé :\n${createdUserShareInfo.link}\n\nCordialement,\nDirection Vilavi`)}`}
                    className="px-3 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-xl border border-white/20 transition flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Email</span>
                  </a>
                </div>
              </div>
            )}

            {/* Main Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: User list */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Comptes existants ({filteredUsers.length})
                  </h4>
                </div>

                <div className="relative">
                  <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    aria-label="Filtrer les comptes par nom ou email"
                    placeholder="Filtrer par nom ou email..."
                    value={searchUser}
                    onChange={(e) => setSearchUser(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="space-y-2 max-h-[500px] overflow-y-auto pr-1">
                  {filteredUsers.map((user) => {
                    const userEmailLower = user.email.toLowerCase();
                    const isSelected = currentEditingEmail === userEmailLower;
                    const cfg = localPerms[userEmailLower] || DEFAULT_CDZ_PERMISSIONS[userEmailLower];
                    const allowedMods = cfg?.allowedModules || ['pOverview', 'pFrigos'];
                    const isGlobal = cfg?.isGlobalManager || user.isManager;
                    const isPendingDelete = pendingDeleteEmail === userEmailLower;
                    const isGenerating = generatingLinkEmail === userEmailLower;

                    return (
                      <div
                        key={user.email}
                        onClick={() => setEditingEmail(user.email)}
                        className={`p-3 rounded-2xl border transition cursor-pointer space-y-2 ${
                          isSelected
                            ? 'bg-blue-50/80 border-blue-400 shadow-sm ring-2 ring-blue-400/40'
                            : 'bg-white hover:bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate flex items-center gap-1.5">
                              {isGlobal && <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                              <span className="truncate">{user.nom}</span>
                            </div>
                            <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              disabled={isGenerating}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleGenerateAndCopyMagicLink(user.email, user.nom, true);
                              }}
                              className="px-2 py-1 text-[10px] font-bold bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 rounded-lg transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
                              title="Générer et copier un lien signé (?token=...)"
                            >
                              {isGenerating ? (
                                <Loader2 className="w-3 h-3 animate-spin text-blue-600" />
                              ) : copiedLinkEmail === userEmailLower ? (
                                <>
                                  <CheckCheck className="w-3 h-3 text-emerald-600" />
                                  <span>Copié</span>
                                </>
                              ) : (
                                <>
                                  <Link2 className="w-3 h-3 text-blue-600" />
                                  <span>Lien</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectAccessMode(user.email);
                                showSuccess(`Aperçu activé : vous visualisez maintenant le dashboard tel que le voit "${user.nom}".`);
                              }}
                              className="px-2 py-1 text-[10px] font-bold bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 rounded-lg transition cursor-pointer"
                              title="Tester cet accès en direct"
                            >
                              Tester
                            </button>

                            {userEmailLower !== 'yosra.dallegi@vilavi.tn' && userEmailLower !== 'yosra.dallgi@vilavi.tn' && (
                              <button
                                type="button"
                                aria-label={`Supprimer l'accès pour ${user.nom}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  requestRemoveUser(user.email);
                                }}
                                className="p-1 text-slate-400 hover:text-red-600 rounded-lg transition cursor-pointer"
                                title="Supprimer cet accès"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {isPendingDelete && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="p-2 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2 text-[11px]"
                          >
                            <span className="text-rose-900 font-semibold">Retirer cet accès ?</span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setPendingDeleteEmail(null)}
                                className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 font-medium cursor-pointer"
                              >
                                Annuler
                              </button>
                              <button
                                type="button"
                                onClick={() => confirmRemoveUser(user.email)}
                                className="px-2 py-0.5 rounded bg-rose-600 text-white font-bold cursor-pointer"
                              >
                                Confirmer
                              </button>
                            </div>
                          </div>
                        )}

                        <div className="flex items-center gap-1 flex-wrap pt-1 border-t border-slate-100/80 text-[10px]">
                          <span className={`px-1.5 py-0.5 rounded font-bold ${
                            isGlobal ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-700'
                          }`}>
                            {isGlobal ? '360° Total' : `${(cfg?.allowedTeamEmails || []).length} collab.`}
                          </span>
                          <span className="text-slate-300">|</span>
                          {allowedMods.map((m) => (
                            <span key={m} className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-medium">
                              {m === 'pOverview' ? 'Tâches' : m === 'pFrigos' ? 'Frigos' : m === 'pInventaire' ? 'Inventaire' : 'Visites'}
                            </span>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Right Column: User details */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-5">
                <div className="border-b border-slate-100 pb-4 flex items-start justify-between gap-4 flex-wrap">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-blue-600 block mb-0.5">
                      Configuration des droits
                    </span>
                    <h3 className="text-base font-bold text-slate-900 flex items-center gap-2 flex-wrap">
                      <span>{currentEditingUser?.nom}</span>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-medium">
                        {currentEditingUser?.role}
                      </span>
                    </h3>
                    <div className="text-xs text-slate-500 font-mono mt-0.5">{currentEditingUser?.email}</div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      if (!currentEditingUser?.email) return;
                      onSelectAccessMode(currentEditingUser.email);
                      showSuccess(`Session basculée sur "${currentEditingUser.nom}". Fermez le panneau pour voir.`);
                    }}
                    className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-bold rounded-xl border border-blue-200 transition cursor-pointer flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Tester cette vue en direct
                  </button>
                </div>

                {/* Signed Magic Link Card */}
                <div className="bg-gradient-to-r from-blue-50 via-indigo-50/60 to-sky-50 border border-blue-200/90 rounded-2xl p-4 space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white flex items-center justify-center shadow-xs shrink-0">
                        <Link2 className="w-4 h-4" />
                      </div>
                      <div>
                        <h4 className="text-xs font-bold text-slate-900 leading-tight">Lien d'accès sécurisé (?token=...)</h4>
                        <p className="text-[11px] text-slate-500">Génère un jeton signé HMAC pour ouvrir directement sa session AppSheet / Web</p>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                    <input
                      type="text"
                      readOnly
                      aria-label="Lien d'accès signé généré"
                      placeholder="Cliquez sur Générer & Copier pour créer un lien signé..."
                      value={currentEditingMagicLink}
                      className="flex-1 min-w-[200px] px-3 py-2 text-xs font-mono bg-white border border-blue-200 rounded-xl text-slate-700 select-all focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={generatingLinkEmail === currentEditingEmail}
                      onClick={() => handleGenerateAndCopyMagicLink(currentEditingEmail, currentEditingUser?.nom || '', true)}
                      className="px-3.5 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                    >
                      {generatingLinkEmail === currentEditingEmail ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Génération...</span>
                        </>
                      ) : copiedLinkEmail === currentEditingEmail ? (
                        <>
                          <CheckCheck className="w-3.5 h-3.5 text-emerald-300" />
                          <span>Lien Copié !</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          <span>Générer & Copier</span>
                        </>
                      )}
                    </button>
                    {currentEditingMagicLink && (
                      <a
                        href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`Bonjour ${currentEditingUser?.nom}, voici votre lien d'accès personnel pour l'application Eskiflow Vilavi :\n${currentEditingMagicLink}`)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl shadow-xs transition flex items-center gap-1.5 cursor-pointer shrink-0"
                        title="Envoyer par WhatsApp"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                  </div>
                </div>

                {/* 1. Vues autorisées */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                      1. Vues (onglets) autorisées dans le tableau de bord :
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {(currentConfig.allowedModules || []).length} / {ALL_MODULES.length} actives
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ALL_MODULES.map((mod) => {
                      const isAllowed = (currentConfig.allowedModules || []).includes(mod.key);
                      return (
                        <button
                          key={mod.key}
                          type="button"
                          onClick={() => handleToggleModule(mod.key)}
                          className={`p-3 rounded-xl border transition cursor-pointer flex items-center gap-3 text-left ${
                            isAllowed
                              ? 'bg-blue-50/70 border-blue-300 text-blue-950 font-bold shadow-xs'
                              : 'bg-white border-slate-200 text-slate-500'
                          }`}
                        >
                          {isAllowed ? (
                            <CheckSquare className="w-4 h-4 text-blue-600 shrink-0" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-300 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs leading-tight">{mod.label}</div>
                            <div className="text-[10px] text-slate-500 font-normal truncate mt-0.5">{mod.desc}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Périmètre des données visibles */}
                <div className="space-y-3 pt-3 border-t border-slate-100">
                  <span className="text-xs font-bold text-slate-800 uppercase tracking-wide block">
                    2. Périmètre des données autorisées :
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleGlobalManager(true)}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        currentConfig.isGlobalManager
                          ? 'bg-amber-50 border-amber-300 ring-2 ring-amber-400/40 text-amber-950 font-bold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs flex items-center gap-1.5 font-bold">
                        <span>Accès Total 360°</span>
                        {currentConfig.isGlobalManager && <Check className="w-3.5 h-3.5 text-amber-600" />}
                      </div>
                      <div className="text-[11px] text-slate-500 font-normal mt-0.5">
                        Voit l'ensemble des données de toute l'entreprise sans restriction.
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleGlobalManager(false)}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        !currentConfig.isGlobalManager
                          ? 'bg-blue-50 border-blue-300 ring-2 ring-blue-400/40 text-blue-950 font-bold'
                          : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <div className="text-xs flex items-center gap-1.5 font-bold">
                        <span>Accès Restreint</span>
                        {!currentConfig.isGlobalManager && <Check className="w-3.5 h-3.5 text-blue-600" />}
                      </div>
                      <div className="text-[11px] text-slate-500 font-normal mt-0.5">
                        Restreint strictement aux collaborateurs cochés ci-dessous.
                      </div>
                    </button>
                  </div>

                  {!currentConfig.isGlobalManager && (
                    <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 space-y-3 animate-in fade-in">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="text-xs font-bold text-slate-800">
                          Collaborateurs visibles par {currentEditingUser?.nom} ({(currentConfig.allowedTeamEmails || []).length} cochés)
                        </div>
                        <div className="flex items-center gap-2 text-xs">
                          <button
                            type="button"
                            onClick={handleSelectAllCollabs}
                            className="text-blue-600 hover:text-blue-800 font-bold cursor-pointer"
                          >
                            Tout cocher
                          </button>
                          <span className="text-slate-300">·</span>
                          <button
                            type="button"
                            onClick={handleSelectSelfOnly}
                            className="text-slate-600 hover:text-slate-900 font-medium cursor-pointer"
                          >
                            Lui-même uniquement
                          </button>
                        </div>
                      </div>

                      <div className="relative">
                        <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                        <input
                          type="text"
                          aria-label="Rechercher un collaborateur"
                          placeholder="Rechercher un superviseur, prévendeur ou CDZ..."
                          value={searchCollab}
                          onChange={(e) => setSearchCollab(e.target.value)}
                          className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-52 overflow-y-auto p-1 bg-white rounded-xl border border-slate-200">
                        {filteredCollabs.map((collab) => {
                          const isChecked = (currentConfig.allowedTeamEmails || [])
                            .map((e) => e.toLowerCase())
                            .includes(collab.email.toLowerCase());

                          return (
                            <button
                              key={`${collab.email}-${collab.nom}`}
                              type="button"
                              onClick={() => handleToggleCollaborator(collab.email)}
                              className={`p-2 rounded-lg border transition cursor-pointer flex items-center justify-between gap-2 text-left ${
                                isChecked
                                  ? 'bg-blue-50/80 border-blue-200 text-blue-950 font-semibold'
                                  : 'bg-white border-slate-100 text-slate-500'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                {isChecked ? <CheckSquare className="w-3.5 h-3.5 text-blue-600 shrink-0" /> : <Square className="w-3.5 h-3.5 text-slate-300 shrink-0" />}
                                <div className="min-w-0">
                                  <div className="text-xs truncate leading-none">{collab.nom}</div>
                                  <div className="text-[10px] text-slate-500 truncate mt-0.5">{collab.email}</div>
                                </div>
                              </div>
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 shrink-0">
                                {collab.role}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2 : Passwords */}
        {activeTab === 'passwords' && (
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
            <div className="bg-gradient-to-r from-blue-50 via-indigo-50 to-sky-50 border border-blue-200 rounded-2xl p-4 flex items-start gap-3">
              <KeyRound className="w-5 h-5 text-blue-600 shrink-0 mt-0.5" />
              <div className="text-xs text-blue-950 leading-relaxed">
                <strong>Gestion des mots de passe :</strong> Définissez un mot de passe personnalisé (min. 6 caractères) ou réinitialisez-le au mot de passe initial standard (un nouveau mot de passe personnel sera demandé à la prochaine connexion) pour un compte n'ayant pas encore personnalisé son accès.
              </div>
            </div>

            {/* État de persistance Render + Sauvegarde/Restauration JSON */}
            <div className={`rounded-2xl p-4 border flex flex-col md:flex-row md:items-center justify-between gap-3 ${
              persistenceStatus?.mode === 'ephemeral'
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
            }`}>
              <div className="flex items-start gap-3 text-xs">
                {persistenceStatus?.mode === 'ephemeral' ? (
                  <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="font-bold flex items-center gap-2 flex-wrap">
                    <HardDrive className="w-3.5 h-3.5" />
                    <span>
                      {persistenceStatus?.mode === 'upstash'
                        ? 'Persistance Cloud Redis active — vos codes survivent aux mises à jour'
                        : persistenceStatus?.mode === 'gist'
                        ? 'Persistance Cloud GitHub Gist active — vos codes survivent aux mises à jour'
                        : persistenceStatus?.mode === 'disk'
                        ? `Disque persistant actif (${persistenceStatus.dataDir}) — vos codes survivent aux mises à jour`
                        : 'Stockage temporaire (Render Free) — les codes personnalisés sont réinitialisés à chaque MAJ'}
                    </span>
                  </div>
                  <p className="text-[11px] opacity-90 leading-relaxed">
                    {persistenceStatus?.mode === 'ephemeral'
                      ? 'Pour conserver automatiquement tous vos codes sur Render Free sans Disque payant, ajoutez UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN (ou AUTH_PERSIST_GIST_ID + GITHUB_TOKEN) dans Render Environment, ou téléchargez une sauvegarde JSON avant chaque mise à jour.'
                      : `${persistenceStatus?.customPasswordsCount ?? 0} mot(s) de passe personnalisé(s) et ${persistenceStatus?.savedUsersCount ?? 0} profil(s) enregistrés.${persistenceStatus?.lastRemoteSyncAt ? ` Dernière synchro cloud : ${new Date(persistenceStatus.lastRemoteSyncAt).toLocaleString('fr-FR')}.` : ''}`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <button
                  type="button"
                  onClick={async () => {
                    setPwdFeedback(null);
                    const res = await fetchAuthBackup();
                    if (!res.ok || !res.data) {
                      setPwdFeedback({ type: 'error', message: res.error || 'Impossible de générer la sauvegarde.' });
                      return;
                    }
                    const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
                    const url = URL.createObjectURL(blob);
                    const d = new Date();
                    const z = (n: number) => String(n).padStart(2, '0');
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = `eskiflow_sauvegarde_acces_${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}.json`;
                    document.body.appendChild(a);
                    a.click();
                    document.body.removeChild(a);
                    URL.revokeObjectURL(url);
                    setPwdFeedback({ type: 'success', message: 'Sauvegarde des codes et accès téléchargée (.json).' });
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-white border border-slate-300 text-slate-800 hover:bg-slate-50 shadow-2xs cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Sauvegarder (.json)</span>
                </button>

                <input
                  ref={restoreInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    setIsRestoringBackup(true);
                    setPwdFeedback(null);
                    try {
                      const text = await file.text();
                      const parsed = JSON.parse(text);
                      const res = await restoreAuthBackup(parsed);
                      if (res.ok) {
                        setPwdVersion((v) => v + 1);
                        if (parsed.permissions && typeof parsed.permissions === 'object') {
                          setLocalPerms((prev) => ({ ...prev, ...parsed.permissions }));
                        }
                        if (Array.isArray(parsed.managers) && parsed.managers.length > 0) {
                          setLocalManagers(parsed.managers);
                        }
                        const st = await fetchPersistenceStatus();
                        if (st) setPersistenceStatus(st);
                        setPwdFeedback({
                          type: 'success',
                          message: `Sauvegarde restaurée : ${res.restoredPasswords || 0} mot(s) de passe et ${res.restoredUsers || 0} profil(s) rechargés.`
                        });
                      } else {
                        setPwdFeedback({ type: 'error', message: res.error || 'Échec de la restauration.' });
                      }
                    } catch {
                      setPwdFeedback({ type: 'error', message: 'Fichier JSON invalide.' });
                    } finally {
                      setIsRestoringBackup(false);
                    }
                  }}
                />
                <button
                  type="button"
                  disabled={isRestoringBackup}
                  onClick={() => restoreInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isRestoringBackup ? 'Restauration...' : 'Restaurer (.json)'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Sélectionner un compte ({allUserAccounts.length})
                </div>

                <div className="space-y-1.5 max-h-[460px] overflow-y-auto pr-1">
                  {allUserAccounts.map((user) => {
                    const isSelected = selectedPwdEmail.toLowerCase() === user.email.toLowerCase();
                    const isCustom = hasCustomPassword(user.email);

                    return (
                      <button
                        key={user.email}
                        type="button"
                        onClick={() => {
                          setSelectedPwdEmail(user.email);
                          setNewPasswordInput('');
                          setPwdFeedback(null);
                        }}
                        className={`w-full p-2.5 rounded-xl border text-left transition flex items-center justify-between cursor-pointer ${
                          isSelected
                            ? 'bg-blue-50 border-blue-400 ring-2 ring-blue-400/40 shadow-xs'
                            : 'bg-white hover:bg-slate-50 border-slate-200'
                        }`}
                      >
                        <div className="min-w-0 pr-2">
                          <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5 truncate">
                            {user.isManager && <Crown className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                            <span className="truncate">{user.nom}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
                        </div>

                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                          isCustom ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'
                        }`}>
                          {isCustom ? 'Personnalisé' : 'Défaut'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-5">
                <div className="border-b border-slate-100 pb-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-1">
                    Compte sélectionné
                  </div>
                  <div className="text-base font-bold text-slate-900">{selectedPwdEmail}</div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    Statut actuel : {hasCustomPassword(selectedPwdEmail) ? (
                      <span className="text-emerald-700 font-semibold">Mot de passe personnalisé actif</span>
                    ) : (
                      <span className="text-slate-600 font-medium">Mot de passe initial standard</span>
                    )}
                  </div>
                </div>

                {pwdFeedback && (
                  <div
                    role="status"
                    className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                      pwdFeedback.type === 'success'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                    }`}
                  >
                    {pwdFeedback.type === 'success' ? (
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
                    )}
                    <span>{pwdFeedback.message}</span>
                  </div>
                )}

                <div className="space-y-3">
                  <label htmlFor="admin-new-password" className="block text-xs font-bold text-slate-700">
                    Définir un nouveau mot de passe pour ce compte
                  </label>
                  <div className="relative">
                    <input
                      id="admin-new-password"
                      type={showPwdInput ? 'text' : 'password'}
                      value={newPasswordInput}
                      onChange={(e) => setNewPasswordInput(e.target.value)}
                      placeholder="Saisir un nouveau mot de passe (min. 6 car.)"
                      className="w-full px-3.5 py-2.5 pr-10 rounded-xl border border-slate-300 text-slate-900 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                    <button
                      type="button"
                      aria-label={showPwdInput ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                      onClick={() => setShowPwdInput(!showPwdInput)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                    >
                      {showPwdInput ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>

                  <div className="flex items-center gap-2 pt-2 flex-wrap">
                    <button
                      type="button"
                      disabled={isUpdatingPwd || newPasswordInput.trim().length < 6}
                      onClick={async () => {
                        setIsUpdatingPwd(true);
                        setPwdFeedback(null);
                        try {
                          // Synchroniser d'abord les profils modifiés localement pour éviter toute désynchronisation avec le serveur
                          await Promise.all([
                            onSavePermissions(localPerms),
                            onSaveManagersList(localManagers)
                          ]);
                          const result = await setUserPassword(selectedPwdEmail, newPasswordInput.trim());
                          setPwdVersion((v) => v + 1);
                          if (result.ok) {
                            setPwdFeedback({
                              type: 'success',
                              message: `Nouveau mot de passe enregistré côté serveur pour ${selectedPwdEmail}.`
                            });
                            setNewPasswordInput('');
                          } else {
                            setPwdFeedback({
                              type: 'error',
                              message: `Échec de mise à jour du mot de passe pour ${selectedPwdEmail} : ${result.error || 'Vérifiez votre session Administrateur.'}`
                            });
                          }
                        } finally {
                          setIsUpdatingPwd(false);
                        }
                      }}
                      className="px-4 py-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold rounded-xl shadow-sm transition cursor-pointer flex items-center gap-1.5"
                    >
                      <Check className="w-3.5 h-3.5" />
                      Appliquer ce mot de passe
                    </button>

                    <button
                      type="button"
                      disabled={isUpdatingPwd}
                      onClick={async () => {
                        setIsUpdatingPwd(true);
                        setPwdFeedback(null);
                        try {
                          const result = await resetUserPassword(selectedPwdEmail);
                          setPwdVersion((v) => v + 1);
                          if (result.ok) {
                            setPwdFeedback({
                              type: 'success',
                              message: `Mot de passe réinitialisé au mot de passe initial standard pour ${selectedPwdEmail}. Un changement sera demandé à la prochaine connexion.`
                            });
                            setNewPasswordInput('');
                          } else {
                            setPwdFeedback({
                              type: 'error',
                              message: `Impossible de réinitialiser le mot de passe pour ${selectedPwdEmail} : ${result.error || 'Erreur serveur.'}`
                            });
                          }
                        } finally {
                          setIsUpdatingPwd(false);
                        }
                      }}
                      className="px-3.5 py-2 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold rounded-xl transition cursor-pointer flex items-center gap-1.5 disabled:opacity-40"
                    >
                      <RotateCcw className="w-3.5 h-3.5 text-rose-600" />
                      Réinitialiser au mot de passe initial
                    </button>
                  </div>
                </div>

                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200 text-[11px] text-slate-600 space-y-1">
                  <div>• Hachage cryptographique scrypt avec sel aléatoire côté serveur : aucun mot de passe ne transite ou n'est stocké en clair.</div>
                  <div>• Tous les appareils authentifiés utilisent la session sécurisée synchronisée avec le serveur.</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="px-5 sm:px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3 flex-wrap shrink-0">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <Info className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Les modifications sont répercutées immédiatement sur tous les appareils connectés.</span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-slate-600 hover:text-slate-800 bg-white border border-slate-200 rounded-xl transition cursor-pointer"
            >
              Fermer
            </button>
            <button
              type="button"
              onClick={handleSaveAll}
              className="px-5 py-2 text-xs font-bold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-xl shadow-md shadow-blue-500/20 transition cursor-pointer flex items-center gap-1.5"
            >
              <Check className="w-4 h-4" />
              Enregistrer & Synchroniser Tout
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
