"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { InvoiceStatus, InvoiceType } from "@/lib/mock-data";
import { useTranslation } from "@/lib/i18n";

interface StatusSelectorProps {
  currentStatus: InvoiceStatus;
  onUpdateStatus: (newStatus: InvoiceStatus) => void;
  variant?: "button" | "compact" | "badge";
  className?: string;
  invoiceType?: InvoiceType;
}

export default function StatusSelector({
  currentStatus,
  onUpdateStatus,
  variant = "button",
  className = "",
  invoiceType,
}: StatusSelectorProps) {
  const { t } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  const allStatuses: Array<{
    id: InvoiceStatus;
    label: string;
    icon: string;
    colorBg: string;
    colorText: string;
    dotColor: string;
  }> = [
      {
        id: "payee",
        label: t.statusPaid || "Payée",
        icon: "✅",
        colorBg: "bg-[#d9f0df] hover:bg-[#c5e4cb]",
        colorText: "text-[#285b35]",
        dotColor: "bg-[#285b35]",
      },
      {
        id: "envoyee",
        label: t.statusSent || "Envoyée",
        icon: "📬",
        colorBg: "bg-[#fff0a6] hover:bg-[#ffe36a]",
        colorText: "text-[#453700]",
        dotColor: "bg-[#a18400]",
      },
      {
        id: "en_retard",
        label: t.statusOverdue || "En retard",
        icon: "⚠️",
        colorBg: "bg-rose-50 hover:bg-rose-100",
        colorText: "text-rose-800",
        dotColor: "bg-rose-500",
      },
      {
        id: "brouillon",
        label: t.statusDraft || "Brouillon",
        icon: "📝",
        colorBg: "bg-[#edece6] hover:bg-[#e4e2d9]",
        colorText: "text-[#5f6571]",
        dotColor: "bg-[#697080]",
      },
    ];

  // Une Proforma est un devis (hors financier) : seuls Envoyée et Brouillon s'appliquent tant qu'elle n'est pas convertie
  const statuses =
    invoiceType === "proforma"
      ? allStatuses.filter((s) => s.id === "envoyee" || s.id === "brouillon")
      : allStatuses;

  const currentInfo = allStatuses.find((s) => s.id === currentStatus) || allStatuses[0];

  const updatePosition = useCallback(() => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();

    // Si le bouton n'est plus visible dans la fenêtre (défilement complet), fermer
    if (rect.bottom < 0 || rect.top > window.innerHeight) {
      setIsOpen(false);
      return;
    }

    const popoverEl = popoverRef.current;
    const popoverHeight = popoverEl ? popoverEl.offsetHeight : 210;
    const popoverWidth = popoverEl ? popoverEl.offsetWidth : 210;

    const spaceBelow = window.innerHeight - rect.bottom;
    const spaceAbove = rect.top;

    // Logique d'inversion : si pas assez de place en bas (< 220px) et plus d'espace au-dessus, ouvrir vers le haut
    let top = 0;
    if (spaceBelow < popoverHeight + 12 && spaceAbove > popoverHeight) {
      top = rect.top - popoverHeight - 6;
    } else {
      top = rect.bottom + 6;
    }

    // Sécurité : s'assurer que le popover reste toujours visible dans la hauteur du viewport
    top = Math.max(8, Math.min(top, window.innerHeight - popoverHeight - 8));

    // Alignement horizontal : caler par défaut avec la gauche du bouton ou centrer, tout en empêchant tout débordement d'écran
    let left = rect.left;
    if (left + popoverWidth > window.innerWidth - 10) {
      left = rect.right - popoverWidth;
    }
    // Garantie de ne jamais dépasser l'écran sur mobile (360px) ni sur grand écran
    left = Math.max(10, Math.min(left, window.innerWidth - popoverWidth - 10));

    setCoords({ top, left });
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    updatePosition();
    const raf = requestAnimationFrame(() => {
      updatePosition();
    });

    function handleScrollOrResize() {
      updatePosition();
    }

    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        triggerRef.current &&
        !triggerRef.current.contains(target) &&
        popoverRef.current &&
        !popoverRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    window.addEventListener("scroll", handleScrollOrResize, true);
    window.addEventListener("resize", handleScrollOrResize);
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", handleScrollOrResize, true);
      window.removeEventListener("resize", handleScrollOrResize);
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, updatePosition]);

  return (
    <div className={`relative inline-block text-left ${className}`}>
      {variant === "button" ? (
        <button
          ref={triggerRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(!isOpen);
          }}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-[#111522] hover:bg-[#191f30] text-white text-xs font-bold shadow-sm transition-all duration-150 active:scale-95 border border-white/15 cursor-pointer"
          title={t.changeStatusAction || "Changer de statut"}
        >
          <span className={`w-2 h-2 rounded-full ${currentInfo.dotColor} shadow-sm animate-pulse`} />
          <span className="truncate">{t.changeStatusAction || "Changer de statut"}</span>
          <svg
            className={`w-3.5 h-3.5 transition-transform duration-200 text-[#ffdc45] ${isOpen ? "rotate-180" : ""}`}
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      ) : variant === "compact" ? (
        <button
          ref={triggerRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(!isOpen);
          }}
          className="p-1.5 rounded-lg text-[#5f6571] hover:text-[#111522] hover:bg-[#f2f0e8] border border-[#e4e2d9] transition active:scale-95 flex items-center gap-1 text-[11px] font-bold cursor-pointer"
          title="Changer statut"
        >
          <span className={`w-2 h-2 rounded-full ${currentInfo.dotColor}`} />
          <span className="hidden sm:inline">Statut</span>
          <svg className={`w-3 h-3 text-[#697080] transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      ) : (
        /* Badge interactif qui s'ouvre au clic */
        <button
          ref={triggerRef}
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(!isOpen);
          }}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold transition-all duration-150 active:scale-95 border cursor-pointer select-none ${currentStatus === "payee"
            ? "bg-[#d9f0df] text-[#285b35] border-[#c5e4cb] hover:bg-[#c5e4cb]"
            : currentStatus === "envoyee"
              ? "bg-[#fff0a6] text-[#453700] border-[#ffe36a] hover:bg-[#ffe36a]"
              : currentStatus === "en_retard"
                ? "bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100/80"
                : "bg-[#edece6] text-[#5f6571] border-[#e4e2d9] hover:bg-[#e4e2d9]"
            }`}
          title="Cliquer pour changer de statut"
        >
          <span className={`w-1.5 h-1.5 rounded-full ${currentInfo.dotColor}`} />
          <span>{currentInfo.label}</span>
          <svg className={`w-2.5 h-2.5 opacity-60 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>
      )}

      {/* Menu déroulant Portal : flotte au-dessus de TOUT le document, ne peut JAMAIS être tronqué */}
      {mounted && isOpen && coords && createPortal(
        <div
          ref={popoverRef}
          style={{
            position: "fixed",
            top: `${coords.top}px`,
            left: `${coords.left}px`,
            zIndex: 99999,
          }}
          className="w-52 rounded-2xl bg-white shadow-[0_12px_40px_-4px_rgba(17,21,34,0.28)] border border-[#e8e7e2] py-1.5 focus:outline-none animate-scale-up"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="px-3.5 py-1.5 border-b border-[#edece6] flex items-center justify-between text-[10px] font-bold uppercase tracking-wider text-[#697080]">
            <span>{t.changeStatusAction || "Changer le statut"}</span>
            <span className="text-[10px] lowercase font-semibold text-[#697080]">4 statuts</span>
          </div>
          <div className="p-1.5 space-y-1">
            {statuses.map((item) => {
              const isSelected = item.id === currentStatus;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdateStatus(item.id);
                    setIsOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-bold transition-all duration-150 active:scale-95 cursor-pointer ${isSelected
                    ? "bg-[#111522] text-white shadow-sm ring-1 ring-[#ffdc45]/40"
                    : `${item.colorBg} ${item.colorText}`
                    }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm">{item.icon}</span>
                    <span>{item.label}</span>
                  </div>
                  {isSelected ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[#ffdc45]">
                      <span>✓</span>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#ffdc45]" />
                    </span>
                  ) : (
                    <span className={`w-2 h-2 rounded-full ${item.dotColor} opacity-70`} />
                  )}
                </button>
              );
            })}
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
