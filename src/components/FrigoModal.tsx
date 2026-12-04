import React, { useEffect } from 'react';
import { FrigoItem } from '../types/task';
import { FRZ_LIBELLES } from '../services/exportService';
import { frDate } from '../utils/helpers';
import { X } from 'lucide-react';

interface FrigoModalProps {
  frigo: FrigoItem | null;
  onClose: () => void;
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
  useEffect(() => {
    if (!frigo) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [frigo, onClose]);

  if (!frigo) return null;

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

        {/* Sections Grid */}
        <div className="p-5 sm:p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-4">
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
      </div>
    </div>
  );
};
