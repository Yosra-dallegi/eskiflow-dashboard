import React, { useState, useEffect } from 'react';
import {
  Download,
  RefreshCw,
  Smartphone,
  LayoutGrid,
  Snowflake,
  MoreVertical,
  X,
  ArrowUpCircle,
  ShieldCheck,
  Crown,
  Lock,
  LogOut,
  Link2,
  ClipboardCheck
} from 'lucide-react';
import { ALL_COLLABORATORS, CDZ_LIST, ManagerUser, SUPERVISOR_PROFILES } from '../data/cdzHierarchy';

interface NavbarProps {
  activeTab: 'pOverview' | 'pFrigos' | 'pVisites' | 'pInventaire';
  setActiveTab: (tab: 'pOverview' | 'pFrigos' | 'pVisites' | 'pInventaire') => void;
  accessMode: string;
  onAccessModeChange: (mode: string) => void;
  managersList?: ManagerUser[];
  allowedModules?: ('pOverview' | 'pFrigos' | 'pVisites' | 'pInventaire')[];
  canAccessVisites?: boolean; // Strictement réservé à Sofiene Gafsi, Oubaied, Adnen et Yosra Dallegi
  canAccessInventaire?: boolean; // Directeurs & Service Logistique
  lastMaj: string;
  onRefresh: () => void;
  onExport: () => void;
  onOpenInstallModal?: () => void;
  onOpenAccessControl?: () => void;
  onOpenAppSheetLinks?: () => void;
  onLogout?: () => void;
  isRefreshing?: boolean;
  hasUpdate?: boolean;
  onApplyUpdate?: () => void;
  isAdmin?: boolean;
  canExport?: boolean;
}

export const Navbar: React.FC<NavbarProps> = ({
  activeTab,
  setActiveTab,
  accessMode,
  onAccessModeChange,
  managersList,
  allowedModules,
  canAccessVisites = false,
  canAccessInventaire = false,
  lastMaj,
  onRefresh,
  onExport,
  onOpenInstallModal,
  onOpenAccessControl,
  onOpenAppSheetLinks,
  onLogout,
  isRefreshing,
  hasUpdate,
  onApplyUpdate,
  isAdmin = false,
  canExport = false
}) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!isMobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileMenuOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isMobileMenuOpen]);

  const activeUserLabel = (() => {
    if (!accessMode) return '';
    const mgr = (managersList || []).find((m) => m.email.toLowerCase() === accessMode.toLowerCase());
    if (mgr) return mgr.nom;
    const cdz = CDZ_LIST.find((c) => c.email.toLowerCase() === accessMode.toLowerCase());
    if (cdz) return `CDZ : ${cdz.name}`;
    const sup = SUPERVISOR_PROFILES.find((s) => s.email.toLowerCase() === accessMode.toLowerCase());
    if (sup) return `SUP : ${sup.nom}`;
    const collab = ALL_COLLABORATORS.find((c) => c.email.toLowerCase() === accessMode.toLowerCase());
    if (collab) return `${collab.nom} (${collab.role})`;
    return accessMode;
  })();

  const logistiqueAndBackOffice = (() => {
    const known = new Set<string>([
      ...(managersList || []).map((m) => m.email.toLowerCase()),
      ...CDZ_LIST.map((c) => c.email.toLowerCase()),
      ...SUPERVISOR_PROFILES.map((s) => s.email.toLowerCase())
    ]);
    const list: Array<{ email: string; nom: string; role: string }> = [];
    ALL_COLLABORATORS.forEach((c) => {
      const em = c.email.toLowerCase();
      if (!known.has(em)) {
        known.add(em);
        list.push({ email: em, nom: c.nom, role: c.role });
      }
    });
    return list;
  })();

  const renderAdminScopeSelect = (id: string, className: string) => (
    <select
      id={id}
      aria-label="Périmètre Admin"
      value={accessMode}
      onChange={(e) => onAccessModeChange(e.target.value)}
      className={className}
    >
      <optgroup label="Espace Managers (Accès 360°)">
        {(managersList || []).map((mgr) => (
          <option key={mgr.email} value={mgr.email}>
            {mgr.nom} ({mgr.role})
          </option>
        ))}
      </optgroup>
      {logistiqueAndBackOffice.length > 0 && (
        <optgroup label="Service Logistique & Back-Office">
          {logistiqueAndBackOffice.map((u) => (
            <option key={u.email} value={u.email}>
              {u.nom} ({u.role})
            </option>
          ))}
        </optgroup>
      )}
      <optgroup label="Chefs de Zone (Voir juste leur équipe)">
        {CDZ_LIST.map((cdz) => (
          <option key={cdz.email} value={cdz.email}>
            CDZ : {cdz.name} ({cdz.teamEmails.length} pers.)
          </option>
        ))}
      </optgroup>
      <optgroup label="Superviseurs (Voir leur secteur)">
        {SUPERVISOR_PROFILES.map((sup) => (
          <option key={sup.email} value={sup.email}>
            SUP : {sup.nom} ({sup.cdzName})
          </option>
        ))}
      </optgroup>
    </select>
  );

  return (
    <>
      {/* Main Top Header */}
      <header
        className={
          activeTab === 'pVisites'
            ? "bg-white rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 border border-slate-200 shadow-xs mb-3 sm:mb-4 font-['Inter',sans-serif]"
            : 'bg-white/95 backdrop-blur-md rounded-2xl px-4 py-3 sm:px-5 sm:py-3.5 shadow-sm border border-blue-100/80 mb-3 sm:mb-4'
        }
      >
        <div className="flex items-center justify-between gap-2 sm:gap-4 flex-wrap">
          {/* Brand */}
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0F172A] text-white flex items-center justify-center font-bold text-base sm:text-lg shadow-xs shrink-0">
              <Snowflake className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 leading-none truncate flex items-center gap-1.5">
                Suivi des Tâches & Frigos
                {isAdmin && (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 bg-gradient-to-r from-amber-100 to-yellow-100 text-amber-800 border border-amber-300 rounded-full shadow-xs">
                    <Crown className="w-3 h-3 text-amber-600" />
                    ADMIN
                  </span>
                )}
              </h1>
              <div className="text-[11px] sm:text-xs text-slate-500 mt-1 flex items-center gap-1.5 flex-wrap">
                <span className="font-semibold text-blue-900">Eskiflow · Eskimo / Paname</span>
                <span className="hidden xs:inline">·</span>
                <span className="hidden sm:inline text-slate-500">
                  {lastMaj ? `Données du ${lastMaj}` : 'Données prêtes'}
                </span>
              </div>
            </div>
          </div>

          {/* Desktop Views Bar */}
          <div className="hidden md:flex items-center gap-1.5 bg-slate-100 p-1 rounded-2xl border border-slate-200">
            {(!allowedModules || allowedModules.includes('pOverview')) && (
              <button
                type="button"
                onClick={() => setActiveTab('pOverview')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-2 ${
                  activeTab === 'pOverview'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                }`}
              >
                <LayoutGrid className="w-4 h-4" />
                <span>Suivi des Tâches</span>
              </button>
            )}
            {(!allowedModules || allowedModules.includes('pFrigos')) && (
              <button
                type="button"
                onClick={() => setActiveTab('pFrigos')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-2 ${
                  activeTab === 'pFrigos'
                    ? 'bg-blue-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                }`}
              >
                <Snowflake className="w-4 h-4" />
                <span>Suivi des Frigos</span>
              </button>
            )}
            {canAccessVisites && (
              <button
                type="button"
                onClick={() => setActiveTab('pVisites')}
                className={`px-4 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-2 border ${
                  activeTab === 'pVisites'
                    ? 'bg-[#0B0F17] text-emerald-400 border-[#0B0F17] shadow-sm'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200'
                }`}
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Visites Clients</span>
              </button>
            )}
            {canAccessInventaire && (
              <button
                type="button"
                onClick={() => setActiveTab('pInventaire')}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-2 ${
                  activeTab === 'pInventaire'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-white'
                }`}
              >
                <ClipboardCheck className="w-4 h-4" />
                <span>Inventaire</span>
              </button>
            )}
          </div>

          {/* Access Mode Selector — affiché pour l'Admin */}
          {isAdmin && (
            <div className="hidden sm:flex items-center gap-1.5 bg-amber-50 hover:bg-amber-100/80 px-2.5 py-1.5 rounded-xl border border-amber-200 transition">
              <Crown className="w-4 h-4 text-amber-600 shrink-0" />
              <div className="flex flex-col text-left">
                <label htmlFor="desktop-admin-scope" className="text-[10px] uppercase font-bold text-amber-700 leading-none">
                  Périmètre Admin
                </label>
                {renderAdminScopeSelect(
                  'desktop-admin-scope',
                  'bg-transparent text-xs font-bold text-slate-800 focus:outline-none cursor-pointer pr-1 max-w-[200px]'
                )}
              </div>
              {onOpenAccessControl && (
                <button
                  type="button"
                  onClick={onOpenAccessControl}
                  aria-label="Gérer les droits, modules et accès"
                  className="ml-1 p-1 rounded-lg hover:bg-white text-amber-700 hover:text-amber-900 transition cursor-pointer"
                  title="Gérer les droits, modules et accès (Admin seulement)"
                >
                  <ShieldCheck className="w-4 h-4" />
                </button>
              )}
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Se déconnecter"
                  title="Se déconnecter"
                  className="p-1 rounded-lg hover:bg-white text-amber-700 hover:text-red-600 transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Badge profil pour les non-Admin */}
          {!isAdmin && accessMode && (
            <div className="hidden sm:flex items-center gap-1.5 bg-slate-100 px-2.5 py-1.5 rounded-xl border border-slate-200">
              <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              <div className="text-xs font-semibold text-slate-700 truncate max-w-[180px]">
                {activeUserLabel}
              </div>
              {onLogout && (
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Se déconnecter"
                  title="Se déconnecter"
                  className="ml-1 p-1 rounded-lg hover:bg-slate-200 text-slate-500 hover:text-slate-700 transition cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Actions Bar */}
          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Bouton Liens AppSheet (Strictement réservé à l'administrateur) */}
            {isAdmin && onOpenAppSheetLinks && (
              <button
                type="button"
                onClick={onOpenAppSheetLinks}
                title="Obtenir les liens et formules d'intégration AppSheet"
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-xl transition shadow-xs cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-blue-600" />
                <span className="hidden sm:inline">Liens AppSheet</span>
                <span className="sm:hidden">AppSheet</span>
              </button>
            )}

            {/* Bouton Mise à jour */}
            {hasUpdate && onApplyUpdate && (
              <button
                type="button"
                onClick={onApplyUpdate}
                title="Une nouvelle version est disponible. Cliquez pour mettre à jour."
                className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition cursor-pointer border border-emerald-500"
              >
                <ArrowUpCircle className="w-3.5 h-3.5" />
                <span className="hidden xs:inline">Mise à jour</span>
                <span className="xs:hidden">MàJ</span>
              </button>
            )}

            {/* Refresh */}
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Actualiser les données"
              title="Actualiser les données"
              className={`flex items-center justify-center w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 text-xs font-semibold text-white rounded-xl transition shadow-xs ${
                isRefreshing
                  ? 'bg-blue-400 cursor-wait'
                  : 'bg-blue-600 hover:bg-blue-700 cursor-pointer'
              }`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline ml-1.5">Actualiser</span>
            </button>

            {/* Export (réservé à l'Admin) */}
            {canExport && (
              <button
                type="button"
                onClick={onExport}
                aria-label="Exporter les données affichées vers Excel"
                title="Exporter les données affichées vers Excel"
                className="flex items-center justify-center w-8 h-8 sm:w-auto sm:h-auto sm:px-3 sm:py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl transition cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span className="hidden md:inline ml-1.5">Exporter</span>
              </button>
            )}

            {/* Mobile menu trigger */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              aria-label={isMobileMenuOpen ? 'Fermer le menu mobile' : 'Ouvrir le menu mobile'}
              aria-expanded={isMobileMenuOpen}
              className="md:hidden flex items-center justify-center w-8 h-8 rounded-xl bg-slate-100 text-slate-700 hover:bg-slate-200 transition cursor-pointer"
            >
              {isMobileMenuOpen ? <X className="w-4 h-4" /> : <MoreVertical className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Sub-bar */}
        <div className="md:hidden mt-2 pt-2 border-t border-slate-100 flex items-center justify-around gap-1">
          {(!allowedModules || allowedModules.includes('pOverview')) && (
            <button
              type="button"
              onClick={() => setActiveTab('pOverview')}
              className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition text-center cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'pOverview'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Tâches</span>
            </button>
          )}
          {(!allowedModules || allowedModules.includes('pFrigos')) && (
            <button
              type="button"
              onClick={() => setActiveTab('pFrigos')}
              className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition text-center cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'pFrigos'
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Snowflake className="w-3.5 h-3.5" />
              <span>Frigos</span>
            </button>
          )}
          {canAccessVisites && (
            <button
              type="button"
              onClick={() => setActiveTab('pVisites')}
              className={`flex-1 py-1.5 rounded-xl text-xs font-semibold transition text-center cursor-pointer border flex items-center justify-center gap-1.5 ${
                activeTab === 'pVisites'
                  ? 'bg-[#0B0F17] text-emerald-400 border-[#0B0F17]'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Visites</span>
            </button>
          )}
          {canAccessInventaire && (
            <button
              type="button"
              onClick={() => setActiveTab('pInventaire')}
              className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition text-center cursor-pointer flex items-center justify-center gap-1.5 ${
                activeTab === 'pInventaire'
                  ? 'bg-indigo-600 text-white shadow-xs'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <ClipboardCheck className="w-3.5 h-3.5" />
              <span>Inventaire</span>
            </button>
          )}
        </div>
      </header>

      {/* Mobile Drawer Menu */}
      {isMobileMenuOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Menu Eskiflow"
          onClick={() => setIsMobileMenuOpen(false)}
          className="md:hidden fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex justify-end animate-in fade-in duration-150"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-4/5 max-w-sm bg-white h-full shadow-2xl p-4 flex flex-col justify-between overflow-y-auto"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-blue-600 text-white flex items-center justify-center">
                    <Snowflake className="w-4 h-4" />
                  </span>
                  <span className="font-bold text-slate-800 text-sm">Menu Eskiflow</span>
                </div>
                <button
                  type="button"
                  aria-label="Fermer le menu"
                  onClick={() => setIsMobileMenuOpen(false)}
                  className="p-1.5 rounded-lg text-slate-500 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Profil actif dans le drawer mobile */}
              {accessMode && (
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                    {isAdmin ? (
                      <Crown className="w-4 h-4 text-amber-600" />
                    ) : (
                      <Lock className="w-4 h-4 text-slate-600" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Profil actif
                    </div>
                    <div className="text-xs font-bold text-slate-900 truncate">
                      {activeUserLabel}
                    </div>
                    <div className="text-[11px] text-slate-500 truncate">{accessMode}</div>
                  </div>
                </div>
              )}

              {/* Sélecteur Périmètre Admin dans le drawer mobile */}
              {isAdmin && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 space-y-1.5">
                  <label htmlFor="mobile-admin-scope" className="text-[10px] uppercase font-bold text-amber-800 flex items-center gap-1">
                    <Crown className="w-3.5 h-3.5 text-amber-600" />
                    <span>Périmètre Admin</span>
                  </label>
                  {renderAdminScopeSelect(
                    'mobile-admin-scope',
                    'w-full bg-white border border-amber-200 rounded-lg px-2.5 py-2 text-xs font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-400 cursor-pointer'
                  )}
                </div>
              )}

              {/* Mobile Links */}
              <div className="space-y-2">
                {isAdmin && onOpenAppSheetLinks && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      onOpenAppSheetLinks();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-blue-50 text-blue-700 hover:bg-blue-100 transition cursor-pointer"
                  >
                    <Link2 className="w-4 h-4 text-blue-600" />
                    <span>Liens d'Intégration AppSheet</span>
                  </button>
                )}

                {isAdmin && onOpenAccessControl && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      onOpenAccessControl();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-amber-50 text-amber-800 hover:bg-amber-100 transition cursor-pointer"
                  >
                    <ShieldCheck className="w-4 h-4 text-amber-600" />
                    <span>Gestion des Accès (Admin)</span>
                  </button>
                )}

                {onOpenInstallModal && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMobileMenuOpen(false);
                      onOpenInstallModal();
                    }}
                    className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-slate-700 hover:bg-slate-100 transition cursor-pointer"
                  >
                    <Smartphone className="w-4 h-4 text-slate-500" />
                    <span>Installer l'application sur le téléphone</span>
                  </button>
                )}
              </div>
            </div>

            {/* Bottom logout */}
            {onLogout && (
              <button
                type="button"
                onClick={() => {
                  setIsMobileMenuOpen(false);
                  onLogout();
                }}
                className="w-full mt-4 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Se déconnecter</span>
              </button>
            )}
          </div>
        </div>
      )}
    </>
  );
};
