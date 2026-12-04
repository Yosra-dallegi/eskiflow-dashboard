import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw, ChevronDown, ChevronUp } from 'lucide-react';
import { storageService } from '../services/storageService';

interface Props {
  children: ReactNode;
  scopeLabel?: string;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
  showDetails: boolean;
  confirmingHardReset: boolean;
  isResetting: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null,
    showDetails: false,
    confirmingHardReset: false,
    isResetting: false
  };

  public static getDerivedStateFromError(error: Error): Partial<State> {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Eskiflow Runtime Error caught by ErrorBoundary:', error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleReset = () => {
    try {
      localStorage.removeItem('eskimo_paname_managers_list');
      localStorage.removeItem('eskimo_paname_cdz_permissions');
    } catch {}
    window.location.reload();
  };

  private handleHardReset = async () => {
    this.setState({ isResetting: true });
    try {
      await storageService.clearAll();
      localStorage.clear();
      sessionStorage.clear();
    } catch {}
    window.location.href = '/';
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[360px] bg-gradient-to-br from-slate-900 via-blue-950 to-slate-900 text-white flex items-center justify-center p-4 rounded-2xl">
          <div className="max-w-md w-full bg-white/10 backdrop-blur-xl border border-white/20 rounded-3xl p-6 sm:p-8 text-center shadow-2xl space-y-5">
            <div className="w-14 h-14 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-7 h-7" />
            </div>

            <div>
              <h2 className="text-lg font-bold text-white">
                {this.props.scopeLabel
                  ? `Une erreur est survenue dans ${this.props.scopeLabel}`
                  : "Une erreur d'affichage est survenue"}
              </h2>
              <p className="text-xs text-blue-200/80 mt-1.5 leading-relaxed">
                L'affichage de cette vue a rencontré un incident technique inattendu. Vos données serveur restent protégées.
              </p>
            </div>

            {this.state.error && (
              <div className="text-left">
                <button
                  type="button"
                  onClick={() => this.setState((prev) => ({ showDetails: !prev.showDetails }))}
                  className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-200 hover:text-white transition cursor-pointer"
                >
                  {this.state.showDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  <span>{this.state.showDetails ? 'Masquer les détails techniques' : 'Afficher les détails techniques'}</span>
                </button>

                {this.state.showDetails && (
                  <div className="mt-2 p-3 bg-black/40 rounded-xl border border-white/10 overflow-x-auto max-h-32 text-[11px] font-mono text-rose-300">
                    {this.state.error.message || 'Erreur inconnue'}
                  </div>
                )}
              </div>
            )}

            {!this.state.confirmingHardReset ? (
              <div className="flex flex-col sm:flex-row gap-2 pt-2">
                <button
                  type="button"
                  onClick={this.handleReset}
                  className="flex-1 py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/20"
                >
                  <RotateCcw className="w-4 h-4" />
                  Recharger l'application
                </button>

                <button
                  type="button"
                  onClick={() => this.setState({ confirmingHardReset: true })}
                  className="py-2.5 px-3 bg-white/10 hover:bg-white/20 text-blue-200 text-xs font-semibold rounded-xl transition cursor-pointer"
                  title="Efface les caches locaux (IndexedDB & navigateur) et recharge"
                >
                  Réinitialiser le cache local
                </button>
              </div>
            ) : (
              <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/30 space-y-2.5 text-left">
                <p className="text-xs text-rose-100 leading-relaxed">
                  Confirmer la purge complète du cache local (IndexedDB et stockage navigateur) et le rechargement ?
                </p>
                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    disabled={this.state.isResetting}
                    onClick={() => this.setState({ confirmingHardReset: false })}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    disabled={this.state.isResetting}
                    onClick={this.handleHardReset}
                    className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
                  >
                    {this.state.isResetting ? 'Purge...' : 'Confirmer et réinitialiser'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
