import React from 'react';
import { ShieldAlert, LogOut, Lock, Mail } from 'lucide-react';

interface AccessDeniedScreenProps {
  currentEmail: string;
  onBackToLogin: () => void;
}

export const AccessDeniedScreen: React.FC<AccessDeniedScreenProps> = ({
  currentEmail,
  onBackToLogin
}) => {
  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 font-['Inter',sans-serif]">
      <div className="max-w-lg w-full bg-white rounded-2xl shadow-sm overflow-hidden border border-slate-200">
        {/* En-tête sécurisé */}
        <div className="bg-[#0F172A] p-7 text-white text-center border-b border-slate-800">
          <div className="w-12 h-12 bg-rose-500/15 border border-rose-500/30 rounded-2xl mx-auto flex items-center justify-center mb-3">
            <ShieldAlert className="w-6 h-6 text-rose-400" />
          </div>

          <span className="inline-block px-2.5 py-0.5 bg-rose-500/15 text-rose-300 border border-rose-500/30 rounded-full text-[11px] font-semibold uppercase tracking-wider mb-2">
            Périmètre de sécurité
          </span>
          <h1 className="text-xl font-bold tracking-tight">Accès Non Autorisé</h1>
          <p className="text-slate-300 text-xs mt-1.5 max-w-sm mx-auto leading-relaxed">
            Vos identifiants ne sont pas autorisés pour accéder à cette ressource.
          </p>
        </div>

        {/* Corps */}
        <div className="p-6 space-y-5">
          <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3">
            <Lock className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-xs text-rose-900 min-w-0">
              <span className="font-semibold block text-slate-700 mb-0.5">Compte actif :</span>
              <span className="font-mono font-semibold text-rose-700 bg-white px-2 py-0.5 rounded border border-rose-200 truncate block">
                {currentEmail || '(Non identifié)'}
              </span>
              <p className="text-rose-800/80 mt-1.5 leading-normal">
                Conformément à la politique Vilavi, l'accès aux données des tâches, visites géolocalisées, frigos et ventes est strictement restreint aux profils habilités.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onBackToLogin}
            className="w-full py-2.5 bg-[#0F172A] hover:bg-slate-800 text-white rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Revenir à l'écran de connexion</span>
          </button>

          <div className="pt-2 border-t border-slate-100 text-center">
            <span className="text-[11px] text-slate-500 block mb-1">
              Vous faites partie de l'équipe et devriez avoir accès ?
            </span>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-slate-100 rounded-full text-[11px] font-medium text-slate-700">
              <Mail className="w-3.5 h-3.5 text-slate-500" />
              <span>Contactez la Direction Commerciale pour habilitation.</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
