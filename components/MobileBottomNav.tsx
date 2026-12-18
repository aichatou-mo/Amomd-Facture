"use client";

import React from "react";
import {
  IconDashboard,
  IconInvoices,
  IconClients,
  IconSettings,
  IconPlus,
} from "./Icons";
import { useTranslation } from "@/lib/i18n";

interface MobileBottomNavProps {
  currentTab: string;
  onSelectTab: (tab: string) => void;
  onCreateInvoice: () => void;
}

/**
 * Barre de navigation mobile-first (uniquement < lg) calibrée dès 360px.
 * Zones tactiles >= 48px + prise en charge safe-area iOS/Android.
 */
export default function MobileBottomNav({
  currentTab,
  onSelectTab,
  onCreateInvoice,
}: MobileBottomNavProps) {
  const { t } = useTranslation();

  const isInvoicesActive =
    currentTab === "invoices" || currentTab === "invoice-detail";

  return (
    <nav
      aria-label="Navigation principale mobile"
      className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 backdrop-blur-md border-t border-[#e8e7e2] shadow-[0_-6px_24px_-6px_rgba(17,21,34,0.08)] pb-safe no-print"
    >
      <div className="grid grid-cols-5 items-center max-w-lg mx-auto px-1.5 pt-1.5 pb-1">
        {/* 1. Dashboard */}
        <button
          type="button"
          onClick={() => onSelectTab("dashboard")}
          className={`flex flex-col items-center justify-center min-h-[48px] rounded-xl px-1 transition-all active:scale-95 ${
            currentTab === "dashboard"
              ? "text-[#111522] font-extrabold"
              : "text-[#697080] hover:text-[#111522] font-medium"
          }`}
        >
          <span
            className={`p-1.5 rounded-xl transition-colors ${
              currentTab === "dashboard" ? "bg-[#111522] text-[#ffdc45]" : ""
            }`}
          >
            <IconDashboard className="w-4 h-4" />
          </span>
          <span className="text-[10px] leading-tight mt-0.5 truncate max-w-[64px]">
            {t.dashboard || "Accueil"}
          </span>
        </button>

        {/* 2. Factures */}
        <button
          type="button"
          onClick={() => onSelectTab("invoices")}
          className={`flex flex-col items-center justify-center min-h-[48px] rounded-xl px-1 transition-all active:scale-95 ${
            isInvoicesActive
              ? "text-[#111522] font-extrabold"
              : "text-[#697080] hover:text-[#111522] font-medium"
          }`}
        >
          <span
            className={`p-1.5 rounded-xl transition-colors ${
              isInvoicesActive ? "bg-[#111522] text-[#ffdc45]" : ""
            }`}
          >
            <IconInvoices className="w-4 h-4" />
          </span>
          <span className="text-[10px] leading-tight mt-0.5 truncate max-w-[64px]">
            {t.invoices || "Factures"}
          </span>
        </button>

        {/* 3. Action centrale : Créer une facture */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={onCreateInvoice}
            aria-label={t.newInvoice || "Nouvelle facture"}
            className={`w-12 h-12 -mt-4 rounded-2xl flex items-center justify-center shadow-lg transition-all active:scale-90 border-2 border-white ${
              currentTab === "create-invoice"
                ? "bg-[#111522] text-[#ffdc45] shadow-[#111522]/30"
                : "bg-[#ffdc45] text-[#111522] shadow-[#ffdc45]/40"
            }`}
          >
            <IconPlus className="w-5 h-5" />
          </button>
        </div>

        {/* 4. Clients */}
        <button
          type="button"
          onClick={() => onSelectTab("clients")}
          className={`flex flex-col items-center justify-center min-h-[48px] rounded-xl px-1 transition-all active:scale-95 ${
            currentTab === "clients"
              ? "text-[#111522] font-extrabold"
              : "text-[#697080] hover:text-[#111522] font-medium"
          }`}
        >
          <span
            className={`p-1.5 rounded-xl transition-colors ${
              currentTab === "clients" ? "bg-[#111522] text-[#ffdc45]" : ""
            }`}
          >
            <IconClients className="w-4 h-4" />
          </span>
          <span className="text-[10px] leading-tight mt-0.5 truncate max-w-[64px]">
            {t.clients || "Clients"}
          </span>
        </button>

        {/* 5. Paramètres */}
        <button
          type="button"
          onClick={() => onSelectTab("settings")}
          className={`flex flex-col items-center justify-center min-h-[48px] rounded-xl px-1 transition-all active:scale-95 ${
            currentTab === "settings"
              ? "text-[#111522] font-extrabold"
              : "text-[#697080] hover:text-[#111522] font-medium"
          }`}
        >
          <span
            className={`p-1.5 rounded-xl transition-colors ${
              currentTab === "settings" ? "bg-[#111522] text-[#ffdc45]" : ""
            }`}
          >
            <IconSettings className="w-4 h-4" />
          </span>
          <span className="text-[10px] leading-tight mt-0.5 truncate max-w-[64px]">
            {t.settings || "Réglages"}
          </span>
        </button>
      </div>
    </nav>
  );
}
