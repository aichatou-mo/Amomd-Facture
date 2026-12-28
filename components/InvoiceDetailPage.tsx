"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Invoice, InvoiceStatus, CompanyProfile } from "@/lib/mock-data";
import { formatFCFA } from "@/lib/money";
import {
  IconTrash,
  IconChevronLeft,
  IconChevronRight,
  IconWhatsApp,
  IconDownload,
} from "./Icons";
import InvoiceLivePreview from "./InvoiceLivePreview";
import ConfirmDialog from "./ConfirmDialog";
import ShareInvoiceModal from "./ShareInvoiceModal";
import SuccessDialog from "./SuccessDialog";
import { downloadInvoicePdf } from "@/lib/invoice-pdf";
import { useTranslation, localizeDigits } from "@/lib/i18n";
import { getCreateInvoiceLabels } from "@/lib/invoice-i18n";

interface InvoiceDetailPageProps {
  invoice: Invoice;
  allInvoices: Invoice[];
  activeCompany?: CompanyProfile;
  onSelectInvoice: (inv: Invoice) => void;
  onBack: () => void;
  onEdit: (invoice: Invoice) => void;
  onDelete: (id: string) => void;
  onUpdateStatus: (id: string, newStatus: InvoiceStatus) => void;
  onConvertToInvoice?: (invoice: Invoice) => void;
}

const STATUS_OPTIONS: Array<{
  value: InvoiceStatus;
  label: string;
  badgeClass: string;
  dotClass: string;
}> = [
    {
      value: "payee",
      label: "Payée",
      badgeClass: "bg-[#d9f0df] text-[#285b35] border-[#b9dfc8]",
      dotClass: "bg-[#337749]",
    },
    {
      value: "envoyee",
      label: "Envoyée",
      badgeClass: "bg-[#fff0a6] text-[#453700] border-[#ffe36a]",
      dotClass: "bg-[#a18400]",
    },
    {
      value: "en_retard",
      label: "En retard",
      badgeClass: "bg-rose-50 text-rose-800 border-rose-200/80",
      dotClass: "bg-rose-500",
    },
    {
      value: "brouillon",
      label: "Brouillon",
      badgeClass: "bg-[#edece6] text-[#5f6571] border-[#e4e2d9]",
      dotClass: "bg-[#808392]",
    },
  ];

export default function InvoiceDetailPage({
  invoice,
  allInvoices,
  activeCompany,
  onSelectInvoice,
  onBack,
  onEdit,
  onDelete,
  onUpdateStatus,
  onConvertToInvoice,
}: InvoiceDetailPageProps) {
  const { t, lang } = useTranslation();
  const UI = getCreateInvoiceLabels(lang);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [downloadSuccessToast, setDownloadSuccessToast] = useState<string | null>(null);
  const [actionDialog, setActionDialog] = useState<{
    icon: "download" | "print" | "check";
    title: string;
    message: string;
    badge?: string;
  } | null>(null);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isStatusSubmenuOpen, setIsStatusSubmenuOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<{ top: number; right: number } | null>(null);
  const [mounted, setMounted] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Fermer le menu lors d'un clic extérieur, du défilement ou d'un redimensionnement
  useEffect(() => {
    if (!isMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (
        menuRef.current &&
        !menuRef.current.contains(e.target as Node) &&
        buttonRef.current &&
        !buttonRef.current.contains(e.target as Node)
      ) {
        setIsMenuOpen(false);
        setIsStatusSubmenuOpen(false);
      }
    };
    const handleClose = () => {
      setIsMenuOpen(false);
      setIsStatusSubmenuOpen(false);
    };

    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("scroll", handleClose, true);
    window.addEventListener("resize", handleClose);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("scroll", handleClose, true);
      window.removeEventListener("resize", handleClose);
    };
  }, [isMenuOpen]);

  const handleToggleMenu = () => {
    if (isMenuOpen) {
      setIsMenuOpen(false);
      setIsStatusSubmenuOpen(false);
      return;
    }
    if (buttonRef.current) {
      const rect = buttonRef.current.getBoundingClientRect();
      const top = rect.bottom + 8;
      const right = Math.max(12, window.innerWidth - rect.right);
      setMenuAnchor({ top, right });
      setIsStatusSubmenuOpen(false);
      setIsMenuOpen(true);
    }
  };

  const getStatusLabel = (st: InvoiceStatus): string => {
    if (st === "payee") return t.statusPaid || "Payée";
    if (st === "envoyee") return t.statusSent || "Envoyée";
    if (st === "en_retard") return t.statusOverdue || "En retard";
    return t.statusDraft || "Brouillon";
  };

  const currentStatusConfig =
    STATUS_OPTIONS.find((s) => s.value === invoice.status) || STATUS_OPTIONS[1];

  const currentIndex = allInvoices.findIndex((inv) => inv.id === invoice.id);
  const prevInvoice = currentIndex > 0 ? allInvoices[currentIndex - 1] : null;
  const nextInvoice =
    currentIndex < allInvoices.length - 1 ? allInvoices[currentIndex + 1] : null;

  return (
    <div className="space-y-3 sm:space-y-4 animate-fade-in pb-12">
      {/* Top Navigation & Action Header (Ultra-compact & responsive) */}
      <div className="bg-white px-3 sm:px-4 py-2 sm:py-2.5 rounded-2xl border border-[#e8e7e2] shadow-[0_6px_24px_-6px_rgba(17,21,34,0.06)] flex items-center justify-between gap-2.5 no-print">
        {/* Left: Bouton retour & Identifiant facture */}
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            onClick={onBack}
            className="w-9 h-9 rounded-xl bg-[#f2f0e8] hover:bg-[#111522] hover:text-[#ffdc45] text-[#111522] flex items-center justify-center transition-all duration-150 active:scale-95 border border-[#e4e2d9] shrink-0 font-bold"
            title={t.backToListTitle || "Retour à la liste des factures"}
            aria-label={t.backToListTitle || "Retour"}
          >
            ←
          </button>
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <h1 className="text-sm sm:text-lg font-black font-mono text-[#111522] tracking-tight truncate">
              {localizeDigits(invoice.number, lang)}
            </h1>
            {invoice.invoiceType === "avoir" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-[#fff0a6] text-[#453700] border border-[#ffe36a] shrink-0">
                {t.creditNoteBadge || "Avoir"}
              </span>
            )}
            {invoice.invoiceType === "proforma" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold bg-[#dce6ff] text-[#111522] border border-[#c6d1ff] shrink-0">
                {t.proformaBadge || "Proforma"}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] sm:text-xs font-bold border ${currentStatusConfig.badgeClass} shrink-0`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${currentStatusConfig.dotClass}`} />
              {getStatusLabel(currentStatusConfig.value)}
            </span>
          </div>
        </div>

        {/* Right: Boutons d'action (Télécharger PDF direct + Menu 3 points) */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={async () => {
              const resolvedCompany = activeCompany || invoice.company;
              const resolvedTpl =
                invoice.templateId || resolvedCompany?.invoiceTemplateId || "tpl-1";
              await downloadInvoicePdf(
                { ...invoice, templateId: resolvedTpl },
                resolvedCompany ? { ...resolvedCompany, invoiceTemplateId: resolvedTpl } : undefined
              );
              setActionDialog({
                icon: "download",
                title: t.dialogPdfDownloadedTitle || "Facture téléchargée",
                badge: localizeDigits(invoice.number, lang),
                message: `${t.dialogPdfDownloadedDesc || "Votre facture PDF a été générée et téléchargée."} (${localizeDigits(invoice.number, lang)})`,
              });
            }}
            className="h-9 sm:h-10 px-3.5 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] active:scale-95 text-[#111522] text-xs font-bold flex items-center gap-2 shadow-sm transition-all duration-150 cursor-pointer"
            title={t.downloadPDF || "Télécharger PDF"}
          >
            <IconDownload className="w-4 h-4 text-[#111522]" />
            <span className="hidden sm:inline">{t.downloadPDF || "Télécharger PDF"}</span>
          </button>

          <button
            ref={buttonRef}
            type="button"
            onClick={handleToggleMenu}
            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center border transition-all duration-150 active:scale-95 cursor-pointer shadow-sm ${isMenuOpen
              ? "bg-[#111522] text-white border-[#111522] ring-2 ring-[#ffdc45]/40"
              : "bg-white text-[#111522] border-[#e4e2d9] hover:bg-[#f8f7f3] hover:border-[#d6d3c9]"
              }`}
            aria-label={UI.actionsMenuAria}
            title={UI.actionsMenuAria}
          >
            {/* 3 points tactiles */}
            <span className="flex items-center gap-1">
              <span className={`w-1.5 h-1.5 rounded-full transition-colors ${isMenuOpen ? "bg-[#ffdc45]" : "bg-[#111522]"}`} />
              <span className={`w-1.5 h-1.5 rounded-full transition-colors ${isMenuOpen ? "bg-[#ffdc45]" : "bg-[#111522]"}`} />
              <span className={`w-1.5 h-1.5 rounded-full transition-colors ${isMenuOpen ? "bg-[#ffdc45]" : "bg-[#111522]"}`} />
            </span>
          </button>
        </div>
      </div>

      {/* Alerte / Toast de téléchargement ou d'enregistrement réussi */}
      {downloadSuccessToast && (
        <div className="bg-[#111522] text-white px-4 py-3 rounded-2xl text-xs font-bold flex items-center justify-between border border-[#ffdc45]/40 shadow-lg animate-fade-in no-print">
          <div className="flex items-center gap-2.5">
            <span className="w-2 h-2 rounded-full bg-[#ffdc45] animate-ping" />
            <span>{downloadSuccessToast}</span>
          </div>
          <button
            type="button"
            onClick={() => setDownloadSuccessToast(null)}
            className="text-[#ffdc45] hover:text-white font-black text-sm px-2 py-0.5 rounded cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Popover du Menu 3 points (créé dans le body pour éviter tout rognage) */}
      {mounted && isMenuOpen && menuAnchor && createPortal(
        <div
          ref={menuRef}
          style={{
            position: "fixed",
            top: `${menuAnchor.top}px`,
            right: `${menuAnchor.right}px`,
            zIndex: 99999,
            maxWidth: "calc(100vw - 24px)",
            width: "310px",
          }}
          className="bg-white rounded-2xl border border-[#e8e7e2] shadow-2xl overflow-hidden animate-scale-up text-[#111522]"
        >
          {/* En-tête menu */}
          <div className="px-3.5 py-2.5 bg-[#111522] text-white border-b border-white/10 flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#b9bdc9]">
              {t.invoiceActionsTitle || "Actions sur la facture"}
            </span>
            <span className="text-[11px] font-mono font-bold text-[#ffdc45]">
              {localizeDigits(invoice.number, lang)}
            </span>
          </div>

          {/* 1. Statut de la facture */}
          <div className="p-1.5 border-b border-[#edece6]">
            <button
              type="button"
              onClick={() => setIsStatusSubmenuOpen(!isStatusSubmenuOpen)}
              className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold transition-all duration-150 active:scale-95 text-left cursor-pointer ${isStatusSubmenuOpen ? "bg-[#f2f0e8] text-[#111522]" : "text-[#111522] hover:bg-[#f8f7f3]"
                }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#fff0a6] text-[#111522] flex items-center justify-center shrink-0 border border-[#ffe36a]">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z" />
                    <line x1="7" y1="7" x2="7.01" y2="7" />
                  </svg>
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-[#111522] truncate">{t.invoiceStatusLabel || "Statut de la facture"}</div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    <span className={`w-2 h-2 rounded-full shrink-0 ${currentStatusConfig.dotClass}`} />
                    <span className="text-[11px] font-semibold text-[#5f6571] truncate">
                      {getStatusLabel(currentStatusConfig.value)}
                    </span>
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 text-[#697080] shrink-0 ml-2">
                <span className="text-[10px] font-medium text-[#697080] hidden sm:inline">{t.changeBtn || "Changer"}</span>
                <span
                  className={`text-xs transition-transform duration-200 ${isStatusSubmenuOpen ? "rotate-90 text-[#111522] font-bold" : ""
                    }`}
                >
                  ▶
                </span>
              </div>
            </button>

            {/* Sous-menu dépliable des 4 statuts */}
            {isStatusSubmenuOpen && (
              <div className="mt-1.5 p-2 bg-[#f8f7f3] rounded-xl border border-[#e8e7e2] space-y-1 animate-fade-in">
                <div className="text-[10px] font-bold uppercase tracking-wider text-[#697080] px-1 pb-1">
                  {t.changeToLabel || "Changer pour :"}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {STATUS_OPTIONS.map((st) => {
                    const isActive = invoice.status === st.value;
                    return (
                      <button
                        key={st.value}
                        type="button"
                        onClick={() => {
                          onUpdateStatus(invoice.id, st.value);
                          setIsStatusSubmenuOpen(false);
                          setIsMenuOpen(false);
                        }}
                        className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-bold transition-all duration-150 active:scale-95 text-left cursor-pointer ${isActive
                          ? "bg-[#111522] text-white shadow-sm ring-1 ring-[#ffdc45]/60"
                          : "bg-white text-[#5f6571] hover:text-[#111522] hover:bg-[#f2f0e8] border border-[#e8e7e2]"
                          }`}
                      >
                        <span className={`w-2 h-2 rounded-full shrink-0 ${st.dotClass}`} />
                        <span className="truncate">{getStatusLabel(st.value)}</span>
                        {isActive && (
                          <span className="ml-auto text-[10px] text-[#ffdc45] font-mono">✓</span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 2. Modifier la facture */}
          <div className="p-1.5 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                setIsStatusSubmenuOpen(false);
                onEdit(invoice);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#111522] hover:bg-[#f8f7f3] transition-all duration-150 active:scale-95 text-left cursor-pointer"
            >
              <div className="w-8 h-8 rounded-lg bg-[#fff0a6] text-[#453700] flex items-center justify-center shrink-0 border border-[#ffe36a]">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 20h9" />
                  <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                </svg>
              </div>
              <div>
                <div className="font-bold text-[#111522]">{t.modify || "Modifier"}</div>
                <div className="text-[10px] text-[#697080] font-normal">{t.editAmountsDesc || "Éditer les montants et lignes"}</div>
              </div>
            </button>

            {onConvertToInvoice && invoice.invoiceType === "proforma" && (
              <button
                type="button"
                onClick={() => {
                  setIsMenuOpen(false);
                  setIsStatusSubmenuOpen(false);
                  onConvertToInvoice(invoice);
                }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#111522] hover:bg-[#fff0a6]/45 transition-all duration-150 active:scale-95 text-left cursor-pointer"
              >
                <div className="w-8 h-8 rounded-lg bg-[#d9f0df] text-[#285b35] flex items-center justify-center shrink-0 border border-[#b9dfc8]">
                  <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17 3l4 4-4 4" />
                    <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
                    <path d="M7 21l-4-4 4-4" />
                    <path d="M21 13v1a4 4 0 0 1-4 4H3" />
                  </svg>
                </div>
                <div>
                  <div className="font-bold text-[#111522]">
                    {UI.convertToStandardTitle}
                  </div>
                  <div className="text-[10px] text-[#697080] font-normal">
                    {UI.convertToStandardDesc}
                  </div>
                </div>
              </button>
            )}

            {/* 3. Télécharger la facture en version PDF */}
            <button
              type="button"
              onClick={async () => {
                setIsMenuOpen(false);
                setIsStatusSubmenuOpen(false);
                const resolvedCompany = activeCompany || invoice.company;
                const resolvedTpl =
                  invoice.templateId || resolvedCompany?.invoiceTemplateId || "tpl-1";
                await downloadInvoicePdf(
                  { ...invoice, templateId: resolvedTpl },
                  resolvedCompany ? { ...resolvedCompany, invoiceTemplateId: resolvedTpl } : undefined
                );
                setActionDialog({
                  icon: "download",
                  title: t.dialogPdfDownloadedTitle || "Facture téléchargée",
                  badge: localizeDigits(invoice.number, lang),
                  message: `${t.dialogPdfDownloadedDesc || "Votre facture PDF a été générée et téléchargée."} (${localizeDigits(invoice.number, lang)})`,
                });
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#111522] hover:bg-[#f8f7f3] transition-all duration-150 active:scale-95 text-left cursor-pointer"
            >
              <div className="w-8 h-8 rounded-lg bg-[#d9f0df] text-[#285b35] flex items-center justify-center shrink-0 border border-[#b9dfc8]">
                <IconDownload className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-[#111522]">{t.downloadPdfFull || "Télécharger la facture en PDF"}</div>
                <div className="text-[10px] text-[#697080] font-normal">{t.officialA4Desc || "Format officiel A4 certifié OHADA"}</div>
              </div>
            </button>

            {/* 4. Partager PDF WhatsApp */}
            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                setIsStatusSubmenuOpen(false);
                setIsShareModalOpen(true);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#111522] hover:bg-[#f8f7f3] transition-all duration-150 active:scale-95 text-left cursor-pointer"
            >
              <div className="w-8 h-8 rounded-lg bg-[#d9f0df] text-[#285b35] flex items-center justify-center shrink-0 border border-[#b9dfc8]">
                <IconWhatsApp className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-[#111522]">{t.sharePdfWhatsApp || "Partager PDF WhatsApp"}</div>
                <div className="text-[10px] text-[#697080] font-normal">{t.syncedSpaceDesc || "Données synchronisées dans votre espace"}</div>
              </div>
            </button>

            {/* 5. Imprimer */}
            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                setIsStatusSubmenuOpen(false);
                setTimeout(() => {
                  window.print();
                  setActionDialog({
                    icon: "print",
                    title: t.printLaunchedTitle || "Impression lancée",
                    badge: localizeDigits(invoice.number, lang),
                    message: `${t.printLaunchedDesc || "La fenêtre d'impression A4 a été ouverte."} (${localizeDigits(invoice.number, lang)})`,
                  });
                }, 120);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-[#111522] hover:bg-[#f8f7f3] transition-all duration-150 active:scale-95 text-left cursor-pointer"
            >
              <div className="w-8 h-8 rounded-lg bg-[#f2f0e8] text-[#111522] flex items-center justify-center shrink-0 border border-[#e4e2d9]">
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="6 9 6 2 18 2 18 9" />
                  <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
                  <rect x="6" y="14" width="12" height="8" />
                </svg>
              </div>
              <div>
                <div className="font-bold text-[#111522]">{t.printInvoice || "Imprimer la facture"}</div>
                <div className="text-[10px] text-[#697080] font-normal">{t.printDirectDesc || "Impression directe format A4"}</div>
              </div>
            </button>
          </div>

          {/* Séparateur */}
          <div className="h-px bg-[#edece6] mx-2" />

          {/* 6. Supprimer la facture */}
          <div className="p-1.5">
            <button
              type="button"
              onClick={() => {
                setIsMenuOpen(false);
                setIsStatusSubmenuOpen(false);
                setIsDeleteModalOpen(true);
              }}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold text-rose-600 hover:bg-rose-50 transition-all duration-150 active:scale-95 text-left cursor-pointer"
            >
              <div className="w-8 h-8 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center text-sm shrink-0 border border-rose-200/70">
                <IconTrash className="w-4 h-4" />
              </div>
              <div>
                <div className="font-bold text-rose-600">{t.deleteInvoice || "Supprimer la facture"}</div>
                <div className="text-[10px] text-rose-400 font-normal">{t.irreversibleActionDesc || "Action irréversible après confirmation"}</div>
              </div>
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* Document Complet de Facture - Rendu sans dépasser sur mobile */}
      <div className="max-w-4xl mx-auto space-y-4 preview-print-column print:max-w-none print:w-full print:m-0 print:p-0">
        <div className="w-full overflow-x-auto no-scrollbar print:overflow-visible">
          <InvoiceLivePreview
            invoice={invoice}
            company={activeCompany || invoice.company}
            templateId={
              invoice.templateId ||
              activeCompany?.invoiceTemplateId ||
              invoice.company?.invoiceTemplateId ||
              "tpl-1"
            }
            accentColor={activeCompany?.invoiceAccentColor || invoice.company?.invoiceAccentColor}
          />
        </div>

        {/* Deux flèches de navigation facture précédente / suivante */}
        <div className="flex items-center justify-between pt-2 pb-2 px-1 no-print">
          <div className="text-xs font-mono font-bold text-[#697080]">
            {t.invoiceCounterLabel || "Facture"} {localizeDigits(currentIndex + 1, lang)} {t.ofTotalLabel || "sur"} {localizeDigits(allInvoices.length, lang)}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => prevInvoice && onSelectInvoice(prevInvoice)}
              disabled={!prevInvoice}
              className="w-10 h-10 rounded-xl bg-white border border-[#e4e2d9] text-[#111522] hover:bg-[#111522] hover:text-[#ffdc45] hover:border-[#111522] disabled:opacity-30 disabled:pointer-events-none transition-all duration-150 active:scale-90 flex items-center justify-center shadow-sm"
              title={t.previous || "Facture précédente"}
            >
              <IconChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => nextInvoice && onSelectInvoice(nextInvoice)}
              disabled={!nextInvoice}
              className="w-10 h-10 rounded-xl bg-white border border-[#e4e2d9] text-[#111522] hover:bg-[#111522] hover:text-[#ffdc45] hover:border-[#111522] disabled:opacity-30 disabled:pointer-events-none transition-all duration-150 active:scale-90 flex items-center justify-center shadow-sm"
              title={t.next || "Facture suivante"}
            >
              <IconChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Confirmation de Suppression épurée et simple */}
      <ConfirmDialog
        isOpen={isDeleteModalOpen}
        title={t.confirmDeleteInvoiceTitle || "Supprimer la facture ?"}
        message={t.confirmDeleteInvoiceMsg || "Voulez-vous vraiment supprimer cette facture ?"}
        confirmLabel={t.deleteInvoice || "Supprimer"}
        cancelLabel={t.cancel || "Annuler"}
        isDestructive={true}
        onConfirm={() => {
          setIsDeleteModalOpen(false);
          onDelete(invoice.id);
        }}
        onCancel={() => setIsDeleteModalOpen(false)}
      />

      {/* Modale de partage PDF WhatsApp */}
      <ShareInvoiceModal
        isOpen={isShareModalOpen}
        invoice={invoice}
        company={invoice.company || activeCompany}
        onClose={() => setIsShareModalOpen(false)}
      />

      {/* Boîte de dialogue de confirmation Téléchargement / Impression */}
      <SuccessDialog
        isOpen={Boolean(actionDialog)}
        icon={actionDialog?.icon || "check"}
        title={actionDialog?.title || ""}
        message={actionDialog?.message || ""}
        badgeText={actionDialog?.badge}
        onClose={() => setActionDialog(null)}
      />
    </div>
  );
}
