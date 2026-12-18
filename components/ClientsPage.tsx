"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { Client } from "@/lib/mock-data";
import { formatFCFA } from "@/lib/money";
import {
  IconSearch,
  IconPlus,
  IconTrash,
  IconClose,
  IconEye,
  IconWhatsApp,
} from "./Icons";
import ConfirmDialog from "./ConfirmDialog";
import SuccessDialog from "./SuccessDialog";
import { useTranslation, formatMoneyLang, localizeDigits } from "@/lib/i18n";

export interface ExtendedClient extends Client {
  nif?: string;
  whatsapp?: string;
}

interface ClientsPageProps {
  clients: Client[];
  onAddClient: (client: Client) => void;
  onUpdateClient: (client: Client) => void;
  onDeleteClient: (id: string) => void;
  onCreateInvoiceForClient: (client: Client) => void;
  globalSearchQuery?: string;
}

export default function ClientsPage({
  clients,
  onAddClient,
  onUpdateClient,
  onDeleteClient,
  onCreateInvoiceForClient,
  globalSearchQuery = "",
}: ClientsPageProps) {
  const { t, lang } = useTranslation();
  const [searchQuery, setSearchQuery] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(10);

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ExtendedClient | null>(null);
  const [viewingClient, setViewingClient] = useState<ExtendedClient | null>(null);
  const [clientToDelete, setClientToDelete] = useState<ExtendedClient | null>(null);
  const [successDialog, setSuccessDialog] = useState<{ title: string; message: string } | null>(null);
  const [menuAnchor, setMenuAnchor] = useState<{
    client: ExtendedClient;
    top: number;
    right: number;
  } | null>(null);
  const clientMenuRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (isModalOpen || viewingClient) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isModalOpen, viewingClient]);

  useEffect(() => {
    if (!menuAnchor) return;
    const handleOutside = (e: MouseEvent) => {
      if (clientMenuRef.current && !clientMenuRef.current.contains(e.target as Node)) {
        setMenuAnchor(null);
      }
    };
    const handleClose = () => setMenuAnchor(null);
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("scroll", handleClose, true);
    window.addEventListener("resize", handleClose);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("scroll", handleClose, true);
      window.removeEventListener("resize", handleClose);
    };
  }, [menuAnchor]);

  // Form State
  const [name, setName] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("Niger");
  const [nif, setNif] = useState("");

  const openAddModal = () => {
    setEditingClient(null);
    setName("");
    setContactPerson("");
    setEmail("");
    setPhone("");
    setWhatsapp("");
    setAddress("");
    setCity("");
    setCountry("Niger");
    setNif("");
    setIsModalOpen(true);
  };

  const openEditModal = (client: ExtendedClient) => {
    setEditingClient(client);
    setName(client.name);
    setContactPerson(client.contactPerson || "");
    setEmail(client.email || "");
    setPhone(client.phone || "");
    setWhatsapp(client.whatsapp || "");
    setAddress(client.address || "");
    setCity(client.city || "");
    setCountry(client.country || "Niger");
    setNif(client.nif || "");
    setIsModalOpen(true);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (editingClient) {
      const updated: ExtendedClient = {
        ...editingClient,
        name: name.trim(),
        contactPerson: contactPerson.trim(),
        email: email.trim(),
        phone: phone.trim(),
        whatsapp: whatsapp.trim() || undefined,
        address: address.trim() || undefined,
        city: city.trim(),
        country: country.trim() || "Niger",
        nif: nif.trim() || undefined,
      };
      onUpdateClient(updated);
      setSuccessDialog({
        title: t.dialogClientUpdatedTitle || "Client mis à jour",
        message: `${updated.name} — ${t.dialogClientUpdatedDesc || "Les informations du client ont bien été enregistrées."}`,
      });
    } else {
      const newClient: ExtendedClient = {
        id: `cl-${Date.now()}`,
        name: name.trim(),
        contactPerson: contactPerson.trim(),
        email: email.trim(),
        phone: phone.trim(),
        whatsapp: whatsapp.trim() || undefined,
        address: address.trim() || undefined,
        city: city.trim(),
        country: country.trim() || "Niger",
        totalBilled: 0,
        invoicesCount: 0,
        nif: nif.trim() || undefined,
      };
      onAddClient(newClient);
      setSuccessDialog({
        title: t.dialogClientAddedTitle || "Client enregistré",
        message: `${newClient.name} — ${t.dialogClientAddedDesc || "Le client a bien été ajouté à votre répertoire."}`,
      });
    }

    setIsModalOpen(false);
  };

  const effectiveQuery = (searchQuery || globalSearchQuery || "").trim().toLowerCase();

  const filteredClients = (clients as ExtendedClient[]).filter((c) => {
    if (!effectiveQuery) return true;
    return (
      c.name.toLowerCase().includes(effectiveQuery) ||
      (c.contactPerson || "").toLowerCase().includes(effectiveQuery) ||
      (c.city || "").toLowerCase().includes(effectiveQuery) ||
      (c.country || "").toLowerCase().includes(effectiveQuery) ||
      (c.phone || "").toLowerCase().includes(effectiveQuery) ||
      (c.email || "").toLowerCase().includes(effectiveQuery) ||
      (c.address || "").toLowerCase().includes(effectiveQuery) ||
      (c.nif || "").toLowerCase().includes(effectiveQuery)
    );
  });

  const totalPages = Math.max(1, Math.ceil(filteredClients.length / pageSize));
  const safePage = Math.min(currentPage, totalPages);
  const pagedClients = filteredClients.slice((safePage - 1) * pageSize, safePage * pageSize);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, globalSearchQuery]);

  const handleToggleMenu = (e: React.MouseEvent<HTMLButtonElement>, client: ExtendedClient) => {
    e.stopPropagation();
    if (menuAnchor?.client.id === client.id) {
      setMenuAnchor(null);
    } else {
      const rect = e.currentTarget.getBoundingClientRect();
      const menuHeight = 190;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < menuHeight + 16 && rect.top > menuHeight + 16;
      const calculatedTop = openUp ? rect.top - menuHeight - 6 : rect.bottom + 6;
      const safeTop = Math.max(12, Math.min(calculatedTop, window.innerHeight - menuHeight - 12));
      const safeRight = Math.max(12, window.innerWidth - rect.right);

      setMenuAnchor({ client, top: safeTop, right: safeRight });
    }
  };

  const openWhatsAppChat = (rawPhone?: string) => {
    if (!rawPhone) return;
    const digits = rawPhone.replace(/[^0-9]/g, "");
    if (!digits) return;
    window.open(`https://wa.me/${digits}`, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="space-y-6 animate-fade-in pb-16 pt-1">
      {/* En-tête lumineux */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl font-medium text-[#111522] tracking-tight">
            {t.clientsDirectory || t.clients || "Clients"}
          </h1>
          <p className="text-xs sm:text-sm text-[#374151] font-medium mt-1">
            {t.clientsSubtitle || "Répertoire complet de vos clients, coordonnées et volume facturé."}
          </p>
        </div>
        <button
          onClick={openAddModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] w-full sm:w-auto rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-sm font-bold shadow-md shadow-[#ffdc45]/20 transition-all duration-150 active:scale-95 cursor-pointer"
        >
          <IconPlus className="w-4 h-4 text-[#111522]" />
          <span>{t.newClient || "Ajouter un client"}</span>
        </button>
      </div>

      {/* Barre de recherche */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:w-96">
          <IconSearch className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#374151]" />
          <input
            type="text"
            placeholder={t.searchClientPlaceholder || "Rechercher par nom, contact, NIF, téléphone, ville..."}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-white border border-[#dcdbd4] rounded-xl text-xs sm:text-sm font-medium text-[#111522] placeholder-[#4b5563] focus:outline-none focus:border-[#111522] focus:ring-2 focus:ring-[#ffdc45]/30 transition"
          />
        </div>
        <span className="text-xs font-mono font-bold text-[#1f2937]">
          {localizeDigits(filteredClients.length, lang)} {t.clients || "client(s)"}
        </span>
      </div>

      {/* Tableau complet et aéré */}
      <div className="bg-white rounded-3xl border border-[#e8e7e2] shadow-[0_8px_30px_-8px_rgba(17,21,34,0.05)] overflow-hidden">
        {filteredClients.length === 0 ? (
          <div className="p-14 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#fff0a6] border border-[#ffe36a] text-[#111522] flex items-center justify-center mx-auto text-xl">
              👥
            </div>
            <h4 className="font-serif font-medium text-[#111522] text-base">{t.noClientsYet || "Aucun client enregistré"}</h4>
            <p className="text-xs text-[#697080] max-w-xs mx-auto leading-relaxed">
              {t.noClientsYetDesc || "Ajoutez votre premier client pour retrouver toutes ses coordonnées lors de la création de vos factures."}
            </p>
            <button
              type="button"
              onClick={openAddModal}
              className="mt-2 inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-xs font-bold transition active:scale-95 cursor-pointer"
            >
              <IconPlus className="w-3.5 h-3.5 text-[#111522]" />
              <span>{t.newClient || "Ajouter un client"}</span>
            </button>
          </div>
        ) : (
          <>
            {/* Vue Desktop complète */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="text-[#111522] font-black border-b border-[#e8e7e2] bg-[#f0eee6] text-[11px] uppercase tracking-wider">
                    <th className="py-4 pl-6 pr-3">{t.clientNameCol || "Client & Contact"}</th>
                    <th className="py-4 px-3">{t.clientNifLabel || "NIF"}</th>
                    <th className="py-4 px-3">{t.phoneAndEmailCol || "Téléphone & Email"}</th>
                    <th className="py-4 px-3">{t.cityAndAddressCol || "Ville & Adresse"}</th>
                    <th className="py-4 pl-2 pr-6 text-right w-20">{t.actionsCol || "Actions"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#edece6]">
                  {pagedClients.map((client) => (
                    <tr
                      key={client.id}
                      onClick={() => setViewingClient(client)}
                      className="hover:bg-[#fff9db]/45 transition-colors cursor-pointer group"
                    >
                      <td className="py-4 pl-6 pr-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-xl bg-[#111522] text-[#ffdc45] border border-[#111522] font-extrabold text-xs flex items-center justify-center shrink-0">
                            {client.name.substring(0, 2).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-bold text-[#111522] text-sm group-hover:text-[#0c111d] transition-colors">
                              {client.name}
                            </p>
                            {client.contactPerson && (
                              <p className="text-[11px] text-[#374151] font-semibold mt-0.5">
                                {client.contactPerson}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-3 whitespace-nowrap">
                        {client.nif && client.nif.trim() ? (
                          <span className="font-mono text-xs font-bold text-[#111522] bg-[#f2f0e8] border border-[#e4e2d9] px-2 py-0.5 rounded-md">
                            {client.nif}
                          </span>
                        ) : (
                          <span className="text-[#dcdbd4] font-mono text-xs">—</span>
                        )}
                      </td>

                      <td className="py-4 px-3">
                        <div className="space-y-0.5">
                          {client.phone ? (
                            <p className="font-mono font-bold text-[#111522] text-xs">
                              {client.phone}
                            </p>
                          ) : null}
                          {client.email ? (
                            <p className="text-[11px] text-[#374151] font-medium break-all">
                              {client.email}
                            </p>
                          ) : null}
                          {!client.phone && !client.email && (
                            <span className="text-[#dcdbd4] text-xs">—</span>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-3">
                        <div className="space-y-0.5">
                          {client.city || client.country ? (
                            <p className="font-bold text-[#111522] text-xs">
                              {[client.city, client.country].filter(Boolean).join(", ")}
                            </p>
                          ) : null}
                          {client.address ? (
                            <p className="text-[11px] text-[#374151] font-medium">
                              {client.address}
                            </p>
                          ) : null}
                          {!client.city && !client.address && (
                            <span className="text-[#dcdbd4] text-xs">—</span>
                          )}
                        </div>
                      </td>

                      <td className="py-4 pl-2 pr-6 text-right whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-end">
                          <button
                            type="button"
                            onClick={(e) => handleToggleMenu(e, client)}
                            className={`w-8 h-8 rounded-xl border transition-all duration-150 active:scale-90 flex items-center justify-center gap-0.5 shrink-0 cursor-pointer ${
                              menuAnchor?.client.id === client.id
                                ? "bg-[#111522] border-[#111522] text-[#ffdc45]"
                                : "bg-white border-[#e4e2d9] hover:border-[#111522]/40 text-[#5f6571]"
                            }`}
                            title="Plus d'actions"
                          >
                            <span className={`w-1 h-1 rounded-full ${menuAnchor?.client.id === client.id ? "bg-[#ffdc45]" : "bg-[#111522]"}`} />
                            <span className={`w-1 h-1 rounded-full ${menuAnchor?.client.id === client.id ? "bg-[#ffdc45]" : "bg-[#111522]"}`} />
                            <span className={`w-1 h-1 rounded-full ${menuAnchor?.client.id === client.id ? "bg-[#ffdc45]" : "bg-[#111522]"}`} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Vue Mobile complète */}
            <div className="block md:hidden divide-y divide-[#edece6]">
              {pagedClients.map((client) => (
                <div
                  key={client.id}
                  onClick={() => setViewingClient(client)}
                  className="p-4 space-y-2.5 active:bg-[#f8f7f3] transition cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold text-[#111522] text-sm">{client.name}</p>
                      {client.contactPerson && (
                        <p className="text-xs text-[#374151] font-semibold">{client.contactPerson}</p>
                      )}
                    </div>
                  </div>

                  <div className="text-xs text-[#374151] space-y-1">
                    {client.phone && <p className="font-mono font-bold text-[#111522]">{client.phone}</p>}
                    {client.email && <p className="break-all text-[#374151] font-medium">{client.email}</p>}
                    {(client.city || client.address) && (
                      <p className="text-[#374151] font-medium">
                        {[client.address, client.city, client.country].filter(Boolean).join(" · ")}
                      </p>
                    )}
                  </div>

                  <div className="pt-2 flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      onClick={() => openEditModal(client)}
                      className="py-2 px-3.5 rounded-xl border border-[#dcdbd4] bg-white font-bold text-[#111522] text-xs active:scale-95 transition cursor-pointer"
                    >
                      {t.modify || "Modifier"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setClientToDelete(client)}
                      className="py-2 px-3 rounded-xl border border-rose-200 bg-rose-50 text-rose-600 text-xs active:scale-95 transition cursor-pointer"
                    >
                      <IconTrash className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination */}
            <div className="px-5 py-3.5 border-t border-[#e8e7e2] bg-[#f8f7f3]/60 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#374151] font-medium">
              <div className="flex items-center gap-2">
                <span className="font-bold text-[#111522]">{t.clientsPerPageLabel || "Clients par page :"}</span>
                <select
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setCurrentPage(1);
                  }}
                  className="bg-white border border-[#dcdbd4] rounded-lg px-2.5 py-1 text-xs font-mono font-bold text-[#111522] focus:outline-none focus:border-[#111522] cursor-pointer"
                >
                  <option value={10}>{localizeDigits(10, lang)}</option>
                  <option value={20}>{localizeDigits(20, lang)}</option>
                  <option value={50}>{localizeDigits(50, lang)}</option>
                </select>
              </div>

              <div className="flex items-center gap-4">
                <span className="font-mono font-bold text-[#111522]">
                  {localizeDigits((safePage - 1) * pageSize + 1, lang)} – {localizeDigits(Math.min(safePage * pageSize, filteredClients.length), lang)} {t.ofTotalLabel || "sur"} {localizeDigits(filteredClients.length, lang)}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.max(1, safePage - 1))}
                    disabled={safePage <= 1}
                    className="w-8 h-8 rounded-xl border border-[#e4e2d9] bg-white flex items-center justify-center text-[#111522] hover:bg-[#111522] hover:text-[#ffdc45] disabled:opacity-30 transition active:scale-90"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, safePage + 1))}
                    disabled={safePage >= totalPages}
                    className="w-8 h-8 rounded-xl border border-[#e4e2d9] bg-white flex items-center justify-center text-[#111522] hover:bg-[#111522] hover:text-[#ffdc45] disabled:opacity-30 transition active:scale-90"
                  >
                    ›
                  </button>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      {/* ── Modale Fiche Client Complète (Voir tous les détails) ── */}
      {mounted && viewingClient && createPortal(
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-[#0c111d]/70 backdrop-blur-sm animate-fade-in"
          onClick={() => setViewingClient(null)}
        >
          <div
            className="bg-[#f8f7f3] rounded-3xl border border-[#e8e7e2] shadow-2xl w-full max-w-lg overflow-hidden animate-scale-up"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 bg-[#111522] text-white border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-11 h-11 rounded-2xl bg-[#ffdc45] text-[#111522] font-extrabold text-sm flex items-center justify-center shrink-0">
                  {viewingClient.name.substring(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <h3 className="font-serif text-lg sm:text-xl font-medium text-white truncate">
                    {viewingClient.name}
                  </h3>
                  <p className="text-xs text-[#b9bdc9]">
                    {viewingClient.contactPerson || "Fiche client complète"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setViewingClient(null)}
                className="p-2 rounded-xl text-[#858b9a] hover:text-white hover:bg-white/10 transition"
              >
                <IconClose className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 text-xs bg-white">
              <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-[#111522] text-white border border-white/10">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#b9bdc9] block">
                    {t.kpiTotalBilled || "Total Facturé"}
                  </span>
                  <span className="font-mono font-extrabold text-base text-[#ffdc45] mt-0.5 block">
                    {formatMoneyLang(viewingClient.totalBilled || 0, lang)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#b9bdc9] block">
                    {t.invoicesIssuedLabel || "Factures émises"}
                  </span>
                  <span className="font-mono font-extrabold text-base text-white mt-0.5 block">
                    {localizeDigits(viewingClient.invoicesCount || 0, lang)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="p-3 rounded-xl bg-[#f8f7f3] border border-[#e8e7e2]">
                  <span className="text-[10px] font-bold uppercase text-[#697080] block">{t.contactCol || "Interlocuteur"}</span>
                  <span className="font-semibold text-[#111522] mt-0.5 block">
                    {viewingClient.contactPerson || t.notProvided || "Non renseigné"}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#f8f7f3] border border-[#e8e7e2]">
                  <span className="text-[10px] font-bold uppercase text-[#697080] block">{t.clientNifLabel || "NIF"}</span>
                  <span className="font-mono font-semibold text-[#111522] mt-0.5 block">
                    {viewingClient.nif || t.notProvided || "Non renseigné"}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#f8f7f3] border border-[#e8e7e2]">
                  <span className="text-[10px] font-bold uppercase text-[#697080] block">{t.phoneCol || "Téléphone"}</span>
                  <span className="font-mono font-semibold text-[#111522] mt-0.5 block">
                    {viewingClient.phone || t.notProvided || "Non renseigné"}
                  </span>
                </div>
                <div className="p-3 rounded-xl bg-[#f8f7f3] border border-[#e8e7e2]">
                  <span className="text-[10px] font-bold uppercase text-[#697080] block">{t.whatsappLabel || "WhatsApp"}</span>
                  <span className="font-mono font-semibold text-[#111522] mt-0.5 block">
                    {viewingClient.whatsapp || viewingClient.phone || t.notProvided || "Non renseigné"}
                  </span>
                </div>
                <div className="sm:col-span-2 p-3 rounded-xl bg-[#f8f7f3] border border-[#e8e7e2]">
                  <span className="text-[10px] font-bold uppercase text-[#697080] block">{t.emailCol || "Email"}</span>
                  <span className="font-semibold text-[#111522] mt-0.5 block break-all">
                    {viewingClient.email || t.notProvided || "Non renseigné"}
                  </span>
                </div>
                <div className="sm:col-span-2 p-3 rounded-xl bg-[#f8f7f3] border border-[#e8e7e2]">
                  <span className="text-[10px] font-bold uppercase text-[#697080] block">{t.cityAndAddressCol || "Adresse & Ville"}</span>
                  <span className="font-semibold text-[#111522] mt-0.5 block">
                    {[viewingClient.address, viewingClient.city, viewingClient.country]
                      .filter(Boolean)
                      .join(", ") || t.notProvided || "Non renseignée"}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-[#edece6] flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const cl = viewingClient;
                      setViewingClient(null);
                      openEditModal(cl);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-[#e4e2d9] hover:bg-[#f2f0e8] font-bold text-[#111522] transition cursor-pointer"
                  >
                    {t.modify || "Modifier"}
                  </button>
                  {(viewingClient.whatsapp || viewingClient.phone) && (
                    <button
                      type="button"
                      onClick={() => openWhatsAppChat(viewingClient.whatsapp || viewingClient.phone)}
                      className="px-3.5 py-2 rounded-xl bg-[#d9f0df] hover:bg-[#c5e8ce] text-[#285b35] border border-[#b9dfc8] font-bold inline-flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <IconWhatsApp className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    const cl = viewingClient;
                    setViewingClient(null);
                    onCreateInvoiceForClient(cl);
                  }}
                  className="px-4 py-2.5 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] font-bold shadow-sm inline-flex items-center gap-1.5 transition active:scale-95 cursor-pointer"
                >
                  <IconPlus className="w-3.5 h-3.5 text-[#111522]" />
                  <span>{t.createInvoice || "Créer une facture"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* ── Modal Ajout / Modification Client ── */}
      {mounted && isModalOpen && createPortal(
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center p-3 sm:p-4 bg-[#0c111d]/70 backdrop-blur-sm animate-fade-in overflow-y-auto"
          onClick={() => setIsModalOpen(false)}
        >
          <div
            className="relative bg-[#f8f7f3] rounded-3xl border border-[#e8e7e2] shadow-2xl w-full max-w-lg animate-scale-up max-h-[92vh] flex flex-col overflow-hidden my-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="shrink-0 bg-[#111522] text-white z-10 flex items-center justify-between px-6 pt-5 pb-4 border-b border-white/10">
              <div>
                <h3 className="font-serif text-lg sm:text-xl font-medium text-white">
                  {editingClient ? (t.editClientTitle || "Modifier la fiche client") : (t.addClientTitle || "Nouveau client")}
                </h3>
                <p className="text-xs text-[#b9bdc9] mt-0.5">
                  {t.clientsSubtitle || "Renseignez les coordonnées réelles du client"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-2 rounded-xl text-[#858b9a] hover:text-white hover:bg-white/10 transition"
              >
                <IconClose className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleFormSubmit} className="flex-1 overflow-y-auto bg-white p-6 space-y-4 text-xs">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1.5">
                  {t.clientNameCol || "Nom du client / Entreprise"} *
                </label>
                <input
                  type="text"
                  required
                  placeholder={t.clientNameCol || "Nom du client / Entreprise"}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl font-bold text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] transition"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1.5">
                    {t.contactCol || "Interlocuteur / Contact"}
                  </label>
                  <input
                    type="text"
                    placeholder={t.contactCol || "Nom du responsable"}
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] transition"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1.5">
                    {t.clientNifLabel || "NIF"}
                  </label>
                  <input
                    type="text"
                    placeholder={t.clientNifLabel || "NIF"}
                    value={nif}
                    onChange={(e) => setNif(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl font-mono text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] transition"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1.5">
                    {t.phoneCol || "Téléphone"}
                  </label>
                  <input
                    type="text"
                    placeholder="+227 90 00 00 00"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl font-mono text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] transition"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1.5">
                    {t.whatsappLabel || "WhatsApp"}
                  </label>
                  <input
                    type="text"
                    placeholder="+227 90 00 00 00"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl font-mono text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1.5">
                  {t.emailCol || "Email"}
                </label>
                <input
                  type="email"
                  placeholder="client@entreprise.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] transition"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1.5">
                    {t.cityCol || "Ville"}
                  </label>
                  <input
                    type="text"
                    placeholder="Niamey, Dakar..."
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] transition"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1.5">
                    {t.countryLabel || "Pays"}
                  </label>
                  <input
                    type="text"
                    placeholder="Niger"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] transition"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1.5">
                  {t.addressCol || "Adresse complète"}
                </label>
                <input
                  type="text"
                  placeholder={t.addressCol || "Adresse complète"}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] transition"
                />
              </div>

              <div className="flex items-center gap-2.5 pt-4 border-t border-[#edece6]">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-[#e4e2d9] text-[#5f6571] hover:bg-[#f2f0e8] hover:text-[#111522] font-bold transition cursor-pointer"
                >
                  {t.cancel || "Annuler"}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] font-bold shadow-md transition active:scale-95 cursor-pointer"
                >
                  {editingClient ? (t.saveChanges || "Enregistrer") : (t.saveClientBtn || "Créer le client")}
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Confirmation suppression */}
      <ConfirmDialog
        isOpen={!!clientToDelete}
        title={t.confirmDeleteClientTitle || "Supprimer ce client ?"}
        message={t.confirmDeleteClientMsg || "Voulez-vous vraiment supprimer cette fiche client ?"}
        confirmLabel={t.deleteClient || "Supprimer"}
        cancelLabel={t.cancel || "Annuler"}
        isDestructive={true}
        onConfirm={() => {
          if (clientToDelete) onDeleteClient(clientToDelete.id);
          setClientToDelete(null);
        }}
        onCancel={() => setClientToDelete(null)}
      />

      {/* Menu contextuel complet via Portal */}
      {mounted && menuAnchor && createPortal(
        <div
          ref={clientMenuRef}
          style={{
            position: "fixed",
            top: `${menuAnchor.top}px`,
            right: `${menuAnchor.right}px`,
            zIndex: 99999,
          }}
          className="min-w-[210px] bg-white rounded-2xl border border-[#e8e7e2] shadow-[0_18px_46px_-6px_rgba(17,21,34,0.22)] overflow-hidden animate-dialog-card py-1.5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => {
              const cl = menuAnchor.client;
              setMenuAnchor(null);
              setViewingClient(cl);
            }}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-[13px] font-semibold text-[#111522] hover:bg-[#f8f7f3] transition text-left cursor-pointer"
          >
            <IconEye className="w-4 h-4 text-[#697080] shrink-0" />
            <span>{t.viewFullProfile || "Voir la fiche complète"}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              const cl = menuAnchor.client;
              setMenuAnchor(null);
              openEditModal(cl);
            }}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-[13px] font-semibold text-[#111522] hover:bg-[#f8f7f3] transition text-left cursor-pointer"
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
            <span>{t.modify || "Modifier"}</span>
          </button>

          <div className="h-px bg-[#edece6] my-1 mx-3" />

          <button
            type="button"
            onClick={() => {
              const cl = menuAnchor.client;
              setMenuAnchor(null);
              setClientToDelete(cl);
            }}
            className="w-full flex items-center gap-3 px-4 py-2.5 text-[13px] font-semibold text-rose-600 hover:bg-rose-50 transition text-left cursor-pointer"
          >
            <IconTrash className="w-4 h-4 shrink-0" />
            <span>{t.deleteClient || "Supprimer"}</span>
          </button>
        </div>,
        document.body
      )}
      <SuccessDialog
        isOpen={Boolean(successDialog)}
        title={successDialog?.title || ""}
        message={successDialog?.message || ""}
        onClose={() => setSuccessDialog(null)}
      />
    </div>
  );
}
