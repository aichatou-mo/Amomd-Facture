"use client";

import React, { useState } from "react";
import { useTranslation } from "@/lib/i18n";
import { getCreateInvoiceLabels } from "@/lib/invoice-i18n";

/**
 * Bandeau discret affiché UNIQUEMENT lorsque NEXT_PUBLIC_APP_ENV === "staging".
 * Permet aux testeurs mobiles de distinguer immédiatement l'environnement de test de la production.
 */
export default function StagingBanner() {
  const { lang } = useTranslation();
  const UI = getCreateInvoiceLabels(lang);
  const [dismissed, setDismissed] = useState(false);

  if (process.env.NEXT_PUBLIC_APP_ENV !== "staging" || dismissed) {
    return null;
  }

  return (
    <div
      role="status"
      className="no-print w-full bg-[#111522] text-white border-b border-[#ffdc45]/30 px-3 py-1.5 text-[11px] sm:text-xs flex items-center justify-between gap-2 z-50 relative"
    >
      <div className="flex items-center gap-2 min-w-0">
        <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-[#ffdc45] text-[#111522] font-extrabold text-[10px] uppercase tracking-wider shrink-0">
          STAGING
        </span>
        <span className="text-[#d6d9e2] font-medium truncate">
          {UI.stagingBannerText}
        </span>
      </div>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label={UI.hideStagingBanner}
        className="shrink-0 w-6 h-6 rounded-full bg-white/10 hover:bg-white/20 text-white/80 hover:text-white flex items-center justify-center text-[11px] font-bold transition active:scale-90"
      >
        ✕
      </button>
    </div>
  );
}
