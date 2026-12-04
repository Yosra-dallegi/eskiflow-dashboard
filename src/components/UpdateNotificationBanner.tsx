import React from 'react';
import { RefreshCw, X, ArrowUpCircle } from 'lucide-react';

interface UpdateNotificationBannerProps {
  hasUpdate: boolean;
  onApplyUpdate: () => void;
  onDismiss: () => void;
}

export const UpdateNotificationBanner: React.FC<UpdateNotificationBannerProps> = ({
  hasUpdate,
  onApplyUpdate,
  onDismiss
}) => {
  if (!hasUpdate) return null;

  return (
    <aside aria-label="Mise à jour disponible" className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[94%] max-w-lg animate-in slide-in-from-top-4 fade-in duration-300">
      <div className="bg-[#0F172A] text-white rounded-2xl p-3.5 shadow-xl border border-slate-700 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
            <ArrowUpCircle className="w-5 h-5" />
          </div>

          <div className="min-w-0">
            <h4 className="text-xs font-bold text-white flex items-center gap-1.5 leading-tight">
              <span>Nouvelle version disponible</span>
              <span className="text-[10px] font-bold uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 px-1.5 py-0.5 rounded-md">
                MàJ
              </span>
            </h4>
            <p className="text-[11px] text-slate-300 truncate mt-0.5">
              Rechargez pour appliquer la dernière version.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={onApplyUpdate}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-semibold text-xs shadow-xs transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Mettre à jour</span>
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Masquer l'alerte de mise à jour"
            className="w-7 h-7 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-white flex items-center justify-center transition cursor-pointer"
            title="Masquer l'alerte"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
};
