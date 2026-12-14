import React from 'react';
import { MultiSelectFilter } from './MultiSelectFilter';

interface SidebarProps {
  activeTab: 'pOverview' | 'pFrigos' | 'pVisites' | 'pInventaire';

  // Overview filters (Multi-select)
  filterChefs: string[];
  setFilterChefs: (v: string[]) => void;
  uniqueChefs: string[];

  filterSuperviseurs: string[];
  setFilterSuperviseurs: (v: string[]) => void;
  uniqueSuperviseurs: string[];

  filterCdrs: string[];
  setFilterCdrs: (v: string[]) => void;
  uniqueCdrs: string[];

  filterTitres: string[];
  setFilterTitres: (v: string[]) => void;
  uniqueTitres: string[];

  filterEtats: string[];
  setFilterEtats: (v: string[]) => void;

  filterDemandeurs: string[];
  setFilterDemandeurs: (v: string[]) => void;
  uniqueDemandeurs: string[];

  filterFid: string;
  setFilterFid: (v: string) => void;
  filterFrom: string;
  setFilterFrom: (v: string) => void;
  filterTo: string;
  setFilterTo: (v: string) => void;
  filterCaMin: string;
  setFilterCaMin: (v: string) => void;
  filterCaMax: string;
  setFilterCaMax: (v: string) => void;
  filterSearch: string;
  setFilterSearch: (v: string) => void;
  onResetOverview: () => void;

  // Frigos filters (Multi-select)
  zSerial: string;
  setZSerial: (v: string) => void;

  zStatuts: string[];
  setZStatuts: (v: string[]) => void;
  uniqueFrzStatuts: string[];

  zAnnees: string[];
  setZAnnees: (v: string[]) => void;
  uniqueFrzAnnees: string[];

  zContrats: string[];
  setZContrats: (v: string[]) => void;
  uniqueFrzContrats: string[];

  zReps: string[];
  setZReps: (v: string[]) => void;
  uniqueFrzReps: string[];

  zSups: string[];
  setZSups: (v: string[]) => void;
  uniqueFrzSups: string[];

  zChefs: string[];
  setZChefs: (v: string[]) => void;
  uniqueFrzChefs: string[];

  zRisques: string[];
  setZRisques: (v: string[]) => void;
  uniqueFrzRisques: string[];

  zActions: string[];
  setZActions: (v: string[]) => void;
  uniqueFrzActions: string[];

  onResetFrigos: () => void;

  // Visites Confidentielles filters (Thème sombre)
  vDateFrom?: string;
  setVDateFrom?: (v: string) => void;
  vDateTo?: string;
  setVDateTo?: (v: string) => void;
  vChefs?: string[];
  setVChefs?: (v: string[]) => void;
  uniqueVisChefs?: string[];
  vCdrs?: string[];
  setVCdrs?: (v: string[]) => void;
  uniqueVisCdrs?: string[];
  vReps?: string[];
  setVReps?: (v: string[]) => void;
  uniqueVisReps?: string[];
  vStatutsClient?: string[];
  setVStatutsClient?: (v: string[]) => void;
  uniqueVisStatutsClient?: string[];
  vClasses?: string[];
  setVClasses?: (v: string[]) => void;
  uniqueVisClasses?: string[];
  vConformites?: string[];
  setVConformites?: (v: string[]) => void;
  vVisiteurs?: string[];
  setVVisiteurs?: (v: string[]) => void;
  uniqueVisVisiteurs?: string[];
  vSearch?: string;
  setVSearch?: (v: string) => void;
  onResetVisites?: () => void;

  // Inventaire Frigos filters (Direction & Logistique)
  iSearch?: string;
  setISearch?: (v: string) => void;
  iDateFrom?: string;
  setIDateFrom?: (v: string) => void;
  iDateTo?: string;
  setIDateTo?: (v: string) => void;
  iDepots?: string[];
  setIDepots?: (v: string[]) => void;
  uniqueInvDepots?: string[];
  iHabillages?: string[];
  setIHabillages?: (v: string[]) => void;
  uniqueInvHabillages?: string[];
  iEtats?: string[];
  setIEtats?: (v: string[]) => void;
  iStatutsFrigo?: string[];
  setIStatutsFrigo?: (v: string[]) => void;
  iStatuts?: string[];
  setIStatuts?: (v: string[]) => void;
  uniqueInvStatuts?: string[];
  iUsers?: string[];
  setIUsers?: (v: string[]) => void;
  uniqueInvUsers?: string[];
  iPieces?: string[];
  setIPieces?: (v: string[]) => void;
  uniqueInvPieces?: string[];
  onResetInventaire?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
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
  onResetOverview,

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
  onResetFrigos,

  vDateFrom = '',
  setVDateFrom,
  vDateTo = '',
  setVDateTo,
  vChefs = [],
  setVChefs,
  uniqueVisChefs = [],
  vCdrs = [],
  setVCdrs,
  uniqueVisCdrs = [],
  vReps = [],
  setVReps,
  uniqueVisReps = [],
  vStatutsClient = [],
  setVStatutsClient,
  uniqueVisStatutsClient = [],
  vClasses = [],
  setVClasses,
  uniqueVisClasses = [],
  vConformites = [],
  setVConformites,
  vVisiteurs = [],
  setVVisiteurs,
  uniqueVisVisiteurs = [],
  vSearch = '',
  setVSearch,
  onResetVisites,

  iSearch = '',
  setISearch,
  iDateFrom = '',
  setIDateFrom,
  iDateTo = '',
  setIDateTo,
  iDepots = [],
  setIDepots,
  uniqueInvDepots = [],
  iHabillages = [],
  setIHabillages,
  uniqueInvHabillages = [],
  iEtats = [],
  setIEtats,
  iStatutsFrigo = [],
  setIStatutsFrigo,
  iStatuts = [],
  setIStatuts,
  uniqueInvStatuts = [],
  iUsers = [],
  setIUsers,
  uniqueInvUsers = [],
  iPieces = [],
  setIPieces,
  uniqueInvPieces = [],
  onResetInventaire
}) => {
  const isVisitesMode = activeTab === 'pVisites';
  return (
    <aside
      aria-label="Filtres latéraux"
      className={
        isVisitesMode
          ? "bg-[#0B0F17] rounded-2xl p-4 border border-slate-800/90 shadow-lg flex flex-col gap-4 text-slate-200 font-['Inter',sans-serif]"
          : 'bg-white rounded-2xl p-4 shadow-sm border border-slate-100 flex flex-col gap-4'
      }
    >
      {/* Overview Filters */}
      {activeTab === 'pOverview' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-sm font-bold text-slate-900">
              Filtres des tâches
            </h2>
            <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
              Choix multiple
            </span>
          </div>

          <MultiSelectFilter
            label="Chef de zone"
            placeholder="Tous les chefs autorisés"
            options={uniqueChefs}
            selectedValues={filterChefs}
            onChange={setFilterChefs}
          />

          <MultiSelectFilter
            label="Superviseur"
            placeholder="Tous les superviseurs autorisés"
            options={uniqueSuperviseurs}
            selectedValues={filterSuperviseurs}
            onChange={setFilterSuperviseurs}
          />

          <MultiSelectFilter
            label="Délégation (CDR)"
            placeholder="Toutes les délégations"
            options={uniqueCdrs}
            selectedValues={filterCdrs}
            onChange={setFilterCdrs}
          />

          <MultiSelectFilter
            label="Type de tâche"
            placeholder="Tous les types"
            options={uniqueTitres}
            selectedValues={filterTitres}
            onChange={setFilterTitres}
          />

          <MultiSelectFilter
            label="État d'avancement"
            placeholder="Tous les états"
            options={['Terminée', 'En attente', 'En retard']}
            selectedValues={filterEtats}
            onChange={setFilterEtats}
          />

          <MultiSelectFilter
            label="Demandeur"
            placeholder="Tous les demandeurs"
            options={uniqueDemandeurs}
            selectedValues={filterDemandeurs}
            onChange={setFilterDemandeurs}
          />

          <div className="space-y-1">
            <label htmlFor="filter-fidelite" className="text-xs font-semibold text-slate-700 block">
              Programme Fidélité
            </label>
            <select
              id="filter-fidelite"
              value={filterFid}
              onChange={(e) => setFilterFid(e.target.value)}
              className="w-full text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2 focus:outline-none focus:border-blue-500 focus:bg-white cursor-pointer"
            >
              <option value="">Tous les clients</option>
              <option value="oui">Inscrits au programme fidélité</option>
              <option value="non">Non inscrits</option>
            </select>
          </div>

          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-700 block">Échéance du / au</span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                aria-label="Date d'échéance de début"
                value={filterFrom}
                onChange={(e) => setFilterFrom(e.target.value)}
                className="w-full text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2 focus:outline-none focus:border-blue-500 focus:bg-white"
              />
              <input
                type="date"
                aria-label="Date d'échéance de fin"
                value={filterTo}
                onChange={(e) => setFilterTo(e.target.value)}
                className="w-full text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2 focus:outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-xs font-semibold text-slate-700 block">CA 2026 min / max (TND)</span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                aria-label="CA 2026 minimum (TND)"
                placeholder="Min"
                value={filterCaMin}
                onChange={(e) => setFilterCaMin(e.target.value)}
                className="w-full text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2 focus:outline-none focus:border-blue-500 focus:bg-white"
              />
              <input
                type="number"
                aria-label="CA 2026 maximum (TND)"
                placeholder="Max"
                value={filterCaMax}
                onChange={(e) => setFilterCaMax(e.target.value)}
                className="w-full text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2 focus:outline-none focus:border-blue-500 focus:bg-white"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="filter-tasks-search" className="text-xs font-semibold text-slate-700 block">
              Recherche libre
            </label>
            <input
              id="filter-tasks-search"
              type="text"
              placeholder="Code, client, mot-clé…"
              value={filterSearch}
              onChange={(e) => setFilterSearch(e.target.value)}
              className="w-full text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2 focus:outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>

          <button
            type="button"
            onClick={onResetOverview}
            className="w-full mt-2 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
          >
            Réinitialiser les filtres
          </button>
        </div>
      )}

      {/* Frigos Filters */}
      {activeTab === 'pFrigos' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2">
            <h2 className="text-sm font-bold text-slate-900">
              Filtres frigos
            </h2>
            <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
              Choix multiple
            </span>
          </div>

          <div className="flex flex-col text-xs font-medium text-slate-500 gap-1">
            <label htmlFor="filter-frigo-serial" className="font-semibold text-slate-700">
              N° de série
            </label>
            <input
              id="filter-frigo-serial"
              type="text"
              placeholder="Rechercher un n° de série…"
              value={zSerial}
              onChange={(e) => setZSerial(e.target.value)}
              className="text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2 focus:outline-none focus:border-blue-500 focus:bg-white"
            />
          </div>

          <MultiSelectFilter
            label="Chef de zone"
            placeholder="Tous les chefs autorisés"
            options={uniqueFrzChefs}
            selectedValues={zChefs}
            onChange={setZChefs}
          />

          <MultiSelectFilter
            label="Superviseur"
            placeholder="Tous les superviseurs autorisés"
            options={uniqueFrzSups}
            selectedValues={zSups}
            onChange={setZSups}
          />

          <MultiSelectFilter
            label="Représentant"
            placeholder="Tous les représentants autorisés"
            options={uniqueFrzReps}
            selectedValues={zReps}
            onChange={setZReps}
          />

          <MultiSelectFilter
            label="Statut FRZ"
            placeholder="Tous les statuts"
            options={uniqueFrzStatuts}
            selectedValues={zStatuts}
            onChange={setZStatuts}
          />

          <MultiSelectFilter
            label="Année"
            placeholder="Toutes les années"
            options={uniqueFrzAnnees}
            selectedValues={zAnnees}
            onChange={setZAnnees}
          />

          <MultiSelectFilter
            label="Contrat"
            placeholder="Tous les contrats"
            options={uniqueFrzContrats}
            selectedValues={zContrats}
            onChange={setZContrats}
          />

          <MultiSelectFilter
            label="Statut risque"
            placeholder="Tous les risques"
            options={uniqueFrzRisques}
            selectedValues={zRisques}
            onChange={setZRisques}
          />

          <MultiSelectFilter
            label="Actions requises"
            placeholder="Toutes les actions"
            options={uniqueFrzActions}
            selectedValues={zActions}
            onChange={setZActions}
          />

          <button
            type="button"
            onClick={onResetFrigos}
            className="w-full mt-2 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
          >
            Réinitialiser les filtres
          </button>
        </div>
      )}

      {/* Visites Confidentielles Filters — Obsidian Dark Sidebar */}
      {activeTab === 'pVisites' && setVChefs && setVCdrs && setVReps && setVStatutsClient && setVClasses && setVConformites && setVVisiteurs && setVSearch && setVDateFrom && setVDateTo && onResetVisites && (
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <h2 className="text-sm font-semibold text-white tracking-tight">
              Filtres Conformité
            </h2>
            <span className="text-[10px] font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full">
              Confidentiel
            </span>
          </div>

          <div className="space-y-1">
            <label htmlFor="filter-visites-search" className="text-xs font-medium text-slate-300 block">
              Recherche libre
            </label>
            <input
              id="filter-visites-search"
              type="text"
              placeholder="Code, client, visiteur…"
              value={vSearch}
              onChange={(e) => setVSearch(e.target.value)}
              className="w-full text-xs text-slate-100 placeholder-slate-500 bg-[#141A24] border border-slate-800 rounded-lg p-2 focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-300 block">Période visites (du / au)</span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                aria-label="Date de visite de début"
                value={vDateFrom}
                onChange={(e) => setVDateFrom(e.target.value)}
                className="w-full text-xs text-slate-100 bg-[#141A24] border border-slate-800 rounded-lg p-2 focus:outline-none focus:border-emerald-500 [color-scheme:dark]"
              />
              <input
                type="date"
                aria-label="Date de visite de fin"
                value={vDateTo}
                onChange={(e) => setVDateTo(e.target.value)}
                className="w-full text-xs text-slate-100 bg-[#141A24] border border-slate-800 rounded-lg p-2 focus:outline-none focus:border-emerald-500 [color-scheme:dark]"
              />
            </div>
          </div>

          <MultiSelectFilter
            label="Statut Conformité"
            placeholder="Tous les statuts"
            options={[
              'Conforme (Sur site)',
              'Partiellement conforme',
              'Non conforme (Hors zone)',
              'Non visité'
            ]}
            selectedValues={vConformites}
            onChange={setVConformites}
            darkTheme
          />

          <MultiSelectFilter
            label="Visiteur (Terrain)"
            placeholder="Tous les visiteurs"
            options={uniqueVisVisiteurs}
            selectedValues={vVisiteurs}
            onChange={setVVisiteurs}
            darkTheme
          />

          <MultiSelectFilter
            label="Chef de zone"
            placeholder="Toutes les zones"
            options={uniqueVisChefs}
            selectedValues={vChefs}
            onChange={setVChefs}
            darkTheme
          />

          <MultiSelectFilter
            label="Délégation (CDR)"
            placeholder="Toutes les délégations"
            options={uniqueVisCdrs}
            selectedValues={vCdrs}
            onChange={setVCdrs}
            darkTheme
          />

          <MultiSelectFilter
            label="Représentant"
            placeholder="Tous les représentants"
            options={uniqueVisReps}
            selectedValues={vReps}
            onChange={setVReps}
            darkTheme
          />

          <MultiSelectFilter
            label="Statut Base Client"
            placeholder="Actif / Non actif"
            options={uniqueVisStatutsClient}
            selectedValues={vStatutsClient}
            onChange={setVStatutsClient}
            darkTheme
          />

          <MultiSelectFilter
            label="Classe Client"
            placeholder="Toutes les classes"
            options={uniqueVisClasses}
            selectedValues={vClasses}
            onChange={setVClasses}
            darkTheme
          />

          <button
            type="button"
            onClick={onResetVisites}
            className="w-full mt-2 py-2 text-xs font-semibold text-slate-200 bg-[#141A24] hover:bg-slate-800 rounded-xl border border-slate-700 transition cursor-pointer"
          >
            Réinitialiser les filtres
          </button>
        </div>
      )}

      {/* Inventaire Frigos Filters (Direction & Service Logistique) */}
      {activeTab === 'pInventaire' && setISearch && setIDateFrom && setIDateTo && setIDepots && setIHabillages && setIEtats && setIStatuts && setIUsers && onResetInventaire && (
        <div className="space-y-3">
          <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
            <h2 className="text-sm font-semibold text-slate-900 tracking-tight">
              Filtres Inventaire
            </h2>
            <span className="text-[10px] font-semibold text-indigo-700 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded-full">
              Dépôts
            </span>
          </div>

          <div className="space-y-1">
            <label htmlFor="filter-inv-search" className="text-xs font-medium text-slate-700 block">
              Recherche série / ID
            </label>
            <input
              id="filter-inv-search"
              type="text"
              placeholder="N° série, ID, dépôt, agent…"
              value={iSearch}
              onChange={(e) => setISearch(e.target.value)}
              className="w-full text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />
          </div>

          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-700 block">Date inventaire (du / au)</span>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                aria-label="Date inventaire début"
                value={iDateFrom}
                onChange={(e) => setIDateFrom(e.target.value)}
                className="w-full text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2 focus:outline-none focus:border-indigo-500"
              />
              <input
                type="date"
                aria-label="Date inventaire fin"
                value={iDateTo}
                onChange={(e) => setIDateTo(e.target.value)}
                className="w-full text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-lg p-2 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <MultiSelectFilter
            label="Dépôt"
            placeholder="Tous les dépôts"
            options={uniqueInvDepots}
            selectedValues={iDepots}
            onChange={setIDepots}
          />

          {setIStatutsFrigo && (
            <MultiSelectFilter
              label="Statut Frigo (calculé)"
              placeholder="Tous les statuts frigo"
              options={['Neuf', 'Disponible', 'À réparer', 'Irréparable', 'Ferraille']}
              selectedValues={iStatutsFrigo}
              onChange={setIStatutsFrigo}
            />
          )}

          {setIPieces && uniqueInvPieces.length > 0 && (
            <MultiSelectFilter
              label="Pièce dispo (Irréparable)"
              placeholder="Toutes les pièces"
              options={uniqueInvPieces}
              selectedValues={iPieces}
              onChange={setIPieces}
            />
          )}

          <MultiSelectFilter
            label="État global"
            placeholder="Tous les états"
            options={['Bon état', 'À planifier', 'Urgent', 'Non réparable']}
            selectedValues={iEtats}
            onChange={setIEtats}
          />

          <MultiSelectFilter
            label="Habillage"
            placeholder="Tous les habillages"
            options={uniqueInvHabillages}
            selectedValues={iHabillages}
            onChange={setIHabillages}
          />

          <MultiSelectFilter
            label="Statut déclaré"
            placeholder="Tous les statuts"
            options={uniqueInvStatuts}
            selectedValues={iStatuts}
            onChange={setIStatuts}
          />

          <MultiSelectFilter
            label="Contrôleur"
            placeholder="Tous les utilisateurs"
            options={uniqueInvUsers}
            selectedValues={iUsers}
            onChange={setIUsers}
          />

          <button
            type="button"
            onClick={onResetInventaire}
            className="w-full mt-2 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition cursor-pointer"
          >
            Réinitialiser les filtres
          </button>
        </div>
      )}
    </aside>
  );
};
