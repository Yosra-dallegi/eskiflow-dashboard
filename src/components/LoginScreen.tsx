import React, { useState, useEffect } from 'react';
import { LogIn, Mail, Lock, Eye, EyeOff, Loader2, Snowflake, ChevronDown, ChevronUp } from 'lucide-react';
import { AuthUser } from '../types/task';
import { loginWithPassword } from '../services/authService';

interface LoginScreenProps {
  onLoginSuccess: (user: AuthUser) => void;
  initialEmail?: string;
  initialError?: string | null;
  googleEnabled?: boolean;
  passwordEnabled?: boolean;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLoginSuccess,
  initialEmail = '',
  initialError = null,
  googleEnabled = false,
  passwordEnabled = true
}) => {
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordFallback, setShowPasswordFallback] = useState(!googleEnabled);
  const [isGoogleRedirecting, setIsGoogleRedirecting] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(initialError);

  useEffect(() => {
    if (!googleEnabled) {
      setShowPasswordFallback(true);
    } else if (!passwordEnabled) {
      setShowPasswordFallback(false);
    }
  }, [googleEnabled, passwordEnabled]);

  useEffect(() => {
    if (initialEmail) {
      setEmail(initialEmail);
    }
  }, [initialEmail]);

  useEffect(() => {
    if (initialError) {
      setError(initialError);
    }
  }, [initialError]);

  const handleGoogleLogin = () => {
    if (isGoogleRedirecting || isLoading) return;
    setError(null);
    setIsGoogleRedirecting(true);
    const emailHint = email.trim().toLowerCase();
    const hintQuery = emailHint.endsWith('@vilavi.tn') ? `?email=${encodeURIComponent(emailHint)}` : '';
    window.location.assign(`/api/auth/google${hintQuery}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const emailLower = email.trim().toLowerCase();
    const cleanPwd = password.trim();

    if (!emailLower || !cleanPwd) {
      setError('Veuillez renseigner votre email et votre mot de passe.');
      return;
    }

    setIsLoading(true);
    try {
      const result = await loginWithPassword(emailLower, cleanPwd);
      if (!result.ok || !result.user) {
        setError(result.error || 'Email ou mot de passe incorrect.');
        return;
      }
      onLoginSuccess(result.user);
    } catch {
      setError('Une erreur est survenue lors de la vérification. Veuillez réessayer.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-4 font-['Inter',sans-serif]">
      <div className="w-full max-w-sm">
        {/* Brand Header */}
        <div className="text-center mb-7">
          <div className="inline-flex items-center justify-center w-12 h-12 rounded-2xl bg-[#0F172A] text-white shadow-sm mb-3">
            <Snowflake className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Eskiflow</h1>
          <p className="text-slate-500 text-xs font-medium mt-1">Vilavi · Eskimo / Paname</p>
        </div>

        {/* Login Card */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 shadow-sm">
          <h2 className="text-slate-900 font-bold text-base mb-1.5">Connexion à l'espace de suivi</h2>
          {googleEnabled && (
            <p className="text-slate-500 text-xs mb-5 leading-relaxed">
              Connectez-vous directement avec votre compte professionnel <span className="font-semibold text-slate-700">@vilavi.tn</span>.
            </p>
          )}

          {/* Error message */}
          {error && (
            <div role="alert" className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs leading-relaxed">
              {error}
            </div>
          )}

          {/* Primary Google Workspace SSO */}
          {googleEnabled && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={handleGoogleLogin}
                disabled={isGoogleRedirecting || isLoading}
                className="w-full flex items-center justify-center gap-3 py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-800 font-semibold text-sm shadow-xs disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
              >
                {isGoogleRedirecting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
                    <span>Redirection vers Google...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                      <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                    </svg>
                    <span>Se connecter avec Google (@vilavi.tn)</span>
                  </>
                )}
              </button>

              {passwordEnabled && (
                <div className="relative flex items-center py-1">
                  <div className="flex-grow border-t border-slate-200" />
                  <button
                    type="button"
                    onClick={() => setShowPasswordFallback((prev) => !prev)}
                    className="px-3 text-[11px] font-medium text-slate-400 hover:text-slate-600 inline-flex items-center gap-1 transition cursor-pointer"
                  >
                    <span>Connexion par mot de passe</span>
                    {showPasswordFallback ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                  </button>
                  <div className="flex-grow border-t border-slate-200" />
                </div>
              )}
            </div>
          )}

          {(!googleEnabled || (passwordEnabled && showPasswordFallback)) && (
            <form onSubmit={handleSubmit} className={`space-y-4 ${googleEnabled ? 'mt-3' : 'mt-4'}`}>
              {/* Email */}
              <div>
                <label htmlFor="login-email" className="block text-slate-700 text-xs font-semibold mb-1.5">
                  Adresse email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    id="login-email"
                    type="email"
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); setError(null); }}
                    placeholder="prenom.nom@vilavi.tn"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 focus:bg-white transition text-sm"
                    autoComplete="email"
                    disabled={isLoading || isGoogleRedirecting}
                  />
                </div>
              </div>

              {/* Password */}
              <div>
                <label htmlFor="login-password" className="block text-slate-700 text-xs font-semibold mb-1.5">
                  Mot de passe
                </label>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setError(null); }}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-slate-50 border border-slate-200 text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600 focus:bg-white transition text-sm"
                    autoComplete="current-password"
                    disabled={isLoading || isGoogleRedirecting}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 transition cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Submit */}
              <button
                type="submit"
                disabled={isLoading || isGoogleRedirecting || !email.trim() || !password}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white font-semibold text-sm shadow-xs disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer mt-2"
              >
                {isLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Vérification...
                  </>
                ) : (
                  <>
                    <LogIn className="w-4 h-4" />
                    Se connecter
                  </>
                )}
              </button>
            </form>
          )}

          {/* Info */}
          <div className="mt-5 pt-4 border-t border-slate-100 space-y-1 text-center">
            <p className="text-slate-500 text-xs leading-relaxed">
              {googleEnabled
                ? 'Authentification liée à votre compte Google professionnel.'
                : 'Mot de passe oublié ? Contactez la Direction Commerciale.'}
            </p>
            <p className="text-slate-400 text-[11px]">
              Accès réservé aux collaborateurs Vilavi.
            </p>
          </div>
        </div>

        <p className="text-center text-slate-400 text-xs mt-5">
          © 2026 Vilavi · Eskiflow
        </p>
      </div>
    </div>
  );
};
