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
    <div className="min-h-screen bg-[#0F172A] flex items-center justify-center p-4">
      <div className="max-w-lg w-full bg-white rounded-3xl shadow-2xl overflow-hidden border border-slate-200">
        {/* En-tête sécurisé */}
        <div className="bg-gradient-to-br from-rose-600 via-red-600 to-rose-700 p-8 text-white text-center relative overflow-hidden">
          <div className="absolute -right-8 -top-8 w-36 h-36 bg-white/10 rounded-full blur-xl pointer-events-none" />
          <div className="absolute -left-8 -bottom-8 w-36 h-36 bg-black/10 rounded-full blur-xl pointer-events-none" />

          <div className="w-16 h-16 bg-white/20 backdrop-blur-md rounded-2xl mx-auto flex items-center justify-center mb-4 ring-8 ring-white/10 shadow-lg">
            <ShieldAlert className="w-9 h-9 text-white" />
          </div>

          <span className="inline-block px-3 py-1 bg-white/20 text-white rounded-full text-xs font-bold uppercase tracking-wider mb-2">
            Périmètre de sécurité
          </span>
          <h1 className="text-2xl font-black tracking-tight">Accès Non Autorisé</h1>
          <p className="text-rose-100 text-xs mt-1.5 max-w-sm mx-auto leading-relaxed">
            Vos identifiants ne sont pas autorisés pour accéder à cette ressource.
          </p>
        </div>

        {/* Corps */}
        <div className="p-6 sm:p-8 space-y-6">
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-start gap-3">
            <Lock className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
            <div className="text-xs text-rose-900 min-w-0">
              <span className="font-semibold block text-slate-700 mb-0.5">Compte actif :</span>
              <span className="font-mono font-bold text-rose-700 bg-white px-2 py-0.5 rounded border border-rose-200 truncate block">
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
            className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-2 shadow-md shadow-blue-500/20 transition cursor-pointer"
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
