import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FrigoItem, FrigoMouvement } from '../types/task';
import { FRZ_LIBELLES } from '../services/exportService';
import { frDate } from '../utils/helpers';
import { AlertCircle, History, Loader2, RefreshCw, RotateCcw, X } from 'lucide-react';

interface FrigoModalProps {
  frigo: FrigoItem | null;
  onClose: () => void;
}

interface FrigoMouvementsCacheEntry {
  mouvements: FrigoMouvement[];
  total: number;
  maj?: string;
}

interface FrigoMouvementsApiResponse {
  success?: boolean;
  serial?: string;
  total?: number;
  maj?: string;
  mouvements?: FrigoMouvement[];
  error?: string;
  message?: string;
}

const MAX_MOUVEMENTS_CACHE = 200;
const mouvementsCache = new Map<string, FrigoMouvementsCacheEntry>();

function setCachedMouvements(serial: string, entry: FrigoMouvementsCacheEntry): void {
  if (mouvementsCache.has(serial)) {
    mouvementsCache.delete(serial);
  } else if (mouvementsCache.size >= MAX_MOUVEMENTS_CACHE) {
    const oldestKey = mouvementsCache.keys().next().value;
    if (oldestKey !== undefined) {
      mouvementsCache.delete(oldestKey);
    }
  }
  mouvementsCache.set(serial, entry);
}

const FRZ_FICHE: [string, string[]][] = [
  ['Identification', ['serial', 'map', 'habillage', 'usage', 'statutFrz', 'annee', 'nbFrz']],
  ['Client', ['codeClient', 'nomClient']],
  ['Facturation', ['datePremFact', 'dateDerFact']],
  ['Scan et GPS', ['nbScan', 'dateDernScan', 'confFrzGps', 'gpsVisit', 'confClt']],
  ['Contrat et commercial', ['contrat', 'date', 'statut', 'classe', 'codeRep', 'nomRep', 'superviseur', 'chefZone']],
  ['Risque', ['score', 'risque', 'actions']],
  ['Impacts', ['impactActivation', 'impactScan', 'impactRythmeVente', 'impactStatut', 'impactDetection', 'impactGps', 'impactContrat']]
];

const FRZ_DATES = ['datePremFact', 'dateDerFact', 'dateDernScan', 'date'];

export const FrigoModal: React.FC<FrigoModalProps> = ({ frigo, onClose }) => {
  const [mouvements, setMouvements] = useState<FrigoMouvement[]>([]);
  const [totalMouvements, setTotalMouvements] = useState<number>(0);
  const [majMouvements, setMajMouvements] = useState<string | undefined>(undefined);
  const [loadingMouvements, setLoadingMouvements] = useState<boolean>(false);
  const [errorMouvements, setErrorMouvements] = useState<string | null>(null);
  const [hasLoadedMouvements, setHasLoadedMouvements] = useState<boolean>(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const isOpen = Boolean(frigo);
  const activeSerial = frigo ? String(frigo.serial || '').trim() : '';

  const loadMouvements = useCallback(async (serial: string, bypassCache: boolean) => {
    abortControllerRef.current?.abort();

    if (!serial) {
      setMouvements([]);
      setTotalMouvements(0);
      setMajMouvements(undefined);
      setLoadingMouvements(false);
      setErrorMouvements(null);
      setHasLoadedMouvements(true);
      return;
    }

    if (!bypassCache) {
      const cached = mouvementsCache.get(serial);
      if (cached) {
        setMouvements(cached.mouvements);
        setTotalMouvements(cached.total);
        setMajMouvements(cached.maj);
        setLoadingMouvements(false);
        setErrorMouvements(null);
        setHasLoadedMouvements(true);
        return;
      }
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoadingMouvements(true);
    setErrorMouvements(null);
    if (!bypassCache) {
      setMouvements([]);
      setTotalMouvements(0);
      setMajMouvements(undefined);
      setHasLoadedMouvements(false);
    }

    try {
      const response = await fetch(
        `/api/frigos/mouvements?serial=${encodeURIComponent(serial)}`,
        {
          method: 'GET',
          credentials: 'include',
          signal: controller.signal
        }
      );

      const data = (await response.json().catch(() => null)) as FrigoMouvementsApiResponse | null;
      if (controller.signal.aborted) return;

      if (!response.ok || !data || data.success === false) {
        const message =
          data?.error ||
          data?.message ||
          `Erreur lors du chargement des mouvements (${response.status}).`;
        throw new Error(message);
      }

      const list = Array.isArray(data.mouvements) ? data.mouvements : [];
      const total = typeof data.total === 'number' ? data.total : list.length;
      const maj = typeof data.maj === 'string' && data.maj.trim() ? data.maj : undefined;

      setCachedMouvements(serial, { mouvements: list, total, maj });
      setMouvements(list);
      setTotalMouvements(total);
      setMajMouvements(maj);
      setErrorMouvements(null);
      setHasLoadedMouvements(true);
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Impossible de charger l’historique des mouvements.';
      setErrorMouvements(msg);
    } finally {
      if (!controller.signal.aborted) {
        setLoadingMouvements(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      return;
    }

    void loadMouvements(activeSerial, false);

    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, [isOpen, activeSerial, loadMouvements]);

  if (!frigo) return null;

  const handleRefreshMouvements = () => {
    void loadMouvements(activeSerial, true);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="frigo-modal-title"
      onClick={onClose}
      className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 z-50 animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl border border-slate-200"
      >
        {/* Sticky Modal Head */}
        <div className="px-5 sm:px-6 pt-5 pb-4 border-b border-slate-200 bg-white sticky top-0 z-10 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
              Fiche frigo
            </span>
            <h2 id="frigo-modal-title" className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight mt-0.5 break-all">
              {frigo.serial}
            </h2>
            <div className="text-xs text-slate-600 mt-1">
              <strong className="text-slate-800">{frigo.nomClient || '—'}</strong> · Code :{' '}
              <span className="font-mono">{frigo.codeClient || '—'}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="px-3 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-800 border border-slate-200">
              {frigo.statutFrz || 'Statut FRZ —'}
            </span>
            <span
              className={`px-3 py-1 rounded-full text-xs font-semibold ${
                frigo.risque === 'Critique' || frigo.risque === 'Élevé'
                  ? 'bg-rose-100 text-rose-800 border border-rose-200'
                  : frigo.risque === 'Moyen'
                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                  : 'bg-emerald-100 text-emerald-800 border border-emerald-200'
              }`}
            >
              Risque : {frigo.risque || '—'}
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fermer la fiche frigo"
              className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-5">
          {/* Sections Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {FRZ_FICHE.map(([sectionTitle, fields]) => (
              <div
                key={sectionTitle}
                className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 space-y-2"
              >
                <h3 className="text-xs font-bold text-blue-700 uppercase tracking-wide">
                  {sectionTitle}
                </h3>
                <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
                  {fields.map((fKey) => {
                    const label = FRZ_LIBELLES[fKey] || fKey;
                    const rawVal = (frigo as unknown as Record<string, unknown>)[fKey];
                    const val =
                      FRZ_DATES.indexOf(fKey) > -1
                        ? frDate(rawVal != null ? String(rawVal) : undefined)
                        : rawVal === '' || rawVal == null
                        ? '—'
                        : String(rawVal);

                    return (
                      <React.Fragment key={fKey}>
                        <dt className="text-slate-500 truncate" title={label}>
                          {label}
                        </dt>
                        <dd className="font-medium text-slate-900 text-right truncate" title={val}>
                          {val}
                        </dd>
                      </React.Fragment>
                    );
                  })}
                </dl>
              </div>
            ))}
          </div>

          {/* Historique des mouvements du frigo */}
          <section
            aria-labelledby="frigo-mouvements-title"
            aria-busy={loadingMouvements}
            className="bg-slate-50 border border-slate-200/80 rounded-xl p-4 space-y-3.5"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <History className="w-4 h-4 text-blue-700 shrink-0" aria-hidden="true" />
                <h3
                  id="frigo-mouvements-title"
                  className="text-xs font-bold text-blue-700 uppercase tracking-wide"
                >
                  Historique des mouvements du frigo
                </h3>
                {hasLoadedMouvements && (
                  <span
                    className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-100 text-blue-800 border border-blue-200"
                    title="Nombre total de mouvements"
                  >
                    {totalMouvements} {totalMouvements > 1 ? 'mouvements' : 'mouvement'}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                {majMouvements && (
                  <span className="text-[11px] text-slate-500 hidden sm:inline">
                    MÀJ : {majMouvements}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleRefreshMouvements}
                  disabled={loadingMouvements || !activeSerial}
                  aria-label="Actualiser l'historique des mouvements"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 shadow-2xs transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${loadingMouvements ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Actualiser</span>
                </button>
              </div>
            </div>

            {/* Loading state (initial) */}
            {loadingMouvements && mouvements.length === 0 && (
              <div
                role="status"
                aria-live="polite"
                className="flex items-center justify-center gap-2.5 py-8 text-xs font-medium text-slate-600 bg-white rounded-lg border border-slate-200/80"
              >
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" aria-hidden="true" />
                <span>Chargement des mouvements…</span>
              </div>
            )}

            {/* Error state */}
            {errorMouvements && (
              <div
                role="alert"
                className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                  <span className="font-medium break-words">{errorMouvements}</span>
                </div>
                <button
                  type="button"
                  onClick={handleRefreshMouvements}
                  disabled={loadingMouvements}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-white hover:bg-rose-100 text-rose-800 border border-rose-200 transition cursor-pointer shrink-0 disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Réessayer</span>
                </button>
              </div>
            )}

            {/* Empty state */}
            {!loadingMouvements && !errorMouvements && hasLoadedMouvements && mouvements.length === 0 && (
              <div className="py-7 px-4 text-center bg-white rounded-lg border border-dashed border-slate-200 text-xs text-slate-500">
                Aucun mouvement enregistré pour ce frigo.
              </div>
            )}

            {/* Reverse-chronological timeline */}
            {mouvements.length > 0 && (
              <ol className="relative space-y-2.5 pl-4 before:content-[''] before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-px before:bg-slate-200">
                {mouvements.map((mvt, idx) => {
                  const isCurrent = idx === 0;
                  const formattedDate = frDate(mvt.date);
                  const dateTimeLabel = mvt.heure ? `${formattedDate} · ${mvt.heure}` : formattedDate;

                  return (
                    <li
                      key={`${mvt.date}-${mvt.heure ?? ''}-${mvt.codeClient}-${idx}`}
                      className="relative pl-4"
                    >
                      <span
                        aria-hidden="true"
                        className={`absolute -left-[13px] top-3.5 w-2.5 h-2.5 rounded-full ring-4 ring-slate-50 ${
                          isCurrent ? 'bg-emerald-500' : 'bg-slate-300'
                        }`}
                      />
                      <div
                        className={`rounded-lg border p-3 transition ${
                          isCurrent
                            ? 'bg-white border-emerald-200 shadow-2xs'
                            : 'bg-white/90 border-slate-200/90'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap min-w-0">
                            <span className="text-xs font-semibold text-slate-800">
                              {dateTimeLabel}
                            </span>
                            {isCurrent && (
                              <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 border border-emerald-200">
                                Actuel
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                            {mvt.codeClient || '—'}
                          </span>
                        </div>
                        <div className="mt-1.5 text-xs font-medium text-slate-900 break-words">
                          {mvt.nomClient || 'Client non renseigné'}
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
