"use client";

import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation, Language } from "@/lib/i18n";

const AI_LABEL: Record<Language, string> = {
  fr: "Assistant IA",
  en: "AI Assistant",
  ha: "Mataimakin IA",
  ar: "المساعد الذكي",
  es: "Asistente IA",
  pt: "Assistente IA",
  de: "KI-Assistent",
  zh: "AI 助手",
};

interface AIAssistantTriggerProps {
  onClick: () => void;
}

export default function AIAssistantTrigger({ onClick }: AIAssistantTriggerProps) {
  const { lang } = useTranslation();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const label = AI_LABEL[lang] || "Assistant IA";
  return createPortal(
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="fixed bottom-[82px] right-3 lg:bottom-6 lg:right-6 z-[9990] flex items-center justify-center gap-2 sm:gap-2.5 w-12 h-12 sm:w-auto sm:h-auto p-0 sm:px-4 sm:py-2.5 bg-[#111522]/95 hover:bg-[#191f30] text-white rounded-full sm:rounded-2xl shadow-xl shadow-[#111522]/40 border border-[#ffdc45]/45 backdrop-blur-sm transition-all duration-200 hover:scale-105 active:scale-95 group cursor-pointer no-print"
      title={label}
    >
      <div className="relative w-8 h-8 rounded-full sm:rounded-xl bg-white p-0.5 flex items-center justify-center shrink-0 overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/logo-amomd-icon.png"
          alt="AMOMD Facture"
          className="w-full h-full object-contain"
        />
        <span className="w-2 h-2 rounded-full bg-[#ffdc45] absolute -top-0.5 -right-0.5 animate-ping" />
        <span className="w-2 h-2 rounded-full bg-[#ffdc45] absolute -top-0.5 -right-0.5" />
      </div>
      <div className="hidden sm:flex flex-col text-left">
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#ffdc45] leading-none flex items-center gap-1">
          <span>{label}</span>
        </span>
        <span className="text-xs font-black tracking-tight text-white leading-tight mt-0.5">
          AMOMD IA
        </span>
      </div>
    </button>,
    document.body
  );
}

