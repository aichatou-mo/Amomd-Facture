"use client";

import React, { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabase";
import GlobeLanguageSelector from "./GlobeLanguageSelector";

interface AuthPageProps {
  onAuthenticated?: (user?: User) => void;
  initialMode?: "login" | "signup";
  onBack?: () => void;
}

export default function AuthPage({
  onAuthenticated,
  initialMode = "login",
  onBack,
}: AuthPageProps) {
  const [mode, setMode] = useState<"login" | "signup" | "forgot">(initialMode);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const [fullName, setFullName] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // Afficher un message propre si retour depuis un lien email expiré
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("auth_error") === "invalid_link") {
      setErrorMsg(
        "Le lien de vérification ou de réinitialisation est invalide ou a expiré. Demandez un nouveau lien."
      );
      params.delete("auth_error");
      const cleanQuery = params.toString();
      const nextUrl = `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ""}`;
      window.history.replaceState(null, "", nextUrl);
    }
  }, []);

  const translateAuthError = (raw?: string): string => {
    const lower = (raw || "").toLowerCase();
    if (lower.includes("invalid login credentials") || lower.includes("invalid credentials")) {
      return "Email ou mot de passe incorrect. Vérifiez vos identifiants ou créez un compte.";
    }
    if (lower.includes("email not confirmed")) {
      return "Votre adresse email n'est pas encore confirmée. Cliquez sur le lien reçu par email.";
    }
    if (lower.includes("password should be at least") || lower.includes("weak_password")) {
      return "Le mot de passe doit contenir au moins 8 caractères.";
    }
    if (lower.includes("already registered") || lower.includes("already exists")) {
      return "Un compte existe déjà avec cet email. Essayez de vous connecter ou réinitialisez votre mot de passe.";
    }
    if (lower.includes("rate limit") || lower.includes("too many requests")) {
      return "Trop de tentatives en peu de temps. Veuillez patienter quelques minutes avant de réessayer.";
    }
    if (
      lower.includes("load failed") ||
      lower.includes("failed to fetch") ||
      lower.includes("network") ||
      lower.includes("timeout")
    ) {
      return "Connexion au serveur impossible pour le moment. Vérifiez votre connexion Internet et réessayez.";
    }
    if (
      lower.includes("error sending confirmation") ||
      lower.includes("sending email") ||
      lower.includes("smtp")
    ) {
      return "Le serveur d'envoi d'emails (SMTP) a refusé l'envoi de l'email de confirmation. Vérifiez vos paramètres SMTP dans Supabase.";
    }
    // Ne jamais renvoyer d'erreur interne brute au client
    return "Impossible de finaliser l'authentification. Veuillez vérifier vos informations et réessayer.";
  };

  const handleResendConfirmation = async () => {
    const targetEmail = (pendingVerificationEmail || email).trim().toLowerCase();
    if (!targetEmail) return;
    setResendingEmail(true);
    setErrorMsg(null);
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: targetEmail,
        options: {
          emailRedirectTo:
            typeof window !== "undefined"
              ? `${window.location.origin}/auth/callback`
              : undefined,
        },
      });
      if (error) {
        setErrorMsg(translateAuthError(error.message));
      } else {
        setInfoMsg(
          `Un nouvel email de vérification vient d'être envoyé à ${targetEmail}. Pensez à vérifier vos spams.`
        );
      }
    } catch {
      setErrorMsg("Impossible de renvoyer l'email pour le moment. Réessayez dans un instant.");
    } finally {
      setResendingEmail(false);
    }
  };

  const handleSuccessfulAuth = (user: User, explicitName?: string) => {
    try {
      if (typeof window !== "undefined") {
        const em = (user.email || "").trim().toLowerCase();
        const chosenName =
          explicitName?.trim() ||
          (typeof user.user_metadata?.full_name === "string"
            ? user.user_metadata.full_name.trim()
            : "");
        if (em && chosenName && chosenName.toLowerCase() !== em.split("@")[0]) {
          window.localStorage.setItem(`izifacture_user_fullname_${em}`, chosenName);
        }
      }
    } catch {}
    onAuthenticated?.(user);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setPendingVerificationEmail(null);
    setLoading(true);

    const cleanEmail = email.trim().toLowerCase();

    try {
      if (mode === "forgot") {
        const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
          redirectTo:
            typeof window !== "undefined"
              ? `${window.location.origin}/auth/callback?next=/reset-password&type=recovery`
              : undefined,
        });
        if (error && error.message?.toLowerCase().includes("rate limit")) {
          setErrorMsg(translateAuthError(error.message));
          return;
        }
        // Message neutre pour éviter l'énumération d'emails
        setInfoMsg(
          `Si un compte correspond à ${cleanEmail}, un lien de réinitialisation vient d'être envoyé par email.`
        );
        return;
      }

      if (mode === "signup") {
        if (password.length < 8) {
          setErrorMsg("Le mot de passe doit contenir au moins 8 caractères.");
          return;
        }

        if (password !== confirmPassword) {
          setErrorMsg(
            "Les mots de passe ne correspondent pas. Veuillez confirmer à l'identique."
          );
          return;
        }

        const { data: signupData, error: signupError } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo:
              typeof window !== "undefined"
                ? `${window.location.origin}/auth/callback`
                : undefined,
            data: {
              full_name: fullName.trim() || cleanEmail.split("@")[0],
              company_name: companyName.trim() || "Mon Entreprise",
            },
          },
        });

        if (signupError) {
          setErrorMsg(translateAuthError(signupError.message));
          return;
        }

        // Si la vérification email est activée (recommandé), Supabase renvoie user sans session :
        // NE JAMAIS connecter sans validation email !
        if (signupData?.user && !signupData?.session) {
          setPendingVerificationEmail(cleanEmail);
          setInfoMsg(
            `Compte créé ! Un email de vérification a été envoyé à ${cleanEmail}. Cliquez sur le lien reçu pour activer votre compte puis connectez-vous.`
          );
          setMode("login");
          setPassword("");
          setConfirmPassword("");
          return;
        }

        // Si une session valide est retournée et l'email est déjà vérifié
        if (signupData?.session?.user) {
          handleSuccessfulAuth(signupData.session.user, fullName);
          return;
        }

        setErrorMsg("Impossible de finaliser l'inscription. Veuillez réessayer.");
        return;
      }

      // Mode Connexion (login) — authentification stricte Supabase sans aucun contournement local
      const { data: loginData, error: loginError } = await Promise.race([
        supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("network timeout")), 15000)
        ),
      ]);

      if (loginError) {
        if (loginError.message?.toLowerCase().includes("email not confirmed")) {
          setPendingVerificationEmail(cleanEmail);
        }
        setErrorMsg(translateAuthError(loginError.message));
        return;
      }

      if (loginData?.session?.user) {
        handleSuccessfulAuth(loginData.session.user);
        return;
      }

      setErrorMsg("Impossible de vérifier vos identifiants. Veuillez réessayer.");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "";
      setErrorMsg(translateAuthError(msg));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-between overflow-x-hidden font-sans bg-[#F4F7FB] text-slate-900">
      {/* Barre supérieure minimaliste : bouton retour + sélecteur de langue */}
      <header className="w-full max-w-md mx-auto px-4 pt-4 pb-1 flex items-center justify-between gap-2">
        {onBack ? (
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl bg-white hover:bg-slate-900 text-slate-700 hover:text-white border border-slate-200/80 text-xs sm:text-sm font-semibold shadow-sm transition-all duration-150 active:scale-95 cursor-pointer"
            aria-label="Retourner à la page d'accueil"
          >
            <svg
              className="w-4 h-4 shrink-0"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2.2}
              stroke="currentColor"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M15.75 19.5L8.25 12l7.5-7.5"
              />
            </svg>
            <span>Retour</span>
          </button>
        ) : (
          <div />
        )}
        <GlobeLanguageSelector />
      </header>

      {/* Zone centrale simple et mobile-first */}
      <main className="flex-1 flex items-center justify-center px-4 py-4 sm:py-8">
        <div className="w-full max-w-[380px] bg-white rounded-2xl border border-slate-200/80 shadow-[0_4px_24px_-4px_rgba(15,23,42,0.06)] p-6 sm:p-8 space-y-5">
          {/* Logo compact & Titre simple */}
          <div className="flex flex-col items-center text-center space-y-2">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center justify-center transition-transform active:scale-95 cursor-pointer focus:outline-none"
              title="Retourner à la page d'accueil"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/logo-amomd.png"
                alt="AMOMD Facture"
                className="h-12 sm:h-14 w-auto object-contain"
              />
            </button>
            <div className="pt-1">
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                {mode === "login"
                  ? "Se connecter"
                  : mode === "signup"
                  ? "Créer un compte"
                  : "Mot de passe oublié"}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 mt-1">
                {mode === "login"
                  ? "Accédez à votre espace de facturation."
                  : mode === "signup"
                  ? "Démarrez gratuitement en quelques secondes."
                  : "Recevez un lien pour réinitialiser votre mot de passe."}
              </p>
            </div>
          </div>

          {/* Message d'erreur */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-medium text-rose-700 leading-relaxed space-y-2">
              <p>{errorMsg}</p>
              {pendingVerificationEmail && (
                <button
                  type="button"
                  disabled={resendingEmail}
                  onClick={handleResendConfirmation}
                  className="inline-flex items-center text-xs font-semibold text-rose-800 underline underline-offset-2 hover:text-rose-950 disabled:opacity-50"
                >
                  {resendingEmail
                    ? "Envoi en cours..."
                    : "Renvoyer l'email de confirmation"}
                </button>
              )}
            </div>
          )}

          {/* Message d'information */}
          {infoMsg && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-medium text-emerald-800 leading-relaxed space-y-2">
              <p>{infoMsg}</p>
              {pendingVerificationEmail && (
                <button
                  type="button"
                  disabled={resendingEmail}
                  onClick={handleResendConfirmation}
                  className="inline-flex items-center text-xs font-semibold text-emerald-900 underline underline-offset-2 hover:text-emerald-950 disabled:opacity-50"
                >
                  {resendingEmail
                    ? "Envoi en cours..."
                    : "Vous n'avez rien reçu ? Renvoyer le lien"}
                </button>
              )}
            </div>
          )}

          {/* Formulaire épuré */}
          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nom complet
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ex : Aichatou Moussa"
                    className="w-full px-3.5 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nom de votre entreprise
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={150}
                    autoComplete="organization"
                    value={companyName}
                    onChange={(e) => setCompanyName(e.target.value)}
                    placeholder="Ex : Sahel Tech SARL"
                    className="w-full px-3.5 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Email
              </label>
              <input
                type="email"
                required
                maxLength={200}
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="vous@entreprise.com"
                className="w-full px-3.5 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition"
              />
            </div>

            {mode !== "forgot" && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    Mot de passe
                  </label>
                  {mode === "login" && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode("forgot");
                        setErrorMsg(null);
                        setInfoMsg(null);
                        setPendingVerificationEmail(null);
                      }}
                      className="text-xs font-medium text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                    >
                      Mot de passe oublié ?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    minLength={mode === "signup" ? 8 : 6}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-3.5 pr-16 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-xs font-medium text-slate-500 hover:text-slate-800 px-1 py-1 cursor-pointer"
                  >
                    {showPassword ? "Masquer" : "Afficher"}
                  </button>
                </div>
                {mode === "signup" && (
                  <p className="text-[11px] text-slate-400 mt-1">
                    Minimum 8 caractères.
                  </p>
                )}
              </div>
            )}

            {mode === "signup" && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Confirmer le mot de passe
                </label>
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-3.5 py-2.5 min-h-[44px] bg-white border border-slate-300 rounded-xl text-base sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10 transition"
                />
              </div>
            )}

            {/* Bouton principal */}
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 min-h-[46px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold shadow-sm transition-all duration-150 active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <span>Vérification en cours...</span>
              ) : mode === "login" ? (
                <span>Se connecter</span>
              ) : mode === "signup" ? (
                <span>Créer mon compte</span>
              ) : (
                <span>Envoyer le lien</span>
              )}
            </button>
          </form>

          {/* Lien simple de bascule Connexion / Inscription */}
          <div className="pt-4 border-t border-slate-100 text-center text-xs sm:text-sm text-slate-600">
            {mode === "login" ? (
              <p>
                Pas encore de compte ?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("signup");
                    setErrorMsg(null);
                    setInfoMsg(null);
                    setPendingVerificationEmail(null);
                  }}
                  className="font-semibold text-slate-900 hover:text-emerald-700 underline underline-offset-2 cursor-pointer"
                >
                  S&apos;inscrire
                </button>
              </p>
            ) : (
              <p>
                Déjà un compte ?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setMode("login");
                    setErrorMsg(null);
                    setInfoMsg(null);
                    setPendingVerificationEmail(null);
                  }}
                  className="font-semibold text-slate-900 hover:text-emerald-700 underline underline-offset-2 cursor-pointer"
                >
                  Se connecter
                </button>
              </p>
            )}
          </div>
        </div>
      </main>

      {/* Footer minimal */}
      <footer className="py-4 px-4 text-center text-[11px] text-slate-400">
        AMOMD Facture · Facturation professionnelle
      </footer>
    </div>
  );
}
