"use client";

import React, { useState, useEffect, useMemo } from "react";
import type { User } from "@supabase/supabase-js";
import Sidebar from "@/components/Sidebar";
import Header from "@/components/Header";
import StatCard from "@/components/StatCard";
import RevenueChart from "@/components/RevenueChart";
import StatusSelector from "@/components/StatusSelector";
import ConfirmDialog from "@/components/ConfirmDialog";
import SuccessDialog from "@/components/SuccessDialog";
import {
  DashboardSkeleton,
  InvoicesListSkeleton,
  ClientsListSkeleton,
  SettingsSkeleton,
  CreateInvoiceSkeleton,
  InvoiceDetailSkeleton,
} from "@/components/PageSkeletons";
import { IconPlus, IconSearch, IconClose } from "@/components/Icons";
import type { SaveInvoiceOptions } from "@/components/CreateInvoicePage";

import InvoicesListPage from "@/components/InvoicesListPage";
import CreateInvoicePage from "@/components/CreateInvoicePage";
import InvoiceDetailPage from "@/components/InvoiceDetailPage";
import ClientsPage from "@/components/ClientsPage";
import SettingsPage from "@/components/SettingsPage";
import AuthPage from "@/components/AuthPage";
import LandingPage from "@/components/LandingPage";
import AIAssistantModal from "@/components/AIAssistantModal";
import AIAssistantTrigger from "@/components/AIAssistantTrigger";
import DateRangePicker from "@/components/DateRangePicker";
import RecentInvoicesList from "@/components/RecentInvoicesList";
import MobileBottomNav from "@/components/MobileBottomNav";
import {
  CompanyProfile,
  Invoice,
  InvoiceStatus,
  Client,
} from "@/lib/mock-data";
import { formatFCFA, formatDateFR, parseSearchAmount, findInvoiceCombinations, generateSequentialInvoiceNumber } from "@/lib/money";
import { LanguageProvider, useTranslation, localizeDigits, formatMoneyLang } from "@/lib/i18n";
import { supabase } from "@/lib/supabase";
import {
  fetchInvoices,
  upsertInvoice,
  deleteInvoice as removeInvoiceFromDb,
  updateInvoiceStatus as updateDbInvoiceStatus,
  fetchClients,
  upsertClient,
  deleteClient as removeClientFromDb,
  ensureUserCompany,
  upsertCompany,
  readCachedCompanyProfile,
  writeLocalCompanyProfile,
  readCachedInvoices,
  writeCachedInvoices,
  readCachedClients,
  writeCachedClients,
  purgeLocalWorkspaceStorage,
} from "@/lib/supabase-service";
import { recordTeamActivity } from "@/lib/activity-log";

function buildCleanCompany(user?: User | null): CompanyProfile {
  const metaName =
    typeof user?.user_metadata?.company_name === "string"
      ? user.user_metadata.company_name.trim()
      : "";
  return {
    id: user ? `comp-${user.id.slice(0, 8)}` : "comp-default",
    name: metaName || "Mon Entreprise",
    email: user?.email || "",
    country: "Niger",
    city: "",
    defaultTaxRate: 19,
    defaultPaymentMethod: "Mobile Money",
    invoiceTemplateId: "tpl-1",
    showStamp: false,
    showStampOnInvoice: false,
  };
}

function MainApp({ initialTab = "dashboard" }: { initialTab?: string }) {
  const { t, lang } = useTranslation();

  // États initiaux strictement identiques SSR/Client pour éviter toute erreur d'hydratation React
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(true);
  const [publicView, setPublicView] = useState<"landing" | "login" | "signup">("landing");

  const [currentTab, setCurrentTab] = useState<string>(initialTab);
  const [mobileOpen, setMobileOpen] = useState<boolean>(false);
  const [selectedKpi, setSelectedKpi] = useState<string>("paid");
  const [selectedDateRange, setSelectedDateRange] = useState<"all" | "today" | "month" | "quarter" | "year" | "day" | "custom">("all");
  const [dateFilterStart, setDateFilterStart] = useState<string>("");
  const [dateFilterEnd, setDateFilterEnd] = useState<string>("");

  const [companies, setCompanies] = useState<CompanyProfile[]>([]);
  const [activeCompany, setActiveCompany] = useState<CompanyProfile>(() => buildCleanCompany(null));
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [isDbLoading, setIsDbLoading] = useState<boolean>(false);
  const [workspaceReady, setWorkspaceReady] = useState<boolean>(false);
  const [authSyncVersion, setAuthSyncVersion] = useState<number>(0);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const deletedInvoiceIdsRef = React.useRef<Set<string>>(new Set());
  const [actionDialog, setActionDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    badgeText?: string;
    icon?: "check" | "download" | "print" | "status";
  }>({ isOpen: false, title: "", message: "" });

  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
  const [editingInvoice, setEditingInvoice] = useState<Invoice | null>(null);
  const [preselectedClientId, setPreselectedClientId] = useState<string | null>(
    null
  );
  const [searchQuery, setSearchQuery] = useState<string>("");

  // Rapprochement intelligent de montants pour la recherche du Dashboard
  const dashboardSearchAmount = useMemo(() => {
    return parseSearchAmount(searchQuery);
  }, [searchQuery]);

  const dashboardCombinations = useMemo(() => {
    if (!dashboardSearchAmount) return [];
    return findInvoiceCombinations(invoices, dashboardSearchAmount, 4);
  }, [invoices, dashboardSearchAmount]);

  const dashboardMatchingInvoices = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase().trim();
    const qNoSpace = q.replace(/\s+/g, "");
    return invoices.filter((inv) => {
      // Vérification exhaustive de tous les montants pertinents de la facture
      const amounts = [
        inv.netToPay,
        inv.paidAmount,
        inv.totalTTC,
        inv.taxableHT,
        inv.subtotalHT,
      ].filter((x) => x !== undefined && x !== null && !isNaN(Number(x)) && Number(x) > 0) as number[];

      const matchesAmount = amounts.some((amt) => {
        const amtRound = Math.round(Number(amt));
        if (dashboardSearchAmount && Math.abs(amtRound - dashboardSearchAmount) <= 2) {
          return true;
        }
        const amtStr = String(amtRound);
        const amtFormatted = amtRound.toLocaleString("fr-FR").replace(/\s+/g, "");
        return (
          amtStr.includes(qNoSpace) ||
          amtFormatted.includes(qNoSpace) ||
          qNoSpace.includes(amtStr)
        );
      });

      const matchesClient = inv.clientName.toLowerCase().includes(q);
      const matchesNumber = inv.number.toLowerCase().includes(q);
      const matchesObject = Boolean(inv.object && inv.object.toLowerCase().includes(q));
      return matchesClient || matchesAmount || matchesNumber || matchesObject;
    });
  }, [invoices, searchQuery, dashboardSearchAmount]);

  const dashboardMatchingClients = useMemo(() => {
    if (!searchQuery.trim()) return [];
    const q = searchQuery.toLowerCase().trim();
    return clients.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.contactPerson || "").toLowerCase().includes(q) ||
        (c.city || "").toLowerCase().includes(q) ||
        (c.phone || "").toLowerCase().includes(q) ||
        (c.email || "").toLowerCase().includes(q)
    );
  }, [clients, searchQuery]);

  // Filtrage selon la période sélectionnée (Demande expresse utilisateur & capture)
  const filteredInvoicesByDate = useMemo(() => {
    // Si une plage personnalisée est définie (Date début et/ou Date fin de la capture utilisateur)
    if (dateFilterStart || dateFilterEnd) {
      return invoices.filter((inv) => {
        const invDate = inv.issueDate?.slice(0, 10) || "";
        if (!invDate) return true;
        if (dateFilterStart && dateFilterEnd) {
          return invDate >= dateFilterStart && invDate <= dateFilterEnd;
        }
        if (dateFilterStart) {
          return invDate >= dateFilterStart;
        }
        if (dateFilterEnd) {
          return invDate <= dateFilterEnd;
        }
        return true;
      });
    }

    if (selectedDateRange === "all") return invoices;
    const now = new Date();
    return invoices.filter((inv) => {
      const d = new Date(inv.issueDate);
      if (isNaN(d.getTime())) return true;
      if (selectedDateRange === "today") {
        return (
          d.getFullYear() === now.getFullYear() &&
          d.getMonth() === now.getMonth() &&
          d.getDate() === now.getDate()
        );
      }
      if (selectedDateRange === "month") {
        return (
          d.getFullYear() === now.getFullYear() &&
          d.getMonth() === now.getMonth()
        );
      }
      if (selectedDateRange === "quarter") {
        const diffDays = (now.getTime() - d.getTime()) / (1000 * 3600 * 24);
        return diffDays >= 0 && diffDays <= 92;
      }
      if (selectedDateRange === "year") {
        return d.getFullYear() === now.getFullYear();
      }
      return true;
    });
  }, [invoices, selectedDateRange, dateFilterStart, dateFilterEnd]);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState<boolean>(false);
  const [isAiAssistantOpen, setIsAiAssistantOpen] = useState<boolean>(false);
  const [customDisplayName, setCustomDisplayName] = useState<string>("");
  const [isEditingDisplayName, setIsEditingDisplayName] = useState<boolean>(false);
  const [displayNameDraft, setDisplayNameDraft] = useState<string>("");

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3800);
  };

  // Initialisation de l'onglet depuis l'URL (pathname ou ?tab= sans lire searchParams en synchrone Next.js 16)
  useEffect(() => {
    if (typeof window !== "undefined") {
      const path = window.location.pathname.replace(/^\//, "").split("/")[0];
      const queryTab = new URLSearchParams(window.location.search).get("tab") || "";
      const validTabs = [
        "dashboard",
        "invoices",
        "clients",
        "settings",
        "create-invoice",
        "invoice-detail",
        "products",
        "payments",
      ];
      if (validTabs.includes(path)) {
        setCurrentTab(path);
      } else if (validTabs.includes(queryTab)) {
        setCurrentTab(queryTab);
      }
    }
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [currentTab]);

  const handleTabChange = (tab: string) => {
    setCurrentTab(tab);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
      const newPath = tab === "dashboard" ? "/" : `/${tab}`;
      window.history.pushState(null, "", newPath);
    }
  };

  // Écoute de la session Supabase Auth vérifiée côté serveur (getUser(), zéro confiance localStorage)
  useEffect(() => {
    let mounted = true;

    // Si redirigé depuis le proxy d'auth vers /?auth=login, ouvrir directement la page de connexion
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const authParam = params.get("auth");
      if (authParam === "login" || authParam === "signup") {
        setPublicView(authParam);
      }
    }

    const hydrateLocalCacheForVerifiedUser = (verifiedUser: User) => {
      const cachedComp = readCachedCompanyProfile(verifiedUser.id, verifiedUser.email);
      if (cachedComp) {
        setCompanies([cachedComp]);
        setActiveCompany(cachedComp);
      } else {
        setActiveCompany(buildCleanCompany(verifiedUser));
      }
      const cachedInvs = readCachedInvoices(verifiedUser.id, verifiedUser.email);
      if (cachedInvs.length > 0) setInvoices(cachedInvs);
      const cachedCls = readCachedClients(verifiedUser.id, verifiedUser.email);
      if (cachedCls.length > 0) setClients(cachedCls);
      const em = (verifiedUser.email || "").trim().toLowerCase();
      if (em && typeof window !== "undefined") {
        try {
          const savedName = window.localStorage.getItem(`izifacture_user_fullname_${em}`) || "";
          if (savedName.trim()) setCustomDisplayName(savedName.trim());
        } catch { }
      }
    };

    supabase.auth
      .getUser()
      .then(({ data, error }) => {
        if (!mounted) return;
        const verifiedUser = !error && data.user ? data.user : null;
        if (verifiedUser) {
          hydrateLocalCacheForVerifiedUser(verifiedUser);
        }
        setAuthUser(verifiedUser);
        setIsAuthChecking(false);
      })
      .catch(() => {
        if (mounted) {
          setAuthUser(null);
          setIsAuthChecking(false);
        }
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!mounted) return;

      if (event === "PASSWORD_RECOVERY" && typeof window !== "undefined") {
        window.location.href = "/reset-password";
        return;
      }

      if (event === "SIGNED_OUT" || !session?.user) {
        if (event === "SIGNED_OUT") {
          purgeLocalWorkspaceStorage();
        }
        setAuthUser(null);
        setIsAuthChecking(false);
        setWorkspaceReady(false);
        setInvoices([]);
        setClients([]);
        setCompanies([]);
        setSelectedInvoice(null);
        setEditingInvoice(null);
        setActiveCompany(buildCleanCompany(null));
        return;
      }

      const nextUser = session.user;
      hydrateLocalCacheForVerifiedUser(nextUser);
      setAuthUser(nextUser);
      setIsAuthChecking(false);

      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") {
        setAuthSyncVersion((v) => v + 1);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Chargement complet depuis la base de données avec Skeleton Loaders (zéro affichage à "0" avant réception BDD)
  useEffect(() => {
    if (!authUser?.id) return;
    let isMounted = true;

    async function syncUserWorkspace(user: User) {
      try {
        setIsDbLoading(true);
        const metaCompanyName =
          typeof user.user_metadata?.company_name === "string"
            ? user.user_metadata.company_name
            : undefined;

        const [dbCompanies, dbClients, dbInvoices] = await Promise.all([
          ensureUserCompany(user.id, metaCompanyName, user.email),
          fetchClients(user.id, user.email),
          fetchInvoices(user.id, user.email),
        ]);

        if (!isMounted) return;

        const cachedLocal = readCachedCompanyProfile(user.id, user.email);
        const primaryComp =
          dbCompanies && dbCompanies.length > 0
            ? {
              ...dbCompanies[0],
              ...(cachedLocal && cachedLocal.id === dbCompanies[0].id ? cachedLocal : {}),
            }
            : cachedLocal || buildCleanCompany(user);

        writeLocalCompanyProfile(user.id, primaryComp, user.email);
        setCompanies(dbCompanies.length > 0 ? dbCompanies : [primaryComp]);
        setActiveCompany(primaryComp);

        const cachedClientsLocal = readCachedClients(user.id, user.email);
        const dbClientIds = new Set(dbClients.map((c) => c.id));
        const mergedClients = [
          ...cachedClientsLocal.filter((c) => !dbClientIds.has(c.id)),
          ...dbClients,
        ];
        writeCachedClients(user.id, mergedClients, user.email);
        setClients(mergedClients);

        // Lire les IDs de factures supprimées localement pour empêcher toute résurrection lors d'une synchro
        const deletedKey = `izifacture_deleted_invoices_${user.id}`;
        try {
          const rawDel = window.localStorage.getItem(deletedKey);
          if (rawDel) {
            const arr = JSON.parse(rawDel);
            if (Array.isArray(arr)) {
              arr.forEach((id) => {
                if (typeof id === "string") deletedInvoiceIdsRef.current.add(id);
              });
            }
          }
        } catch {}

        const dbHydrated = (dbInvoices || [])
          .filter((inv) => !deletedInvoiceIdsRef.current.has(inv.id))
          .map((inv) => ({
            ...inv,
            company: primaryComp,
            companyName: primaryComp.name,
          }));
        const cachedInvoicesLocal = readCachedInvoices(user.id, user.email)
          .filter((inv) => !deletedInvoiceIdsRef.current.has(inv.id))
          .map((inv) => ({
            ...inv,
            company: primaryComp,
            companyName: primaryComp.name,
          }));
        const dbMap = new Map(dbHydrated.map((i) => [i.id, i]));
        const localOnly = cachedInvoicesLocal.filter((i) => !dbMap.has(i.id));
        const mergedInvoices = [...localOnly, ...dbHydrated];

        writeCachedInvoices(user.id, mergedInvoices, user.email);
        setInvoices(mergedInvoices);
        setSelectedInvoice((sel) =>
          sel
            ? mergedInvoices.find((i) => i.id === sel.id) || mergedInvoices[0] || null
            : mergedInvoices[0] || null
        );
      } catch {
        // Synchronisation différée : données locales actives
      } finally {
        if (isMounted) {
          setIsDbLoading(false);
          setWorkspaceReady(true);
        }
      }
    }

    syncUserWorkspace(authUser);
    return () => {
      isMounted = false;
    };
  }, [authUser?.id, authSyncVersion]);

  const handleLogout = () => {
    setShowLogoutConfirm(true);
  };

  const confirmLogout = async () => {
    setShowLogoutConfirm(false);
    try {
      await supabase.auth.signOut();
    } catch { }
    // Purge complète de toutes les données sensibles en cache local (factures, clients, entreprise, équipe, IA)
    purgeLocalWorkspaceStorage();
    setWorkspaceReady(false);
    setAuthUser(null);
    setCustomDisplayName("");
    setPublicView("landing");
    setInvoices([]);
    setClients([]);
    setCompanies([]);
    setSelectedInvoice(null);
    setEditingInvoice(null);
    setActiveCompany(buildCleanCompany(null));
    handleTabChange("dashboard");
    showToast("Vous avez été déconnecté avec succès.");
  };

  // Synchronise le CA et le nombre de factures du client lié
  const computeSyncedClient = (
    clientName: string,
    nextInvoices: Invoice[],
    baseClients: Client[],
    fallbackInfo?: {
      email?: string;
      phone?: string;
      city?: string;
      address?: string;
      contactPerson?: string;
      nif?: string;
    }
  ): { nextClients: Client[]; matchedClient: Client | null } => {
    const normalized = clientName.trim().toLowerCase();
    if (!normalized) {
      return { nextClients: baseClients, matchedClient: null };
    }

    const clientInvs = nextInvoices.filter(
      (i) => i.clientName.trim().toLowerCase() === normalized
    );
    const totalBilled = clientInvs.reduce(
      (sum, i) => sum + (i.netToPay || i.totalTTC || 0),
      0
    );
    const invoicesCount = clientInvs.length;

    const existing = baseClients.find(
      (c) => c.name.trim().toLowerCase() === normalized
    );

    if (existing) {
      const updatedClient: Client = {
        ...existing,
        contactPerson: existing.contactPerson || fallbackInfo?.contactPerson || "",
        nif: existing.nif || fallbackInfo?.nif || undefined,
        email: existing.email || fallbackInfo?.email || "",
        phone: existing.phone || fallbackInfo?.phone || "",
        city: existing.city || fallbackInfo?.city || "",
        address: existing.address || fallbackInfo?.address || undefined,
        totalBilled,
        invoicesCount,
      };
      const nextClients = baseClients.map((c) =>
        c.id === existing.id ? updatedClient : c
      );
      return { nextClients, matchedClient: updatedClient };
    }

    if (fallbackInfo) {
      const createdClient: Client = {
        id: `cl-${Date.now()}`,
        name: clientName.trim(),
        contactPerson: fallbackInfo.contactPerson || "",
        nif: fallbackInfo.nif || undefined,
        email: fallbackInfo.email || "",
        phone: fallbackInfo.phone || "",
        address: fallbackInfo.address || undefined,
        city: fallbackInfo.city || "",
        country: activeCompany.country || "Niger",
        totalBilled,
        invoicesCount,
      };
      return {
        nextClients: [createdClient, ...baseClients],
        matchedClient: createdClient,
      };
    }

    return { nextClients: baseClients, matchedClient: null };
  };

  // 1. Enregistrer / Modifier une facture instantanément (optimiste + synchro Supabase en arrière-plan)
  const handleSaveInvoice = async (
    savedInv: Invoice,
    options?: SaveInvoiceOptions
  ): Promise<boolean> => {
    if (!authUser) return false;

    const effectiveNet = savedInv.netToPay ?? savedInv.totalTTC ?? 0;
    const actorName =
      customDisplayName.trim() ||
      (typeof authUser.user_metadata?.full_name === "string"
        ? authUser.user_metadata.full_name.trim()
        : "") ||
      activeCompany.signatory ||
      authUser.email?.split("@")[0] ||
      "Titulaire du compte";
    const enrichedInv: Invoice = {
      ...savedInv,
      company: savedInv.company || activeCompany,
      companyName: savedInv.companyName || activeCompany.name,
      paidAmount: savedInv.status === "payee" ? effectiveNet : 0,
      createdByName: savedInv.createdByName || actorName,
      createdByRole: savedInv.createdByRole || "Chef d'entreprise",
      createdByEmail: savedInv.createdByEmail || authUser.email || undefined,
    };

    const exists = invoices.some((i) => i.id === enrichedInv.id);
    const nextInvoices = exists
      ? invoices.map((i) => (i.id === enrichedInv.id ? enrichedInv : i))
      : [enrichedInv, ...invoices];

    // Mise à jour immédiate de l'état et du cache local (0ms, par ID + email)
    setInvoices(nextInvoices);
    writeCachedInvoices(authUser.id, nextInvoices, authUser.email);
    // Réinitialiser les filtres pour que la facture nouvellement créée soit toujours visible immédiatement
    if (!exists) {
      setSearchQuery("");
      setDateFilterStart("");
      setDateFilterEnd("");
      setSelectedDateRange("all");
    }

    recordTeamActivity(activeCompany.id, {
      memberId: authUser.id,
      memberName: enrichedInv.createdByName || actorName,
      memberRole: enrichedInv.createdByRole || "Chef d'entreprise",
      action: exists ? "Facture modifiée" : "Facture créée",
      detail: `${enrichedInv.number} — ${enrichedInv.clientName} (${formatFCFA(effectiveNet)})`,
      type: "invoice",
    });

    const { nextClients, matchedClient } = computeSyncedClient(
      enrichedInv.clientName,
      nextInvoices,
      clients,
      {
        email: enrichedInv.clientEmail,
        phone: enrichedInv.clientPhone,
        city: enrichedInv.clientCity,
        address: enrichedInv.clientAddress,
        contactPerson: enrichedInv.clientContactPerson,
        nif: enrichedInv.clientNif,
      }
    );
    setClients(nextClients);
    writeCachedClients(authUser.id, nextClients, authUser.email);
    setSelectedInvoice(enrichedInv);

    // Si on reste en édition après modification, garder editingInvoice synchronisé sur la même facture
    if (options?.navigateTo === "stay" && exists) {
      setEditingInvoice(enrichedInv);
    }

    const targetNav = options?.navigateTo ?? "invoices";
    if (targetNav !== "stay") {
      setEditingInvoice(null);
      setPreselectedClientId(null);
      handleTabChange(targetNav);
    }

    // Synchronisation Supabase silencieuse en arrière-plan (ne bloque jamais l'utilisateur)
    void (async () => {
      try {
        await upsertCompany(activeCompany, authUser.id);
        let validClientId: string | null = null;
        if (matchedClient) {
          const clientSaved = await upsertClient(matchedClient, {
            userId: authUser.id,
            companyId: activeCompany.id,
          });
          if (clientSaved) validClientId = matchedClient.id;
        }
        await upsertInvoice(enrichedInv, {
          userId: authUser.id,
          companyId: activeCompany.id,
          clientId: validClientId,
        });
      } catch {
        // Déjà persisté dans localStorage
      }
    })();

    return true;
  };

  // 2. Supprimer une facture (disparition immédiate de partout + anti-résurrection synchro)
  const handleDeleteInvoice = async (id: string) => {
    if (!authUser) return;
    const target = invoices.find((i) => i.id === id);

    // Mémoriser l'ID supprimé pour empêcher une requête Supabase en cours de réafficher la facture
    deletedInvoiceIdsRef.current.add(id);
    try {
      window.localStorage.setItem(
        `izifacture_deleted_invoices_${authUser.id}`,
        JSON.stringify(Array.from(deletedInvoiceIdsRef.current).slice(-200))
      );
    } catch {}

    const nextInvoices = invoices.filter((i) => i.id !== id);
    setInvoices(nextInvoices);
    writeCachedInvoices(authUser.id, nextInvoices, authUser.email);

    if (target) {
      const { nextClients, matchedClient } = computeSyncedClient(
        target.clientName,
        nextInvoices,
        clients
      );
      setClients(nextClients);
      writeCachedClients(authUser.id, nextClients, authUser.email);
      if (matchedClient) {
        void upsertClient(matchedClient, {
          userId: authUser.id,
          companyId: activeCompany.id,
        });
      }

      recordTeamActivity(activeCompany.id, {
        memberId: authUser.id,
        memberName:
          customDisplayName.trim() ||
          activeCompany.signatory ||
          authUser.email?.split("@")[0] ||
          "Titulaire du compte",
        memberRole: "Chef d'entreprise",
        action: "Facture supprimée",
        detail: `${target.number} — ${target.clientName}`,
        type: "security",
      });
    }

    if (selectedInvoice?.id === id) {
      setSelectedInvoice(nextInvoices[0] || null);
    }
    if (editingInvoice?.id === id) {
      setEditingInvoice(null);
    }
    // Rester sur le tableau de bord si on supprime depuis "Factures récentes"
    if (currentTab === "invoice-detail") {
      handleTabChange("invoices");
    }

    setActionDialog({
      isOpen: true,
      title: t.dialogInvoiceDeletedTitle || "Facture supprimée",
      badgeText: target?.number ? localizeDigits(target.number, lang) : undefined,
      message: target
        ? `${t.dialogInvoiceDeletedDesc || "La facture a bien été supprimée."} (${localizeDigits(target.number, lang)})`
        : t.dialogInvoiceDeletedDesc || "La facture a bien été supprimée.",
      icon: "check",
    });

    await removeInvoiceFromDb(id, authUser.id);
  };

  // 3. Changer le statut d'une facture (instantané + dialogue épuré)
  const handleUpdateStatus = async (id: string, newStatus: InvoiceStatus) => {
    if (!authUser) return;
    const target = invoices.find((inv) => inv.id === id);
    const updatedPaidAmount =
      newStatus === "payee" && target
        ? target.netToPay || target.totalTTC || 0
        : 0;

    const nextInvoices = invoices.map((inv) =>
      inv.id === id
        ? { ...inv, status: newStatus, paidAmount: updatedPaidAmount }
        : inv
    );
    setInvoices(nextInvoices);
    writeCachedInvoices(authUser.id, nextInvoices, authUser.email);

    if (selectedInvoice && selectedInvoice.id === id) {
      setSelectedInvoice({
        ...selectedInvoice,
        status: newStatus,
        paidAmount: updatedPaidAmount,
      });
    }

    const statusLabels: Record<InvoiceStatus, string> = {
      payee: t.statusPaid || "Payée",
      envoyee: t.statusSent || "Envoyée",
      en_retard: t.statusOverdue || "En retard",
      brouillon: t.statusDraft || "Brouillon",
    };

    const statusLabel = statusLabels[newStatus] || newStatus;
    recordTeamActivity(activeCompany.id, {
      memberId: authUser.id,
      memberName:
        customDisplayName.trim() ||
        activeCompany.signatory ||
        authUser.email?.split("@")[0] ||
        "Titulaire du compte",
      memberRole: "Chef d'entreprise",
      action: newStatus === "payee" ? "Paiement validé" : "Statut modifié",
      detail: target
        ? `${target.number} (${target.clientName}) → ${statusLabel}`
        : `Statut → ${statusLabel}`,
      type: newStatus === "payee" ? "payment" : "invoice",
    });

    setActionDialog({
      isOpen: true,
      title: t.dialogStatusUpdatedTitle || "Statut mis à jour",
      badgeText: target?.number ? localizeDigits(target.number, lang) : undefined,
      message: target
        ? `${localizeDigits(target.number, lang)} (${target.clientName}) — ${t.dialogStatusUpdatedDesc || "Statut actuel :"} ${statusLabel}`
        : `${t.dialogStatusUpdatedDesc || "Statut actuel :"} ${statusLabel}`,
      icon: "status",
    });

    void updateDbInvoiceStatus(id, newStatus, authUser.id, updatedPaidAmount);
  };

  const handleSelectInvoice = (inv: Invoice) => {
    setSelectedInvoice(inv);
    handleTabChange("invoice-detail");
  };

  const handleEditInvoice = (inv: Invoice) => {
    setEditingInvoice(inv);
    setPreselectedClientId(null);
    handleTabChange("create-invoice");
  };

  const handleOpenNewInvoice = () => {
    setEditingInvoice(null);
    setPreselectedClientId(null);
    handleTabChange("create-invoice");
  };

  // 4. Convertir une facture Proforma (devis) en Facture de Doit officielle
  const handleConvertProformaToInvoice = async (proforma: Invoice) => {
    if (!authUser) return;
    const todayStr = new Date().toISOString().split("T")[0];
    const dueObj = new Date();
    dueObj.setDate(dueObj.getDate() + 30);
    const dueStr = dueObj.toISOString().split("T")[0];
    const newNumber = generateSequentialInvoiceNumber(invoices, "doit", todayStr);
    const converted: Invoice = {
      ...proforma,
      id: `inv-conv-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
      number: newNumber,
      invoiceType: "doit",
      originalInvoiceRef: proforma.number,
      proformaValidityDays: undefined,
      issueDate: todayStr,
      dueDate: dueStr,
      status: "envoyee",
      paidAmount: 0,
      items: (proforma.items || []).map((it, idx) => ({
        ...it,
        id: `item-conv-${Date.now()}-${idx}`,
      })),
    };

    await handleSaveInvoice(converted, { navigateTo: "invoice-detail" });
    setActionDialog({
      isOpen: true,
      title: "Proforma convertie en facture",
      badgeText: newNumber,
      message: `Le devis ${proforma.number} a été converti en facture de Doit officielle (${newNumber}).`,
      icon: "check",
    });
  };

  // Gestion Clients (Optimiste + Cache local + Synchro Supabase)
  const handleAddClient = async (newClient: Client) => {
    if (!authUser) return;
    const nextClients = [newClient, ...clients];
    setClients(nextClients);
    writeCachedClients(authUser.id, nextClients, authUser.email);
    setActionDialog({
      isOpen: true,
      title: t.dialogClientAddedTitle || "Client enregistré",
      message: `${newClient.name} — ${t.dialogClientAddedDesc || "Le client a bien été ajouté à votre répertoire."}`,
      icon: "check",
    });
    void upsertClient(newClient, {
      userId: authUser.id,
      companyId: activeCompany.id,
    });
  };

  const handleUpdateClient = async (updatedClient: Client) => {
    if (!authUser) return;
    const nextClients = clients.map((c) =>
      c.id === updatedClient.id ? updatedClient : c
    );
    setClients(nextClients);
    writeCachedClients(authUser.id, nextClients, authUser.email);
    setActionDialog({
      isOpen: true,
      title: t.dialogClientUpdatedTitle || "Client mis à jour",
      message: `${updatedClient.name} — ${t.dialogClientUpdatedDesc || "Les informations du client ont bien été enregistrées."}`,
      icon: "check",
    });
    void upsertClient(updatedClient, {
      userId: authUser.id,
      companyId: activeCompany.id,
    });
  };

  const handleDeleteClient = async (id: string) => {
    if (!authUser) return;
    const cl = clients.find((c) => c.id === id);
    const nextClients = clients.filter((c) => c.id !== id);
    setClients(nextClients);
    writeCachedClients(authUser.id, nextClients, authUser.email);

    // Suppression en cascade de TOUTES les factures rattachées à ce client
    let deletedCount = 0;
    if (cl?.name) {
      const normalizedClientName = cl.name.trim().toLowerCase();
      const invoicesToDelete = invoices.filter(
        (inv) => (inv.clientName || "").trim().toLowerCase() === normalizedClientName
      );
      if (invoicesToDelete.length > 0) {
        deletedCount = invoicesToDelete.length;
        const idsToDelete = new Set(invoicesToDelete.map((i) => i.id));
        idsToDelete.forEach((invId) => deletedInvoiceIdsRef.current.add(invId));
        try {
          window.localStorage.setItem(
            `izifacture_deleted_invoices_${authUser.id}`,
            JSON.stringify(Array.from(deletedInvoiceIdsRef.current).slice(-200))
          );
        } catch {}

        const remainingInvoices = invoices.filter((inv) => !idsToDelete.has(inv.id));
        setInvoices(remainingInvoices);
        writeCachedInvoices(authUser.id, remainingInvoices, authUser.email);

        if (selectedInvoice && idsToDelete.has(selectedInvoice.id)) {
          setSelectedInvoice(remainingInvoices[0] || null);
        }
        if (editingInvoice && idsToDelete.has(editingInvoice.id)) {
          setEditingInvoice(null);
        }

        // Supprimer chaque facture associée en base Supabase
        void Promise.allSettled(
          invoicesToDelete.map((inv) => removeInvoiceFromDb(inv.id, authUser.id))
        );
      }
    }

    recordTeamActivity(activeCompany.id, {
      memberId: authUser.id,
      memberName:
        customDisplayName.trim() ||
        activeCompany.signatory ||
        authUser.email?.split("@")[0] ||
        "Titulaire du compte",
      memberRole: "Chef d'entreprise",
      action: "Client supprimé",
      detail:
        deletedCount > 0
          ? `${cl?.name || "Client"} (+ ${deletedCount} facture${deletedCount > 1 ? "s" : ""} supprimée${deletedCount > 1 ? "s" : ""})`
          : cl?.name || "Client",
      type: "security",
    });

    setActionDialog({
      isOpen: true,
      title: t.dialogClientDeletedTitle || "Client supprimé",
      message:
        deletedCount > 0
          ? `${cl?.name || ""} — Fiche client et ${deletedCount} facture${deletedCount > 1 ? "s" : ""} associée${deletedCount > 1 ? "s" : ""} supprimées.`
          : `${cl?.name || ""} — ${t.dialogClientDeletedDesc || "La fiche client a bien été supprimée."}`,
      icon: "check",
    });
    void removeClientFromDb(id, authUser.id);
  };

  const handleCreateInvoiceForClient = (client: Client) => {
    setEditingInvoice(null);
    setPreselectedClientId(client.id);
    handleTabChange("create-invoice");
  };

  // Sauvegarde Paramètres Entreprise (Supabase + Cache local immédiat)
  const handleSaveCompany = async (updated: CompanyProfile) => {
    if (!authUser) return;
    const normalized: CompanyProfile = {
      ...updated,
      stampUrl: undefined,
      bankAccount: undefined,
      showStamp: false,
      showStampOnInvoice: false,
      showBankDetailsOnInvoice: false,
      showLegalMentionsOnInvoice: true,
      invoiceTemplateId:
        updated.invoiceTemplateId &&
          ["tpl-1", "tpl-2", "tpl-3", "tpl-4"].includes(updated.invoiceTemplateId)
          ? updated.invoiceTemplateId
          : "tpl-1",
      profileConfigured: true,
    };
    const exists = companies.some((c) => c.id === normalized.id);
    setCompanies(
      exists
        ? companies.map((c) => (c.id === normalized.id ? normalized : c))
        : [...companies, normalized]
    );
    setActiveCompany(normalized);
    writeLocalCompanyProfile(authUser.id, normalized, authUser.email);
    setInvoices((prev) => {
      const updatedInvs = prev.map((inv) => ({
        ...inv,
        company: normalized,
        companyName: normalized.name,
        templateId: normalized.invoiceTemplateId || inv.templateId,
      }));
      writeCachedInvoices(authUser.id, updatedInvs, authUser.email);
      return updatedInvs;
    });
    setSelectedInvoice((prev) =>
      prev
        ? {
          ...prev,
          company: normalized,
          companyName: normalized.name,
          templateId: normalized.invoiceTemplateId || prev.templateId,
        }
        : prev
    );
    void upsertCompany(normalized, authUser.id);
  };

  // Vérifie si l'utilisateur a déjà configuré ses informations dans Paramètres
  const isCompanyConfigured = useMemo(() => {
    if (activeCompany.profileConfigured) return true;
    const hasCustomName =
      Boolean(activeCompany.name?.trim()) &&
      activeCompany.name.trim().toLowerCase() !== "mon entreprise";
    const hasKeyInfo = Boolean(
      activeCompany.address?.trim() ||
      activeCompany.phone?.trim() ||
      activeCompany.nif?.trim() ||
      activeCompany.rccm?.trim() ||
      activeCompany.logoUrl
    );
    return hasCustomName && hasKeyInfo;
  }, [activeCompany]);

  // Synchroniser le nom personnalisé sauvegardé localement dès que l'utilisateur connecté change
  // (TOUJOURS placé AVANT les `return` conditionnels pour respecter la Règle des Hooks React)
  useEffect(() => {
    const em = (authUser?.email || "").trim().toLowerCase();
    if (!em || typeof window === "undefined") return;
    try {
      const savedName = window.localStorage.getItem(`izifacture_user_fullname_${em}`) || "";
      if (savedName.trim()) {
        setCustomDisplayName(savedName.trim());
      }
    } catch { }
  }, [authUser?.email]);

  // Écran de vérification initiale de session (sécurisé avec styles inline + classes Tailwind)
  if (isAuthChecking) {
    return (
      <div
        style={{
          minHeight: "100vh",
          backgroundColor: "#111522",
          color: "#ffffff",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          padding: "24px",
          fontFamily: "'DM Sans', 'Plus Jakarta Sans', system-ui, sans-serif",
        }}
        className="min-h-screen bg-[#111522] flex items-center justify-center p-6"
      >
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "14px" }}>
          <div
            style={{
              backgroundColor: "#ffffff",
              borderRadius: "18px",
              padding: "12px 20px",
              boxShadow: "0 14px 36px rgba(0,0,0,0.4)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
            className="bg-white rounded-2xl px-5 py-3 shadow-2xl border border-white/20 animate-pulse"
          >
            <img
              src="/logo-amomd.png"
              alt="AMOMD Facture"
              style={{ height: "54px", width: "auto", objectFit: "contain" }}
              className="h-12 sm:h-14 w-auto object-contain"
            />
          </div>
          <p
            style={{
              fontSize: "12px",
              fontWeight: 700,
              color: "#c4c7d1",
              letterSpacing: "0.05em",
              margin: 0,
            }}
            className="text-xs font-bold text-[#c4c7d1] tracking-wide"
          >
            Chargement d&apos;AMOMD FACTURE...
          </p>
        </div>
      </div>
    );
  }

  // Utilisateur non connecté -> Page d'accueil publique puis Se connecter / Créer un compte
  if (!authUser) {
    if (publicView === "landing") {
      return (
        <LandingPage
          onLogin={() => setPublicView("login")}
          onGetStarted={() => setPublicView("signup")}
        />
      );
    }
    return (
      <AuthPage
        initialMode={publicView === "signup" ? "signup" : "login"}
        onBack={() => setPublicView("landing")}
        onAuthenticated={(user) => {
          if (user) {
            setWorkspaceReady(false);
            setAuthUser(user);
            setAuthSyncVersion((v) => v + 1);
          }
          setPublicView("landing");
        }}
      />
    );
  }

  // Résolution intelligente du nom du propriétaire du compte (JAMAIS l'email brut ni "vous" !)
  const cleanEmailKey = (authUser.email || "").trim().toLowerCase();
  const emailHandle = cleanEmailKey.split("@")[0] || "";
  const metaFullName =
    typeof authUser.user_metadata?.full_name === "string"
      ? authUser.user_metadata.full_name.trim()
      : typeof authUser.user_metadata?.name === "string"
        ? authUser.user_metadata.name.trim()
        : typeof authUser.user_metadata?.display_name === "string"
          ? authUser.user_metadata.display_name.trim()
          : "";
  const isMetaRealName = Boolean(
    metaFullName &&
    metaFullName.toLowerCase() !== emailHandle &&
    !metaFullName.includes("@")
  );
  const signatoryName = (() => {
    const sig = (activeCompany.signatory || "").trim();
    if (
      !sig ||
      /^(pour\s+la|pour\s+le|la\s+direction|le\s+g[ée]rant|le\s+directeur|direction)/i.test(sig)
    ) {
      return "";
    }
    return sig;
  })();

  const companyDisplayName =
    activeCompany.name && activeCompany.name.trim() && activeCompany.name.trim() !== "Mon Entreprise"
      ? activeCompany.name.trim()
      : "";

  const resolvedRealName =
    customDisplayName.trim() ||
    (isMetaRealName ? metaFullName : "") ||
    signatoryName;

  const ownerDisplayName =
    resolvedRealName ||
    companyDisplayName ||
    "Propriétaire";

  const userFullName = ownerDisplayName;
  const firstName = ownerDisplayName.split(/\s+/).slice(0, 3).join(" ");

  const handleSaveDisplayName = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = displayNameDraft.trim();
    if (!cleaned) {
      setIsEditingDisplayName(false);
      return;
    }
    setCustomDisplayName(cleaned);
    setIsEditingDisplayName(false);
    if (typeof window !== "undefined" && cleanEmailKey) {
      try {
        window.localStorage.setItem(`izifacture_user_fullname_${cleanEmailKey}`, cleaned);
      } catch { }
    }
    try {
      await supabase.auth.updateUser({ data: { full_name: cleaned } });
    } catch { }
  };

  const DATE_FILTER_LABELS: Record<string, string> = {
    all: "Filtrer par date",
    today: "Aujourd'hui",
    month: "Ce mois",
    quarter: "Ce trimestre",
    year: "Cette année",
    day: "Jour précis",
  };



  // Calculs comptables stricts OHADA :
  // - Proforma = devis (exclu du CA, encaissé, en attente et en retard)
  // - Avoir = crédit/déduction (soustrait du Total Facturé, jamais compté en créance positive)
  const accountingInvoices = filteredInvoicesByDate.filter(
    (inv) => inv.invoiceType !== "proforma"
  );
  const debitInvoices = accountingInvoices.filter((inv) => inv.invoiceType !== "avoir");
  const creditNotes = accountingInvoices.filter((inv) => inv.invoiceType === "avoir");
  const totalCreditNotesAmount = creditNotes.reduce(
    (sum, inv) => sum + (inv.netToPay || inv.totalTTC || 0),
    0
  );
  const totalBilledAmount = Math.max(
    0,
    debitInvoices.reduce((sum, inv) => sum + (inv.netToPay || inv.totalTTC || 0), 0) -
      totalCreditNotesAmount
  );
  const totalPaidAmount = debitInvoices
    .filter((inv) => inv.status === "payee")
    .reduce((sum, inv) => sum + (inv.netToPay ?? inv.totalTTC ?? 0), 0);
  const pendingAmount = debitInvoices
    .filter((inv) => inv.status === "envoyee")
    .reduce((sum, inv) => sum + (inv.netToPay || inv.totalTTC || 0), 0);
  const overdueAmount = debitInvoices
    .filter((inv) => inv.status === "en_retard")
    .reduce((sum, inv) => sum + (inv.netToPay || inv.totalTTC || 0), 0);

  const paidCount = debitInvoices.filter((i) => i.status === "payee").length;
  const pendingCount = debitInvoices.filter((i) => i.status === "envoyee").length;
  const overdueCount = debitInvoices.filter((i) => i.status === "en_retard").length;
  const recoveryRatePct =
    totalBilledAmount > 0
      ? Math.round((totalPaidAmount / totalBilledAmount) * 100)
      : 0;

  const recentInvoices = invoices.slice(0, 5);

  const formatDisplayDateFR = (dateStr: string): string => {
    if (!dateStr) return "";
    try {
      const parts = dateStr.slice(0, 10).split("-");
      if (parts.length !== 3) return dateStr;
      const [y, m, d] = parts.map(Number);
      if (!y || !m || !d) return dateStr;
      const day = String(d).padStart(2, "0");
      const months = [
        "janvier", "février", "mars", "avril", "mai", "juin",
        "juillet", "août", "septembre", "octobre", "novembre", "décembre"
      ];
      return `${day} ${months[m - 1] || ""} ${y}`;
    } catch {
      return dateStr;
    }
  };

  const hasDateRangeFilter = Boolean(dateFilterStart || dateFilterEnd);
  const displayInvoices = hasDateRangeFilter ? filteredInvoicesByDate : recentInvoices;

  const getHeaderTitle = () => {
    switch (currentTab) {
      case "dashboard":
        return t.dashboard || "Tableau de bord";
      case "invoices":
        return t.invoices || "Factures";
      case "create-invoice":
        return editingInvoice
          ? `${t.editInvoice || "Modifier"} ${editingInvoice.number}`
          : t.createInvoice || "Nouvelle facture";
      case "invoice-detail":
        return t.invoiceDetailsTitle || "Détail Facture";
      case "clients":
        return t.clientsDirectory || "Clients";
      case "products":
        return t.products || "Catalogue";
      case "payments":
        return t.payments || "Paiements";
      case "settings":
        return t.settings || "Paramètres";
      default:
        return t.dashboard || "Tableau de bord";
    }
  };

  return (
    <div className="min-h-screen bg-[#f8f7f3] text-[#111522] flex flex-col lg:flex-row font-sans print:min-h-0 print:bg-white print:block w-full max-w-full overflow-x-hidden">
      {/* Notification discrète en haut au centre (ne chevauche jamais le bouton Assistant IA) */}
      {toastMessage && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[99990] max-w-[92vw] bg-white text-[#181B2C] px-4 py-2.5 rounded-full shadow-[0_12px_32px_rgba(15,23,42,0.14)] flex items-center gap-2.5 border border-slate-200/90 animate-dialog-card no-print">
          <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />
          <span className="text-xs font-semibold font-sans truncate">{toastMessage}</span>
        </div>
      )}

      {/* Dialogue de confirmation épuré (statut, clients, suppressions — 100% multilingue) */}
      <SuccessDialog
        isOpen={actionDialog.isOpen}
        title={actionDialog.title}
        message={actionDialog.message}
        badgeText={actionDialog.badgeText}
        icon={actionDialog.icon || "check"}
        onClose={() => setActionDialog((prev) => ({ ...prev, isOpen: false }))}
      />

      {/* Navigation latérale */}
      <div className="no-print">
        <Sidebar
          currentTab={currentTab}
          setCurrentTab={handleTabChange}
          mobileOpen={mobileOpen}
          setMobileOpen={setMobileOpen}
          onOpenNewInvoice={handleOpenNewInvoice}
          invoicesCount={invoices.length}
          clientsCount={clients.length}
          userName={userFullName}
          userEmail={authUser.email || ""}
          onLogout={handleLogout}
        />
      </div>

      {/* Conteneur principal lumineux */}
      <div className="flex-1 lg:pl-60 xl:pl-64 flex flex-col min-w-0 max-w-full w-full overflow-x-hidden print:pl-0 print:m-0 print:w-full print:block">
        <div className="no-print w-full max-w-full">
          <Header
            onToggleMobile={() => setMobileOpen(true)}
            onOpenNewInvoice={handleOpenNewInvoice}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
            onSearchSubmit={(q) => setSearchQuery(q)}
            title={getHeaderTitle()}
            subtitle={
              activeCompany.name && activeCompany.name !== "Mon Entreprise"
                ? activeCompany.name
                : undefined
            }
            invoices={invoices}
            clients={clients}
            onSelectInvoice={handleSelectInvoice}
            onSelectClient={(cl) => {
              handleTabChange("clients");
              showToast(`Fiche client : ${cl.name}`);
            }}
          />
        </div>

        <main className="flex-1 p-3 sm:p-6 lg:p-8 pb-32 lg:pb-12 max-w-7xl w-full min-w-0 mx-auto space-y-6 print:p-0 print:m-0 print:max-w-none print:w-full box-border">
          {/* ========================================================= */}
          {/* 1. TABLEAU DE BORD LUMINEUX & AÉRÉ                        */}
          {/* ========================================================= */}
          {currentTab === "dashboard" && (!workspaceReady || (isDbLoading && invoices.length === 0 && clients.length === 0) ? (
            <DashboardSkeleton />
          ) : (
            <div className="space-y-6 animate-fade-in">
              {/* Message d'accueil lumineux + Recherche mobile & Sélecteur de date compact */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  {isEditingDisplayName ? (
                    <form
                      onSubmit={handleSaveDisplayName}
                      className="flex items-center gap-2 flex-wrap"
                    >
                      <input
                        type="text"
                        autoFocus
                        value={displayNameDraft}
                        onChange={(e) => setDisplayNameDraft(e.target.value)}
                        placeholder="Votre prénom et nom (ex : Aïchatou)"
                        className="px-3 py-1.5 bg-white border border-[#181B2C] rounded-xl text-sm font-semibold text-[#111522] focus:outline-none w-56 sm:w-64"
                      />
                      <button
                        type="submit"
                        className="px-3 py-1.5 rounded-xl bg-[#181B2C] text-white text-xs font-semibold cursor-pointer"
                      >
                        Valider
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingDisplayName(false)}
                        className="px-2.5 py-1.5 rounded-xl text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Annuler
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-center gap-2 flex-wrap">
                      <h1 className="font-serif text-2xl sm:text-3xl font-medium text-[#111522] tracking-tight">
                        {t.greetingHello || "Bonjour"}, {firstName}
                      </h1>
                      <button
                        type="button"
                        onClick={() => {
                          setDisplayNameDraft(resolvedRealName || ownerDisplayName);
                          setIsEditingDisplayName(true);
                        }}
                        title={t.addNameBtn || "Modifier le nom du propriétaire"}
                        aria-label={t.addNameBtn || "Modifier le nom du propriétaire"}
                        className="w-7 h-7 rounded-full text-slate-400 hover:text-[#111522] hover:bg-white border border-transparent hover:border-slate-200 flex items-center justify-center transition cursor-pointer"
                      >
                        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                          <path d="M12 20h9" />
                          <path d="M16.5 3.5a2.121 2.121 0 113 3L7 19l-4 1 1-4L16.5 3.5z" />
                        </svg>
                      </button>
                    </div>
                  )}
                  <p className="text-xs sm:text-sm text-[#5f6571] mt-1 flex items-center gap-2 flex-wrap">
                    <span>
                      {t.dashboardRealtimeSubtitle || "Suivez vos factures, encaissements et clients en temps réel."}
                    </span>
                    {(isDbLoading || isSyncing) && (
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#332900] bg-[#fff0a6] px-2.5 py-0.5 rounded-full border border-[#ffe36a]">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#111522] animate-ping" />
                        ...
                      </span>
                    )}
                  </p>
                </div>

                {/* Barre mobile : Recherche (flex-1) + Filtre Date compact côte à côte */}
                <div className="flex items-center gap-2 w-full md:w-auto">
                  <div className="relative flex-1 min-w-0 md:hidden">
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-[#5f6571]">
                      <IconSearch className="w-4 h-4" />
                    </div>
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder={t.searchPlaceholder || "Facture, client, montant..."}
                      className="w-full pl-9 pr-8 py-2 text-xs bg-white text-[#111522] placeholder-[#697080] font-medium rounded-xl border border-[#e4e2d9] focus:border-[#111522] focus:outline-none focus:ring-2 focus:ring-[#ffdc45]/40 transition"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery("")}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#5f6571] hover:text-[#111522]"
                        aria-label="Effacer la recherche"
                      >
                        <IconClose className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  {/* Sélecteur de période compact */}
                  <DateRangePicker
                    startDate={dateFilterStart}
                    endDate={dateFilterEnd}
                    onChange={(start, end) => {
                      setDateFilterStart(start);
                      setDateFilterEnd(end);
                      if (!start && !end) {
                        setSelectedDateRange("all");
                      } else if (start === end) {
                        setSelectedDateRange("day");
                      } else {
                        setSelectedDateRange("custom");
                      }
                    }}
                    onClear={() => {
                      setDateFilterStart("");
                      setDateFilterEnd("");
                      setSelectedDateRange("all");
                    }}
                    invoices={invoices}
                  />
                </div>
              </div>

              {/* ── BANNIÈRE DE RECHERCHE & RAPPROCHEMENT INTELLIGENT DU DASHBOARD (100% MULTILINGUE) ── */}
              {searchQuery.trim() && (
                <div className="p-4 sm:p-5 rounded-3xl bg-[#111522] text-white shadow-xl shadow-[#111522]/25 border border-white/10 space-y-4 animate-in fade-in duration-200">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-[#ffdc45]/15 text-[#ffdc45] border border-[#ffdc45]/30">
                        {t.searchDashboardBadge || "Recherche"}
                      </span>
                      <span className="text-xs sm:text-sm font-bold text-white">
                        {t.resultsFor || "Résultats pour"} &laquo; <strong className="text-[#ffdc45] font-mono">{localizeDigits(searchQuery, lang)}</strong> &raquo;
                      </span>
                      {dashboardSearchAmount && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-extrabold bg-[#191f30] text-[#ffdc45] border border-white/10">
                          {t.targetAmountLabel || "Montant cible :"} {formatMoneyLang(dashboardSearchAmount, lang)}
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      className="px-3 py-1.5 rounded-xl bg-[#191f30] hover:bg-[#1b253d] text-[#c4c7d1] hover:text-white text-xs font-bold transition active:scale-95 border border-white/10 self-start sm:self-auto cursor-pointer"
                    >
                      ✕ {t.clearSearchBtn || "Effacer la recherche"}
                    </button>
                  </div>

                  {/* CAS 1 : Regroupement intelligent de 2, 3, ..., N factures trouvé */}
                  {dashboardCombinations.length > 0 && dashboardSearchAmount ? (
                    <div className="space-y-3">
                      <div className="p-3.5 bg-[#191f30] rounded-2xl border border-[#ffdc45]/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="text-xs text-[#e5e6ea] leading-relaxed">
                          <strong className="text-[#ffdc45] text-sm block font-extrabold">
                            ⚡ {t.smartComboFoundTitle || "Regroupement intelligent trouvé :"}
                          </strong>
                          <span>
                            {dashboardMatchingInvoices.length === 0
                              ? (t.smartComboExactDesc || "Ces factures cumulées font exactement la somme de :")
                              : (t.smartComboAlsoDesc || "Ces factures combinées totalisent également :")}
                          </span>
                        </div>
                        <span className="font-mono text-sm sm:text-base font-black text-[#ffdc45] shrink-0">
                          = {formatMoneyLang(dashboardSearchAmount, lang)}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {dashboardCombinations.map((combo, idx) => {
                          const comboBadge =
                            combo.labelKey === "all"
                              ? (t.allInvoicesComboLabel || "Toutes les factures réunies")
                              : combo.labelKey === "paid"
                                ? (t.kpiTotalPaid || "Total Encaissé")
                                : combo.labelKey === "pending"
                                  ? (t.kpiPending || "Factures en Attente")
                                  : combo.labelKey === "closest"
                                    ? (t.closestMatchLabel || "Regroupement le plus proche")
                                    : combo.label;

                          return (
                            <div
                              key={idx}
                              className="p-3.5 rounded-2xl bg-[#141a2b] border border-white/10 space-y-2.5"
                            >
                              <div className="flex items-center justify-between text-xs font-bold flex-wrap gap-2">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[#ffdc45] font-extrabold">
                                    {t.proposalLabel || "Proposition"} {localizeDigits(idx + 1, lang)}
                                  </span>
                                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-[#d0d3dc] font-bold">
                                    {localizeDigits(combo.invoices.length, lang)} {t.groupedInvoicesLabel || "factures regroupées"}
                                  </span>
                                  {comboBadge && (
                                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-[#ffdc45]/20 text-[#ffdc45] border border-[#ffdc45]/30 font-bold">
                                      {comboBadge}
                                    </span>
                                  )}
                                </div>
                                <div className="text-right">
                                  <span className="font-mono font-black text-white text-xs">
                                    {combo.isApproximate ? "≈ " : "= "} {formatMoneyLang(combo.total, lang)}
                                  </span>
                                  {combo.isApproximate && combo.difference !== undefined && combo.difference > 0 && (
                                    <span className="text-[10px] text-[#ffe879] block font-normal">
                                      ({t.differenceLabel || "Écart :"} {formatMoneyLang(combo.difference, lang)})
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="space-y-2">
                                {combo.invoices.map((inv, invIdx) => {
                                  const statusLabel =
                                    inv.status === "payee"
                                      ? (t.statusPaid || "Payée")
                                      : inv.status === "envoyee"
                                        ? (t.statusSent || "Envoyée")
                                        : inv.status === "en_retard"
                                          ? (t.statusOverdue || "En retard")
                                          : (t.statusDraft || "Brouillon");
                                  return (
                                    <div key={inv.id} className="space-y-1">
                                      {invIdx > 0 && (
                                        <div className="flex items-center justify-center my-0.5">
                                          <span className="w-5 h-5 rounded-full bg-white/10 text-[#ffdc45] text-xs font-bold flex items-center justify-center">
                                            +
                                          </span>
                                        </div>
                                      )}
                                      <div
                                        onClick={() => handleSelectInvoice(inv)}
                                        className="flex items-center justify-between p-2.5 rounded-xl bg-[#0c111d] hover:bg-[#191f30] border border-white/10 hover:border-[#ffdc45]/60 cursor-pointer transition text-xs group"
                                      >
                                        <div className="min-w-0 pr-2">
                                          <div className="flex items-center gap-1.5">
                                            <span className="font-mono font-bold text-[#ffdc45] group-hover:underline">
                                              {localizeDigits(inv.number, lang)}
                                            </span>
                                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-white/10 text-[#c4c7d1]">
                                              {statusLabel}
                                            </span>
                                          </div>
                                          <span className="text-[#d0d3dc] text-[11px] truncate block mt-0.5">
                                            {inv.clientName}
                                          </span>
                                        </div>
                                        <span className="font-mono font-extrabold text-white text-xs shrink-0">
                                          {formatMoneyLang(inv.netToPay ?? inv.totalTTC ?? 0, lang)}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>

                              <div className="pt-1 flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleTabChange("invoices")}
                                  className="w-full py-2 px-3 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-xs font-extrabold transition active:scale-95 flex items-center justify-center gap-1 cursor-pointer"
                                >
                                  <span>{t.seeInvoicesInListBtn || "Voir ces factures dans la liste"}</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ) : dashboardMatchingInvoices.length > 0 || dashboardMatchingClients.length > 0 ? (
                    <div className="space-y-3">
                      {dashboardMatchingInvoices.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs text-[#d0d3dc] font-bold">
                            {localizeDigits(dashboardMatchingInvoices.length, lang)} {t.invoicesFoundLabel || "facture(s) trouvée(s) :"}
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                            {dashboardMatchingInvoices.map((inv) => (
                              <div
                                key={inv.id}
                                onClick={() => handleSelectInvoice(inv)}
                                className="p-3 rounded-2xl bg-[#191f30] hover:bg-[#1b253d] border border-white/10 hover:border-[#ffdc45]/60 cursor-pointer transition flex items-center justify-between text-xs"
                              >
                                <div className="min-w-0 pr-2">
                                  <span className="font-mono font-bold text-[#ffdc45] block">{localizeDigits(inv.number, lang)}</span>
                                  <span className="text-[#d0d3dc] text-[11px] truncate block">{inv.clientName}</span>
                                </div>
                                <span className="font-mono font-bold text-white shrink-0">
                                  {formatMoneyLang(inv.netToPay ?? inv.totalTTC ?? 0, lang)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {dashboardMatchingClients.length > 0 && (
                        <div className="space-y-2">
                          <p className="text-xs text-[#d0d3dc] font-bold">
                            {localizeDigits(dashboardMatchingClients.length, lang)} {t.clientsFoundLabel || "client(s) trouvé(s) :"}
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                            {dashboardMatchingClients.map((cl) => (
                              <div
                                key={cl.id}
                                onClick={() => handleTabChange("clients")}
                                className="p-3 rounded-2xl bg-[#191f30] hover:bg-[#1b253d] border border-white/10 hover:border-[#ffdc45]/60 cursor-pointer transition flex items-center justify-between text-xs"
                              >
                                <div className="min-w-0 pr-2">
                                  <span className="font-bold text-white block truncate">{cl.name}</span>
                                  <span className="text-[#c4c7d1] text-[11px] truncate block">
                                    {[cl.city, cl.phone].filter(Boolean).join(" · ") || cl.email || t.clientNameCol || "Client"}
                                  </span>
                                </div>
                                <span className="font-mono font-bold text-[#ffdc45] shrink-0">
                                  {formatMoneyLang(cl.totalBilled || 0, lang)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    /* CAS 3 : Aucun résultat */
                    <div className="p-4 bg-[#141a2b] rounded-2xl border border-white/10 text-center text-xs text-[#a2a8b5] space-y-1">
                      <p>
                        {t.noMatchForQuery || "Aucune facture ni aucun client ne correspond à"}{" "}
                        {dashboardSearchAmount ? formatMoneyLang(dashboardSearchAmount, lang) : `« ${searchQuery} »`}.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* 4 Cartes KPIs avec inversion Noir Obsidienne au clic */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
                <StatCard
                  type="paid"
                  title={t.kpiTotalPaid || "Total Encaissé"}
                  amount={totalPaidAmount}
                  variation={`${paidCount}`}
                  isPositive={true}
                  subtext={t.onSelectedPeriod || "Sur la période sélectionnée"}
                  count={paidCount}
                  isSelected={selectedKpi === "paid"}
                  onClick={() => setSelectedKpi("paid")}
                />
                <StatCard
                  type="pending"
                  title={t.kpiPending || "Factures en Attente"}
                  amount={pendingAmount}
                  variation={`${pendingCount}`}
                  isPositive={true}
                  subtext={`${localizeDigits(pendingCount, lang)} ${t.sentInvoicesSub || "facture(s) envoyée(s)"}`}
                  count={pendingCount}
                  isSelected={selectedKpi === "pending"}
                  onClick={() => setSelectedKpi("pending")}
                />
                <StatCard
                  type="overdue"
                  title={t.kpiOverdue || "En Retard"}
                  amount={overdueAmount}
                  variation={`${overdueCount}`}
                  isPositive={overdueAmount === 0}
                  subtext={`${localizeDigits(overdueCount, lang)} ${t.overdueInvoicesSub || "facture(s) en retard"}`}
                  count={overdueCount}
                  isSelected={selectedKpi === "overdue"}
                  onClick={() => setSelectedKpi("overdue")}
                />
                <StatCard
                  type="clients"
                  title={t.totalClients || "Total Clients"}
                  amount={clients.length}
                  unit=""
                  variation={`${clients.length}`}
                  isPositive={true}
                  subtext={`${localizeDigits(clients.length, lang)} ${t.clientsRegisteredSub || "clients enregistrés"}`}
                  isSelected={selectedKpi === "clients"}
                  onClick={() => setSelectedKpi("clients")}
                />
              </div>

              {/* Section Factures Récentes claire et lumineuse */}
              <div className="bg-white rounded-3xl border border-[#e8e7e2] shadow-[0_12px_32px_rgba(17,21,34,0.05)] overflow-hidden">
                <div className="px-5 sm:px-7 py-5 border-b border-[#edece6] flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-lg sm:text-xl font-medium text-[#111522] tracking-tight flex items-center gap-2">
                      <span>{t.recentInvoicesTitle || "Factures Récentes"}</span>
                    </h2>
                    <p className="text-xs text-[#697080] mt-0.5">
                      {dateFilterStart && dateFilterEnd
                        ? `${localizeDigits(displayInvoices.length, lang)} · ${localizeDigits(formatDisplayDateFR(dateFilterStart), lang)} → ${localizeDigits(formatDisplayDateFR(dateFilterEnd), lang)}`
                        : dateFilterStart
                          ? `${localizeDigits(displayInvoices.length, lang)} · ≥ ${localizeDigits(formatDisplayDateFR(dateFilterStart), lang)}`
                          : dateFilterEnd
                            ? `${localizeDigits(displayInvoices.length, lang)} · ≤ ${localizeDigits(formatDisplayDateFR(dateFilterEnd), lang)}`
                            : (t.recentInvoicesSubtitle || "Aperçu de vos 5 dernières factures générées.")}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleTabChange("invoices")}
                    className="px-3.5 py-2 rounded-full border border-[#e4e2d9] bg-[#f8f7f3] hover:bg-[#111522] hover:text-[#ffdc45] hover:border-[#111522] text-xs font-bold text-[#111522] transition active:scale-95 shrink-0 flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>{t.seeAllBtn || "Tout voir"} ↗</span>
                  </button>
                </div>

                {displayInvoices.length === 0 ? (
                  <div className="p-10 sm:p-12 text-center space-y-2.5">
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-[#fff0a6] flex items-center justify-center text-[#332900] text-lg">
                      📄
                    </div>
                    <p className="text-sm font-bold text-[#111522]">
                      {hasDateRangeFilter
                        ? (t.noInvoicesFound || "Aucune facture trouvée.")
                        : (t.noRecentInvoices || "Aucune facture récente.")}
                    </p>
                    <p className="text-xs text-[#697080] max-w-sm mx-auto">
                      {t.noRecentInvoicesDesc || "Vos 5 dernières factures générées apparaîtront automatiquement ici."}
                    </p>
                    <button
                      type="button"
                      onClick={handleOpenNewInvoice}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-xs font-bold shadow-[0_8px_20px_rgba(255,220,69,0.28)] transition active:scale-95 cursor-pointer mt-1"
                    >
                      <IconPlus className="w-3.5 h-3.5 text-[#111522]" />
                      <span>{t.createInvoice || "Créer une facture"}</span>
                    </button>
                  </div>
                ) : (
                  <RecentInvoicesList
                    invoices={displayInvoices}
                    activeCompany={activeCompany}
                    onSelectInvoice={handleSelectInvoice}
                    onEditInvoice={handleEditInvoice}
                    onUpdateStatus={handleUpdateStatus}
                    onDeleteInvoice={handleDeleteInvoice}
                    onConvertToInvoice={handleConvertProformaToInvoice}
                  />
                )}
              </div>

              {/* Graphique d'évolution du Chiffre d'Affaires */}
              <div className="w-full">
                <RevenueChart invoices={invoices} />
              </div>
            </div>
          ))}

          {/* ========================================================= */}
          {/* 2. LISTE DES FACTURES                                     */}
          {/* ========================================================= */}
          {currentTab === "invoices" && (!workspaceReady || (isDbLoading && invoices.length === 0) ? (
            <InvoicesListSkeleton />
          ) : (
            <InvoicesListPage
              invoices={invoices}
              onSelectInvoice={handleSelectInvoice}
              onOpenNewInvoice={handleOpenNewInvoice}
              onEditInvoice={handleEditInvoice}
              onDeleteInvoice={handleDeleteInvoice}
              onUpdateStatus={handleUpdateStatus}
              onConvertToInvoice={handleConvertProformaToInvoice}
              searchQuery={searchQuery}
              onClearSearch={() => setSearchQuery("")}
              onOpenAIAssistant={() => setIsAiAssistantOpen(true)}
              isCompanyConfigured={isCompanyConfigured}
              onGoToSettings={() => handleTabChange("settings")}
              activeCompany={activeCompany}
            />
          ))}

          {/* ========================================================= */}
          {/* 3. CRÉER / MODIFIER UNE FACTURE                           */}
          {/* ========================================================= */}
          {currentTab === "create-invoice" && (!workspaceReady ? (
            <CreateInvoiceSkeleton />
          ) : (
            <CreateInvoicePage
              clients={clients}
              companies={companies}
              existingInvoices={invoices}
              activeCompany={activeCompany}
              editingInvoice={editingInvoice}
              preselectedClientId={preselectedClientId}
              onSaveInvoice={handleSaveInvoice}
              isCompanyConfigured={isCompanyConfigured || isDbLoading}
              onGoToSettings={() => handleTabChange("settings")}
              onGoToClients={() => handleTabChange("clients")}
              onNavigateToInvoices={() => {
                setEditingInvoice(null);
                setPreselectedClientId(null);
                handleTabChange("invoices");
              }}
              onNavigateToDetail={(inv) => {
                setEditingInvoice(null);
                setPreselectedClientId(null);
                setSelectedInvoice(inv);
                handleTabChange("invoice-detail");
              }}
              onCancel={() => {
                setEditingInvoice(null);
                setPreselectedClientId(null);
                handleTabChange("invoices");
              }}
            />
          ))}

          {/* ========================================================= */}
          {/* 4. VUE DÉTAIL D'UNE FACTURE                               */}
          {/* ========================================================= */}
          {currentTab === "invoice-detail" && (!workspaceReady ? (
            <InvoiceDetailSkeleton />
          ) : selectedInvoice ? (
            <InvoiceDetailPage
              invoice={selectedInvoice}
              allInvoices={invoices}
              activeCompany={activeCompany}
              onSelectInvoice={(inv) => setSelectedInvoice(inv)}
              onBack={() => handleTabChange("invoices")}
              onEdit={handleEditInvoice}
              onDelete={handleDeleteInvoice}
              onUpdateStatus={handleUpdateStatus}
              onConvertToInvoice={handleConvertProformaToInvoice}
            />
          ) : null)}

          {/* ========================================================= */}
          {/* 5. ANNUAIRE CLIENTS COMPLET                               */}
          {/* ========================================================= */}
          {currentTab === "clients" && (!workspaceReady || (isDbLoading && clients.length === 0) ? (
            <ClientsListSkeleton />
          ) : (
            <ClientsPage
              clients={clients}
              onAddClient={handleAddClient}
              onUpdateClient={handleUpdateClient}
              onDeleteClient={handleDeleteClient}
              onCreateInvoiceForClient={handleCreateInvoiceForClient}
              globalSearchQuery={searchQuery}
            />
          ))}

          {/* ========================================================= */}
          {/* 6. PARAMÈTRES ENTREPRISE & RÉGIONAL                       */}
          {/* ========================================================= */}
          {currentTab === "settings" && (!workspaceReady ? (
            <SettingsSkeleton />
          ) : (
            <SettingsPage
              activeCompany={activeCompany}
              invoices={invoices}
              onSaveCompany={(updated) => {
                recordTeamActivity(activeCompany.id, {
                  memberId: authUser.id,
                  memberName:
                    customDisplayName.trim() ||
                    activeCompany.signatory ||
                    authUser.email?.split("@")[0] ||
                    "Titulaire du compte",
                  memberRole: "Chef d'entreprise",
                  action: "Paramètres modifiés",
                  detail: `Profil de ${updated.name || activeCompany.name} mis à jour`,
                  type: "settings",
                });
                void handleSaveCompany(updated);
              }}
              showToast={showToast}
              onCreateInvoiceWithTemplate={() => {
                setEditingInvoice(null);
                setPreselectedClientId(null);
                handleTabChange("create-invoice");
              }}
            />
          ))}
          {/* Déclencheur Flottant de l'Assistant IA (accessible de partout) */}
          <AIAssistantTrigger onClick={() => setIsAiAssistantOpen(true)} />

          {/* Modale interactive de l'Agent IA (Design épuré style Claude + dictée live + historique) */}
          <AIAssistantModal
            isOpen={isAiAssistantOpen}
            onClose={() => setIsAiAssistantOpen(false)}
            activeCompany={activeCompany}
            userDisplayName={ownerDisplayName}
            userKey={cleanEmailKey || authUser.id}
            clients={clients}
            invoices={invoices}
            onSaveGeneratedInvoice={(aiInvoice, newClient) => {
              if (newClient) {
                setClients((prev) => {
                  const exists = prev.some(
                    (c) => c.name.toLowerCase().trim() === newClient.name.toLowerCase().trim()
                  );
                  const next = exists ? prev : [newClient, ...prev];
                  writeCachedClients(authUser.id, next, authUser.email);
                  return next;
                });
                void upsertClient(newClient, {
                  userId: authUser.id,
                  companyId: activeCompany.id,
                });
              }
              void handleSaveInvoice(aiInvoice, { navigateTo: "stay" });
              setActionDialog({
                isOpen: true,
                title: t.dialogInvoiceSavedTitle || "Facture enregistrée",
                badgeText: localizeDigits(aiInvoice.number, lang),
                message: `${t.dialogInvoiceSavedDesc || "Votre facture a bien été enregistrée."} (${localizeDigits(aiInvoice.number, lang)} · ${aiInvoice.clientName})`,
                icon: "check",
              });
            }}
            onCreateClient={(newClient) => {
              void handleAddClient(newClient);
            }}
            onUpdateInvoiceStatus={(invoiceId, status) => {
              void handleUpdateStatus(invoiceId, status);
            }}
            onOpenInEditor={(aiInvoice, newClient) => {
              if (newClient) {
                setClients((prev) => {
                  const exists = prev.some(
                    (c) => c.name.toLowerCase().trim() === newClient.name.toLowerCase().trim()
                  );
                  const next = exists ? prev : [newClient, ...prev];
                  writeCachedClients(authUser.id, next, authUser.email);
                  return next;
                });
                void upsertClient(newClient, {
                  userId: authUser.id,
                  companyId: activeCompany.id,
                });
              }
              setEditingInvoice(aiInvoice);
              handleTabChange("create-invoice");
            }}
            onSelectInvoice={(aiInvoice) => {
              setSelectedInvoice(aiInvoice);
              handleTabChange("invoice-detail");
            }}
            onShareWhatsApp={(aiInvoice) => {
              setSelectedInvoice(aiInvoice);
              handleTabChange("invoice-detail");
            }}
          />

          {/* Confirmation de déconnexion sécurisée (100% multilingue) */}
          <ConfirmDialog
            isOpen={showLogoutConfirm}
            title={t.confirmLogoutTitle || "Se déconnecter"}
            message={t.confirmLogoutMsg || "Êtes-vous sûr de vouloir vous déconnecter de votre compte AMOMD FACTURE ?"}
            confirmLabel={t.logout || "Se déconnecter"}
            cancelLabel={t.cancel || "Annuler"}
            isDestructive={true}
            onConfirm={confirmLogout}
            onCancel={() => setShowLogoutConfirm(false)}
          />
          {/* Barre de navigation mobile-first (pouce unique < lg) */}
          <MobileBottomNav
            currentTab={currentTab}
            onSelectTab={handleTabChange}
            onCreateInvoice={handleOpenNewInvoice}
          />
        </main>
      </div>
    </div>
  );
}

const App: React.ComponentType<{
  initialTab?: string;
}> = function App(props) {
  const initialTab = props.initialTab || "dashboard";
  return (
    <LanguageProvider>
      <MainApp initialTab={initialTab} />
    </LanguageProvider>
  );
};

export default App as any;
