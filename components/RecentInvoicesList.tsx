"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Invoice, InvoiceStatus, CompanyProfile } from "@/lib/mock-data";
import { downloadInvoicePdf } from "@/lib/invoice-pdf";
import { useTranslation, formatMoneyLang, localizeDigits } from "@/lib/i18n";
import { IconEye, IconDownload, IconTrash, IconWhatsApp } from "./Icons";
import StatusSelector from "./StatusSelector";
import ConfirmDialog from "./ConfirmDialog";
import SuccessDialog from "./SuccessDialog";
import ShareInvoiceModal from "./ShareInvoiceModal";

interface RecentInvoicesListProps {
  invoices: Invoice[];
  activeCompany: CompanyProfile;
  onSelectInvoice: (invoice: Invoice) => void;
  onEditInvoice: (invoice: Invoice) => void;
  onUpdateStatus: (id: string, status: InvoiceStatus) => void;
  onDeleteInvoice: (id: string) => void;
  onConvertToInvoice?: (invoice: Invoice) => void;
}

export default function RecentInvoicesList({
  invoices,
  activeCompany,
  onSelectInvoice,
  onEditInvoice,
  onUpdateStatus,
  onDeleteInvoice,
  onConvertToInvoice,
}: RecentInvoicesListProps) {
  const { t, lang } = useTranslation();
  const [mounted, setMounted] = useState(false);

  const [openMenu, setOpenMenu] = useState<{
    invoice: Invoice;
    top: number;
    left: number;
  } | null>(null);
  const [invoiceToDelete, setInvoiceToDelete] = useState<Invoice | null>(null);
  const [shareModalInvoice, setShareModalInvoice] = useState<Invoice | null>(null);
  const [downloadDialog, setDownloadDialog] = useState<{
    title: string;
    message: string;
    badge?: string;
  } | null>(null);

  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!openMenu) return;
    const handleOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleClose = () => setOpenMenu(null);
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenMenu(null);
    };

    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("scroll", handleClose, true);
    window.addEventListener("resize", handleClose);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("scroll", handleClose, true);
      window.removeEventListener("resize", handleClose);
      document.removeEventListener("keydown", handleKey);
    };
  }, [openMenu]);

  const handleOpenMenu = (e: React.MouseEvent<HTMLButtonElement>, inv: Invoice) => {
    e.stopPropagation();
    if (openMenu?.invoice.id === inv.id) {
      setOpenMenu(null);
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 224;
    const menuHeight = 248;
    const left = Math.max(
      12,
      Math.min(rect.right - menuWidth, window.innerWidth - menuWidth - 12)
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow >= menuHeight
        ? rect.bottom + 6
        : Math.max(12, rect.top - menuHeight - 6);

    setOpenMenu({ invoice: inv, top, left });
  };

  return (
    <>
      {/* En-tête desktop aligné */}
      <div className="hidden sm:grid sm:grid-cols-[1.35fr_1fr_auto_1fr_auto] items-center gap-3 px-6 py-3 bg-[#f8f7f3] border-b border-[#edece6] text-[11px] font-semibold uppercase tracking-wider text-[#697080]">
        <span>{t.clientNameCol || "Client"}</span>
        <span>{t.invoiceNumberCol || "N° Facture"}</span>
        <span>{t.statusCol || "Statut"}</span>
        <span className="text-right">{t.amountTTCCol || "Montant"}</span>
        <span className="w-9 text-right">{t.actionsCol || "Actions"}</span>
      </div>

      {/* Liste 100% responsive (360px+) — statuts groupés dans un sélecteur propre + menu 3 points épuré */}
      <div className="divide-y divide-[#edece6]">
        {invoices.map((inv) => {
          const amount = inv.netToPay ?? inv.totalTTC ?? 0;

          return (
            <div
              key={inv.id}
              onClick={() => onSelectInvoice(inv)}
              className="px-4 sm:px-6 py-3.5 sm:py-4 hover:bg-[#f8f7f3]/90 transition cursor-pointer flex items-center sm:grid sm:grid-cols-[1.35fr_1fr_auto_1fr_auto] justify-between gap-2.5 sm:gap-3"
            >
              {/* Client (+ Numéro et sélecteur de statut groupé sur mobile) */}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-[#111522] truncate">
                  {inv.clientName}
                </p>
                <div className="flex items-center gap-2 mt-1 sm:hidden flex-wrap" onClick={(e) => e.stopPropagation()}>
                  <span className="text-[11px] font-mono font-semibold text-[#5f6571]">
                    {localizeDigits(inv.number, lang)}
                  </span>
                  <StatusSelector
                    currentStatus={inv.status}
                    onUpdateStatus={(s) => onUpdateStatus(inv.id, s)}
                    variant="badge"
                    invoiceType={inv.invoiceType}
                  />
                </div>
              </div>

              {/* Numéro de facture (desktop) */}
              <div className="hidden sm:block font-mono text-xs font-semibold text-[#5f6571] truncate">
                {localizeDigits(inv.number, lang)}
              </div>

              {/* Sélecteur de statut groupé (desktop — identique à la page Factures) */}
              <div className="hidden sm:block" onClick={(e) => e.stopPropagation()}>
                <StatusSelector
                  currentStatus={inv.status}
                  onUpdateStatus={(s) => onUpdateStatus(inv.id, s)}
                  variant="badge"
                  invoiceType={inv.invoiceType}
                />
              </div>

              {/* Montant (toujours entier, jamais coupé) */}
              <div className="text-right shrink-0">
                <span className="font-mono text-xs sm:text-sm font-extrabold text-[#111522] whitespace-nowrap">
                  {formatMoneyLang(amount, lang)}
                </span>
              </div>

              {/* Bouton 3 points d'action */}
              <div className="shrink-0" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={(e) => handleOpenMenu(e, inv)}
                  aria-label={`${t.actionsCol || "Actions"} ${inv.number}`}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition active:scale-95 cursor-pointer ${
                    openMenu?.invoice.id === inv.id
                      ? "bg-[#111522] text-[#ffdc45]"
                      : "text-[#5f6571] hover:text-[#111522] hover:bg-[#edece6]"
                  }`}
                >
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden="true"
                  >
                    <circle cx="12" cy="5" r="1.8" />
                    <circle cx="12" cy="12" r="1.8" />
                    <circle cx="12" cy="19" r="1.8" />
                  </svg>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Menu flottant épuré et ordonné (inspiré directement de la capture utilisateur) */}
      {mounted &&
        openMenu &&
        createPortal(
          <div
            ref={menuRef}
            style={{ top: `${openMenu.top}px`, left: `${openMenu.left}px` }}
            className="fixed z-[99995] w-[224px] bg-white rounded-2xl border border-[#e8e7e2] shadow-[0_18px_46px_-6px_rgba(17,21,34,0.22)] py-1.5 overflow-hidden animate-dialog-card no-print"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                const inv = openMenu.invoice;
                setOpenMenu(null);
                onSelectInvoice(inv);
              }}
              className="w-full px-4 py-2.5 hover:bg-[#f8f7f3] text-[13px] font-semibold text-[#111522] flex items-center gap-3 text-left transition cursor-pointer"
            >
              <IconEye className="w-4 h-4 text-[#697080] shrink-0" />
              <span className="truncate">{t.viewDetailAction || "Voir le détail"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const inv = openMenu.invoice;
                setOpenMenu(null);
                onEditInvoice(inv);
              }}
              className="w-full px-4 py-2.5 hover:bg-[#f8f7f3] text-[13px] font-semibold text-[#111522] flex items-center gap-3 text-left transition cursor-pointer"
            >
              <svg
                className="w-4 h-4 text-[#697080] shrink-0"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 20h9" />
                <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
              </svg>
              <span className="truncate">{t.modify || "Modifier"}</span>
            </button>

            {onConvertToInvoice && openMenu.invoice.invoiceType === "proforma" && (
              <button
                type="button"
                onClick={() => {
                  const inv = openMenu.invoice;
                  setOpenMenu(null);
                  onConvertToInvoice(inv);
                }}
                className="w-full px-4 py-2.5 hover:bg-[#fff0a6]/45 text-[13px] font-semibold text-[#111522] flex items-center gap-3 text-left transition cursor-pointer"
              >
                <svg
                  className="w-4 h-4 text-[#a18400] shrink-0"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M17 3l4 4-4 4" />
                  <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
                  <path d="M7 21l-4-4 4-4" />
                  <path d="M21 13v1a4 4 0 0 1-4 4H3" />
                </svg>
                <span className="truncate">Convertir en facture</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                const inv = openMenu.invoice;
                setOpenMenu(null);
                setShareModalInvoice(inv);
              }}
              className="w-full px-4 py-2.5 hover:bg-[#d9f0df]/45 text-[13px] font-semibold text-[#285b35] flex items-center gap-3 text-left transition cursor-pointer"
            >
              <IconWhatsApp className="w-4 h-4 text-[#337749] shrink-0" />
              <span className="truncate">{t.sharePdfWhatsApp || "Partager PDF WhatsApp"}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                const inv = openMenu.invoice;
                setOpenMenu(null);
                const resolvedTpl =
                  inv.templateId || activeCompany.invoiceTemplateId || "tpl-1";
                await downloadInvoicePdf(
                  { ...inv, templateId: resolvedTpl },
                  { ...activeCompany, invoiceTemplateId: resolvedTpl }
                );
                setDownloadDialog({
                  title: t.dialogPdfDownloadedTitle || "Facture téléchargée",
                  badge: localizeDigits(inv.number, lang),
                  message: `${t.dialogPdfDownloadedDesc || "Votre facture PDF a été générée et téléchargée."} (${localizeDigits(inv.number, lang)})`,
                });
              }}
              className="w-full px-4 py-2.5 hover:bg-[#f8f7f3] text-[13px] font-semibold text-[#111522] flex items-center gap-3 text-left transition cursor-pointer"
            >
              <IconDownload className="w-4 h-4 text-[#697080] shrink-0" />
              <span className="truncate">{t.downloadPDF || "Télécharger PDF"}</span>
            </button>

            <div className="h-px bg-[#edece6] my-1 mx-3" />

            <button
              type="button"
              onClick={() => {
                const inv = openMenu.invoice;
                setOpenMenu(null);
                setInvoiceToDelete(inv);
              }}
              className="w-full px-4 py-2.5 hover:bg-rose-50 text-[13px] font-semibold text-rose-600 flex items-center gap-3 text-left transition cursor-pointer"
            >
              <IconTrash className="w-4 h-4 shrink-0" />
              <span className="truncate">{t.deleteInvoice || "Supprimer"}</span>
            </button>
          </div>,
          document.body
        )}

      {/* Partage PDF WhatsApp */}
      <ShareInvoiceModal
        isOpen={Boolean(shareModalInvoice)}
        invoice={shareModalInvoice}
        company={activeCompany}
        onClose={() => setShareModalInvoice(null)}
      />

      {/* Confirmation suppression (100% multilingue) */}
      <ConfirmDialog
        isOpen={Boolean(invoiceToDelete)}
        title={t.confirmDeleteInvoiceTitle || "Supprimer la facture ?"}
        message={
          invoiceToDelete
            ? `${t.confirmDeleteInvoiceMsg || "Voulez-vous vraiment supprimer cette facture ?"} (${localizeDigits(invoiceToDelete.number, lang)} · ${invoiceToDelete.clientName})`
            : ""
        }
        confirmLabel={t.deleteInvoice || "Supprimer"}
        cancelLabel={t.cancel || "Annuler"}
        isDestructive={true}
        onConfirm={() => {
          if (invoiceToDelete) onDeleteInvoice(invoiceToDelete.id);
          setInvoiceToDelete(null);
        }}
        onCancel={() => setInvoiceToDelete(null)}
      />

      {/* Dialogue téléchargement PDF (100% multilingue) */}
      <SuccessDialog
        isOpen={Boolean(downloadDialog)}
        icon="download"
        title={downloadDialog?.title || ""}
        message={downloadDialog?.message || ""}
        badgeText={downloadDialog?.badge}
        onClose={() => setDownloadDialog(null)}
      />
    </>
  );
}
