"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@/lib/i18n";

export interface SuccessDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  badgeText?: string;
  icon?: "check" | "download" | "print" | "status";
  confirmLabel?: string;
  secondaryLabel?: string;
  onSecondary?: () => void;
  tertiaryLabel?: string;
  onTertiary?: () => void;
  onClose: () => void;
}

export default function SuccessDialog({
  isOpen,
  title,
  message,
  badgeText,
  icon = "check",
  confirmLabel,
  secondaryLabel,
  onSecondary,
  tertiaryLabel,
  onTertiary,
  onClose,
}: SuccessDialogProps) {
  const { t, isRTL } = useTranslation();
  const resolvedConfirmLabel = confirmLabel || t.closeBtn || "Fermer";
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  if (!mounted || !isOpen) return null;

  return createPortal(
    <div
      dir={isRTL ? "rtl" : "ltr"}
      role="dialog"
      aria-modal="true"
      aria-labelledby="success-dialog-title"
      className="fixed inset-0 z-[100000] flex items-center justify-center p-4 no-print print:hidden"
    >
      {/* Voile léger et épuré */}
      <div
        className="fixed inset-0 bg-slate-950/35 backdrop-blur-[2px] animate-dialog-backdrop"
        onClick={onClose}
      />

      {/* Carte blanche minimaliste haute précision */}
      <div className="relative z-10 w-full max-w-[388px] bg-white rounded-2xl border border-slate-200/80 shadow-[0_24px_60px_rgba(15,23,42,0.18)] px-6 pt-7 pb-6 text-center animate-dialog-card">
        {/* Bouton fermer discret en haut à droite */}
        <button
          type="button"
          onClick={onClose}
          aria-label={t.closeBtn || "Fermer"}
          className="absolute top-3.5 right-3.5 w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <svg
            className="w-4 h-4"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <path d="M18 6L6 18M6 6l12 12" />
          </svg>
        </button>

        {/* Icône circulaire émeraude douce */}
        <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto mb-4">
          {icon === "download" ? (
            <svg
              className="w-6 h-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.85}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          ) : icon === "print" ? (
            <svg
              className="w-6 h-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.85}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <polyline points="6 9 6 2 18 2 18 9" />
              <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
              <rect x="6" y="14" width="12" height="8" />
            </svg>
          ) : (
            <svg
              className="w-6 h-6"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.85}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="9.5" />
              <path d="M8.5 12.2l2.3 2.3 4.8-5" />
            </svg>
          )}
        </div>

        {/* Titre et message */}
        <div className="space-y-2 mb-6">
          <h3
            id="success-dialog-title"
            className="text-[18px] font-bold text-[#181B2C] tracking-[-0.015em] leading-snug"
          >
            {title}
          </h3>
          <p className="text-[13.5px] text-slate-500 leading-relaxed max-w-[310px] mx-auto">
            {message}
          </p>
          {badgeText && (
            <div className="pt-1">
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-100 text-[11px] font-mono font-semibold text-slate-700">
                {badgeText}
              </span>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="space-y-2">
          {(secondaryLabel && onSecondary) || (tertiaryLabel && onTertiary) ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {secondaryLabel && onSecondary && (
                <button
                  type="button"
                  onClick={onSecondary}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-white hover:bg-slate-50 text-[#181B2C] border border-slate-200 text-[13px] font-semibold transition-all duration-150 active:scale-[0.98] cursor-pointer"
                >
                  {secondaryLabel}
                </button>
              )}
              {tertiaryLabel && onTertiary && (
                <button
                  type="button"
                  onClick={onTertiary}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-white hover:bg-slate-50 text-[#181B2C] border border-slate-200 text-[13px] font-semibold transition-all duration-150 active:scale-[0.98] cursor-pointer"
                >
                  {tertiaryLabel}
                </button>
              )}
            </div>
          ) : null}

          <button
            type="button"
            onClick={onClose}
            className="w-full py-3 px-4 rounded-xl bg-[#181B2C] hover:bg-[#0F1220] text-white text-[14px] font-semibold tracking-[-0.01em] transition-all duration-150 active:scale-[0.98] cursor-pointer shadow-sm"
          >
            {resolvedConfirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
