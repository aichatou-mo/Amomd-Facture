"use client";

import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Invoice,
  InvoiceItem,
  LineReduction,
  Client,
  PaymentMethodType,
  CompanyProfile,
  DEFAULT_COMPANY,
  InvoiceType,
} from "@/lib/mock-data";
import { formatFCFA, calculateTotals, computeLineTotals, generateSequentialInvoiceNumber } from "@/lib/money";
import {
  IconPlus,
  IconTrash,
  IconPrinter,
  IconDownload,
  IconCheck,
} from "./Icons";
import InvoiceLivePreview from "./InvoiceLivePreview";
import SuccessDialog from "./SuccessDialog";
import { downloadInvoicePdf } from "@/lib/invoice-pdf";
import { useTranslation, formatMoneyLang, localizeDigits } from "@/lib/i18n";
import { getCreateInvoiceLabels } from "@/lib/invoice-i18n";

export interface SaveInvoiceOptions {
  navigateTo?: "invoices" | "invoice-detail" | "stay";
}

interface CreateInvoicePageProps {
  clients: Client[];
  companies?: CompanyProfile[];
  existingInvoices?: Invoice[];
  activeCompany?: CompanyProfile;
  editingInvoice?: Invoice | null;
  preselectedClientId?: string | null;
  onSaveInvoice: (
    invoice: Invoice,
    options?: SaveInvoiceOptions
  ) => Promise<boolean> | void;
  onNavigateToInvoices?: () => void;
  onNavigateToDetail?: (invoice: Invoice) => void;
  onCancel: () => void;
  isCompanyConfigured?: boolean;
  onGoToSettings?: () => void;
  onGoToClients?: () => void;
}

function generateInvoiceNum(type: InvoiceType): string {
  const year = new Date().getFullYear();
  const suffix = String(Math.floor(Math.random() * 9000 + 1000));
  if (type === "avoir") return `AVOIR-${year}-${suffix}`;
  if (type === "proforma") return `PRO-${year}-${suffix}`;
  return `FAC-${year}-${suffix}`;
}

export default function CreateInvoicePage({
  clients,
  existingInvoices = [],
  activeCompany = DEFAULT_COMPANY,
  editingInvoice,
  preselectedClientId,
  onSaveInvoice,
  onNavigateToInvoices,
  onNavigateToDetail,
  onCancel,
  isCompanyConfigured = true,
  onGoToSettings,
  onGoToClients,
}: CreateInvoicePageProps) {
  const { t, lang } = useTranslation();
  const UI = getCreateInvoiceLabels(lang);
  const isEn = lang === "en";
  const [mounted, setMounted] = useState(false);
  const [bypassSetupGate, setBypassSetupGate] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, []);

  // Toujours utiliser le profil entreprise à jour depuis Paramètres
  const issuerCompany: CompanyProfile = activeCompany || editingInvoice?.company || DEFAULT_COMPANY;

  // Lecture du brouillon temporaire en cours (pour ne JAMAIS perdre la facture si l'utilisateur va dans Paramètres)
  const DRAFT_KEY = "amomd_invoice_draft_v1";
  const initialDraft = (() => {
    if (editingInvoice || typeof window === "undefined") return null;
    try {
      const raw = window.sessionStorage.getItem(DRAFT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  })();

  const clearDraft = () => {
    try {
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(DRAFT_KEY);
      }
    } catch {}
  };

  // Étape 1 : Choix vertical du type de facture -> 1 clic ouvre directement l'étape 2
  const [currentStep, setCurrentStep] = useState<"choose-type" | "fill-details">(() => {
    if (editingInvoice || preselectedClientId) return "fill-details";
    if (initialDraft?.currentStep === "fill-details") return "fill-details";
    return "choose-type";
  });

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }
  }, [currentStep]);

  const [invoiceType, setInvoiceType] = useState<InvoiceType>(() => {
    if (editingInvoice?.invoiceType) return editingInvoice.invoiceType;
    if (
      editingInvoice?.number?.startsWith("AVOIR") ||
      editingInvoice?.number?.startsWith("AV-")
    ) {
      return "avoir";
    }
    if (editingInvoice?.number?.startsWith("PRO-")) return "proforma";
    if (initialDraft?.invoiceType) return initialDraft.invoiceType;
    return "doit";
  });

  const [originalInvoiceRef, setOriginalInvoiceRef] = useState<string>(
    editingInvoice?.originalInvoiceRef || ""
  );
  const [avoirReason, setAvoirReason] = useState<string>(
    editingInvoice?.avoirReason || ""
  );
  const [proformaValidityDays, setProformaValidityDays] = useState<number>(
    editingInvoice?.proformaValidityDays || 30
  );

  // Sélection directe d'un client enregistré dans l'annuaire (pas de doublon avec la page Clients)
  const matchedExistingClient = editingInvoice
    ? clients.find(
        (c) => c.name.trim().toLowerCase() === editingInvoice.clientName.trim().toLowerCase()
      )
    : preselectedClientId
    ? clients.find((c) => c.id === preselectedClientId)
    : clients[0];

  const EDITING_CLIENT_ID = "__editing_client__";
  const [selectedClientId, setSelectedClientId] = useState<string>(() => {
    if (editingInvoice) {
      return matchedExistingClient?.id || EDITING_CLIENT_ID;
    }
    if (preselectedClientId) return preselectedClientId;
    if (initialDraft?.selectedClientId && clients.some((c) => c.id === initialDraft.selectedClientId)) {
      return initialDraft.selectedClientId;
    }
    return matchedExistingClient?.id || clients[0]?.id || "";
  });

  // Références pour fermeture au clic en dehors
  const deductionsRef = useRef<HTMLDivElement>(null);
  const orderRefsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (deductionsRef.current && !deductionsRef.current.contains(e.target as Node)) {
        setShowAdvancedDeductions(false);
      }
      if (orderRefsRef.current && !orderRefsRef.current.contains(e.target as Node)) {
        setShowOrderRefs(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
    };
  }, []);

  useEffect(() => {
    if (clients.length > 0 && !selectedClientId) {
      setSelectedClientId(preselectedClientId || clients[0].id);
    }
  }, [clients, preselectedClientId, selectedClientId]);

  const resolveStdTemplate = (tpl?: string) =>
    tpl && ["tpl-1", "tpl-2", "tpl-3", "tpl-4"].includes(tpl) ? tpl : "tpl-1";

  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(
    resolveStdTemplate(
      initialDraft?.selectedTemplateId ||
        editingInvoice?.templateId ||
        issuerCompany.invoiceTemplateId
    )
  );

  const todayStr = new Date().toISOString().split("T")[0];
  const defaultDue = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000)
    .toISOString()
    .split("T")[0];

  const [issueDate, setIssueDate] = useState<string>(
    editingInvoice ? editingInvoice.issueDate : initialDraft?.issueDate || todayStr
  );
  const [dueDate, setDueDate] = useState<string>(
    editingInvoice ? editingInvoice.dueDate : initialDraft?.dueDate || defaultDue
  );

  const [invoiceObject, setInvoiceObject] = useState<string>(
    editingInvoice?.object || initialDraft?.invoiceObject || ""
  );

  const [invoiceNumber, setInvoiceNumber] = useState<string>(() => {
    if (editingInvoice?.number) return editingInvoice.number;
    const savedNum = initialDraft?.invoiceNumber;
    // Si un ancien brouillon contenait un numéro aléatoire (4 chiffres) ou déjà utilisé, le remplacer par le numéro séquentiel officiel
    const isAlreadyUsed = Boolean(
      savedNum &&
        existingInvoices.some(
          (inv) => (inv.number || "").trim().toLowerCase() === savedNum.trim().toLowerCase()
        )
    );
    if (savedNum && !isAlreadyUsed && !/^(?:FAC|AV|AVOIR|PRO)-20\d{2}-\d{4}$/i.test(savedNum)) {
      return savedNum;
    }
    return generateSequentialInvoiceNumber(existingInvoices, "doit", todayStr);
  });

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethodType>(
    editingInvoice?.paymentMethod || initialDraft?.paymentMethod || "Au choix"
  );
  const [paymentDetail, setPaymentDetail] = useState<string>(
    editingInvoice?.paymentDetail || ""
  );

  // Remises commerciales en CASCADE (jamais additionnées : 1ère remise, 2ème remise, 3ème...)
  const [cascadeDiscountRates, setCascadeDiscountRates] = useState<number[]>(() => {
    if (editingInvoice?.cascadeDiscounts && editingInvoice.cascadeDiscounts.length > 0) {
      return editingInvoice.cascadeDiscounts.map((s) => s.rate);
    }
    if (editingInvoice) {
      const list: number[] = [];
      if ((editingInvoice.discountPercent ?? 0) > 0) list.push(editingInvoice.discountPercent!);
      if ((editingInvoice.secondDiscountPercent ?? 0) > 0) list.push(editingInvoice.secondDiscountPercent!);
      return list.length > 0 ? list : [0];
    }
    if (Array.isArray(initialDraft?.cascadeDiscountRates) && initialDraft.cascadeDiscountRates.length > 0) {
      return initialDraft.cascadeDiscountRates;
    }
    return [0];
  });

  // Sections optionnelles repliées par défaut pour garder un formulaire aéré et lumineux
  const [showAdvancedDeductions, setShowAdvancedDeductions] = useState<boolean>(() => {
    if (initialDraft?.showAdvancedDeductions) return true;
    if (!editingInvoice) return false;
    return (
      (editingInvoice.discountPercent ?? 0) > 0 ||
      (editingInvoice.secondDiscountPercent ?? 0) > 0 ||
      (editingInvoice.transportAmount ?? 0) > 0 ||
      (editingInvoice.escomptePercent ?? 0) > 0 ||
      (editingInvoice.advanceAmount ?? 0) > 0 ||
      (editingInvoice.precompteRate ?? 0) > 0 ||
      (editingInvoice.consignationAmount ?? 0) > 0
    );
  });

  const [showOrderRefs, setShowOrderRefs] = useState<boolean>(() => {
    if (!editingInvoice) return false;
    return Boolean(
      editingInvoice.poNumber ||
        editingInvoice.contractNumber ||
        editingInvoice.vendorNumber ||
        editingInvoice.ltiNumber
    );
  });

  const [poNumber, setPoNumber] = useState<string>(editingInvoice?.poNumber || "");
  const [contractNumber, setContractNumber] = useState<string>(
    editingInvoice?.contractNumber || ""
  );
  const [vendorNumber, setVendorNumber] = useState<string>(
    editingInvoice?.vendorNumber || ""
  );
  const [ltiNumber, setLtiNumber] = useState<string>(
    editingInvoice?.ltiNumber || ""
  );

  // TVA 100% variable (modifiable librement selon le taux applicable)
  const [taxRate, setTaxRate] = useState<number>(
    editingInvoice?.taxRate ?? initialDraft?.taxRate ?? issuerCompany.defaultTaxRate ?? 19
  );
  const [transportAmount, setTransportAmount] = useState<number>(
    editingInvoice?.transportAmount ?? initialDraft?.transportAmount ?? 0
  );
  const [escomptePercent, setEscomptePercent] = useState<number>(
    editingInvoice?.escomptePercent ?? initialDraft?.escomptePercent ?? 0
  );
  const [advanceAmount, setAdvanceAmount] = useState<number>(
    editingInvoice?.advanceAmount ?? initialDraft?.advanceAmount ?? 0
  );
  const [consignationAmount, setConsignationAmount] = useState<number>(
    editingInvoice?.consignationAmount ?? initialDraft?.consignationAmount ?? 0
  );
  const [precompteRate, setPrecompteRate] = useState<number>(
    editingInvoice?.precompteRate ?? editingInvoice?.isbRate ?? initialDraft?.precompteRate ?? 0
  );

  // Synchronisation automatique dès que l'utilisateur enregistre un modèle ou taux dans Paramètres
  const prevCompanyTplRef = useRef<string | undefined>(issuerCompany.invoiceTemplateId);
  const prevCompanyTaxRef = useRef<number | undefined>(issuerCompany.defaultTaxRate);
  useEffect(() => {
    if (!editingInvoice) {
      if (issuerCompany.invoiceTemplateId !== prevCompanyTplRef.current) {
        prevCompanyTplRef.current = issuerCompany.invoiceTemplateId;
        setSelectedTemplateId(resolveStdTemplate(issuerCompany.invoiceTemplateId));
      }
      if (
        issuerCompany.defaultTaxRate !== undefined &&
        issuerCompany.defaultTaxRate !== prevCompanyTaxRef.current
      ) {
        prevCompanyTaxRef.current = issuerCompany.defaultTaxRate;
        setTaxRate(issuerCompany.defaultTaxRate);
      }
    }
  }, [issuerCompany.invoiceTemplateId, issuerCompany.defaultTaxRate, editingInvoice]);

  // Lignes de facturation — avec réductions commerciales (remises) et financières (escomptes) en cascade par ligne
  const [items, setItems] = useState<
    Array<{
      id: string;
      description: string;
      unit: string;
      quantity: number;
      unitPrice: number;
      discountPercent?: number;
      reductions?: LineReduction[];
      currency?: string;
    }>
  >(() => {
    if (editingInvoice && editingInvoice.items && editingInvoice.items.length > 0) {
      return editingInvoice.items.map((it) => {
        const initialReds: LineReduction[] =
          Array.isArray(it.reductions) && it.reductions.length > 0
            ? it.reductions.map((r, rIdx) => ({
                id: r.id || `red-${it.id}-${rIdx}`,
                type: r.type === "escompte" ? "escompte" : "remise",
                rate: Number(r.rate) || 0,
              }))
            : Number(it.discountPercent) > 0
            ? [{ id: `red-${it.id}-0`, type: "remise", rate: Number(it.discountPercent) }]
            : [];
        return {
          id: it.id,
          description: it.description,
          unit: it.unit || "Unité",
          quantity: it.quantity,
          unitPrice: it.unitPrice,
          discountPercent: it.discountPercent || 0,
          reductions: initialReds,
          currency: it.currency || "FCFA",
        };
      });
    }
    if (Array.isArray(initialDraft?.items) && initialDraft.items.length > 0) {
      return initialDraft.items;
    }
    return [
      {
        id: `line-${Date.now()}`,
        description: "",
        unit: "Unité",
        quantity: 1,
        unitPrice: 0,
        discountPercent: 0,
        reductions: [],
        currency: "FCFA",
      },
    ];
  });

  const [mobileTab, setMobileTab] = useState<"form" | "preview">(
    initialDraft?.mobileTab === "preview" ? "preview" : "form"
  );
  const [showPrintModal, setShowPrintModal] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [savedInvoiceModal, setSavedInvoiceModal] = useState<{
    invoice: Invoice;
    isEdit: boolean;
  } | null>(null);
  const [actionDialog, setActionDialog] = useState<{
    icon: "download" | "print" | "check";
    title: string;
    message: string;
    badge?: string;
  } | null>(null);

  // Sauvegarde automatique du brouillon en cours (ne jamais perdre la facture si on va dans Paramètres)
  useEffect(() => {
    if (editingInvoice || typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(
        DRAFT_KEY,
        JSON.stringify({
          currentStep,
          invoiceType,
          selectedClientId,
          selectedTemplateId,
          issueDate,
          dueDate,
          invoiceObject,
          invoiceNumber,
          paymentMethod,
          cascadeDiscountRates,
          showAdvancedDeductions,
          taxRate,
          transportAmount,
          escomptePercent,
          advanceAmount,
          consignationAmount,
          precompteRate,
          items,
          mobileTab,
        })
      );
    } catch {}
  }, [
    editingInvoice,
    currentStep,
    invoiceType,
    selectedClientId,
    selectedTemplateId,
    issueDate,
    dueDate,
    invoiceObject,
    invoiceNumber,
    paymentMethod,
    cascadeDiscountRates,
    showAdvancedDeductions,
    taxRate,
    transportAmount,
    escomptePercent,
    advanceAmount,
    consignationAmount,
    precompteRate,
    items,
    mobileTab,
  ]);

  useEffect(() => {
    if (showPrintModal || savedInvoiceModal) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [showPrintModal, savedInvoiceModal]);

  const selectedClient =
    selectedClientId === EDITING_CLIENT_ID
      ? null
      : clients.find((c) => c.id === selectedClientId) || null;

  const isEditingFallbackClient =
    Boolean(editingInvoice) && selectedClientId === EDITING_CLIENT_ID;

  const resolvedClientName = selectedClient?.name || (isEditingFallbackClient ? editingInvoice!.clientName : "");
  const resolvedClientContact =
    selectedClient?.contactPerson || (isEditingFallbackClient ? editingInvoice?.clientContactPerson || "" : "");
  const resolvedClientNif =
    selectedClient?.nif || (isEditingFallbackClient ? editingInvoice?.clientNif || "" : "");
  const resolvedClientEmail = selectedClient?.email || (isEditingFallbackClient ? editingInvoice!.clientEmail : "");
  const resolvedClientPhone = selectedClient?.phone || (isEditingFallbackClient ? editingInvoice!.clientPhone : "");
  const resolvedClientCity = selectedClient?.city || (isEditingFallbackClient ? editingInvoice!.clientCity : "");
  const resolvedClientAddress = selectedClient?.address || (isEditingFallbackClient ? editingInvoice?.clientAddress || "" : "");

  const activeCascadeRates = cascadeDiscountRates.filter((r) => r > 0);
  const totals = calculateTotals(
    items,
    activeCascadeRates[0] || 0,
    taxRate,
    escomptePercent,
    advanceAmount,
    precompteRate,
    consignationAmount,
    activeCascadeRates[1] || 0,
    activeCascadeRates.slice(2),
    transportAmount
  );

  const handleAddItem = () => {
    setItems([
      ...items,
      {
        id: `line-${Date.now()}-${items.length + 1}`,
        description: "",
        unit: "Unité",
        quantity: 1,
        unitPrice: 0,
        discountPercent: 0,
        reductions: [],
        currency: "FCFA",
      },
    ]);
  };

  const handleAddLineReduction = (itemId: string, type: "remise" | "escompte") => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const current = Array.isArray(it.reductions) ? it.reductions : [];
        return {
          ...it,
          reductions: [
            ...current,
            { id: `red-${Date.now()}-${current.length}`, type, rate: 0 },
          ],
        };
      })
    );
  };

  const handleUpdateLineReduction = (
    itemId: string,
    redIndex: number,
    field: "type" | "rate",
    value: string | number
  ) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const current = Array.isArray(it.reductions) ? it.reductions : [];
        const updated = current.map((r, idx) => {
          if (idx !== redIndex) return r;
          if (field === "type") {
            return { ...r, type: value === "escompte" ? ("escompte" as const) : ("remise" as const) };
          }
          const pct = Math.max(0, Math.min(100, Number(value) || 0));
          return { ...r, rate: pct };
        });
        return { ...it, reductions: updated, discountPercent: 0 };
      })
    );
  };

  const handleRemoveLineReduction = (itemId: string, redIndex: number) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const current = Array.isArray(it.reductions) ? it.reductions : [];
        return {
          ...it,
          reductions: current.filter((_, idx) => idx !== redIndex),
          discountPercent: 0,
        };
      })
    );
  };

  const handleRemoveItem = (id: string) => {
    if (items.length <= 1) return;
    setItems(items.filter((i) => i.id !== id));
  };

  const handleUpdateItem = (
    id: string,
    field: "description" | "unit" | "quantity" | "unitPrice" | "discountPercent" | "currency",
    value: string | number
  ) => {
    setItems(
      items.map((i) => {
        if (i.id !== id) return i;
        if (field === "description" || field === "unit" || field === "currency") {
          return { ...i, [field]: String(value) };
        }
        if (field === "quantity") {
          const qty = Math.max(0, Number(value) || 0);
          return { ...i, quantity: qty };
        }
        if (field === "discountPercent") {
          const pct = Math.max(0, Math.min(100, Number(value) || 0));
          return { ...i, discountPercent: pct };
        }
        const numeric = Math.max(0, Math.round(Number(value) || 0));
        return { ...i, [field]: numeric };
      })
    );
  };

  // Clic sur un type de facture -> ouvre directement le formulaire
  const handleSelectInvoiceType = (
    newType: InvoiceType,
    autoAdvance: boolean = true
  ) => {
    setInvoiceType(newType);
    if (!editingInvoice) {
      setInvoiceNumber(generateSequentialInvoiceNumber(existingInvoices, newType, issueDate));
    }
    if (autoAdvance) {
      setCurrentStep("fill-details");
    }
  };

  const handleSave = async (status: "brouillon" | "envoyee") => {
    setFormError(null);

    if (!resolvedClientName) {
      setFormError(
        "Veuillez sélectionner un client ou saisir le nom du client destinataire."
      );
      if (typeof window !== "undefined") {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      return;
    }

    const formattedItems: InvoiceItem[] = items.map((i, idx) => {
      const qty = Number(i.quantity) || 1;
      const up = Math.round(Number(i.unitPrice) || 0);
      const computed = computeLineTotals({
        quantity: qty,
        unitPrice: up,
        discountPercent: i.discountPercent,
        reductions: i.reductions,
      });
      const firstRemise = computed.reductions.find((r) => r.type === "remise");
      return {
        id: i.id || `it-${Date.now()}-${idx}`,
        description:
          i.description.trim() ||
          (invoiceType === "avoir" ? "Ligne d'avoir" : "Prestation / Article"),
        unit: i.unit || "Unité",
        quantity: qty,
        unitPrice: up,
        discountPercent: firstRemise ? firstRemise.rate : undefined,
        discountAmount: computed.totalReductionAmount > 0 ? computed.totalReductionAmount : undefined,
        reductions: computed.reductions.length > 0 ? computed.reductions : undefined,
        totalHT: computed.lineNetHT,
        currency: i.currency || "FCFA",
      };
    });

    const companyWithTemplate: CompanyProfile = {
      ...issuerCompany,
      invoiceTemplateId: selectedTemplateId,
    };

    const isEditing = Boolean(editingInvoice?.id);

    const resolvedStatus = editingInvoice
      ? status === "brouillon"
        ? "brouillon"
        : editingInvoice.status
      : status;

    const newInvoice: Invoice = {
      id: editingInvoice?.id || `inv-${Date.now()}`,
      number: invoiceNumber.trim() || generateSequentialInvoiceNumber(existingInvoices, invoiceType, issueDate),
      invoiceType,
      originalInvoiceRef:
        invoiceType === "avoir" ? originalInvoiceRef.trim() || undefined : undefined,
      avoirReason:
        invoiceType === "avoir" ? avoirReason.trim() || undefined : undefined,
      proformaValidityDays:
        invoiceType === "proforma" ? proformaValidityDays : undefined,
      company: companyWithTemplate,
      companyName: issuerCompany.name,
      clientName: resolvedClientName,
      clientContactPerson: resolvedClientContact || undefined,
      clientNif: resolvedClientNif || undefined,
      clientEmail: resolvedClientEmail,
      clientPhone: resolvedClientPhone,
      clientCity: resolvedClientCity,
      clientAddress: resolvedClientAddress || undefined,
      object: invoiceObject.trim() || undefined,
      issueDate,
      dueDate,
      status: resolvedStatus,
      poNumber: poNumber.trim() || undefined,
      contractNumber: contractNumber.trim() || undefined,
      vendorNumber: vendorNumber.trim() || undefined,
      ltiNumber: ltiNumber.trim() || undefined,
      subtotalHT: totals.rawSubtotalHT,
      discountPercent: totals.discountPercent || undefined,
      discountAmount: totals.discountAmount,
      secondDiscountPercent: totals.secondDiscountPercent,
      secondDiscountAmount: totals.secondDiscountAmount,
      netCommercial1: totals.netCommercial1,
      cascadeDiscounts: totals.cascadeDiscounts.length > 0 ? totals.cascadeDiscounts : undefined,
      netCommercial: totals.netCommercial,
      transportAmount: totals.transportAmount > 0 ? totals.transportAmount : undefined,
      escomptePercent,
      escompteAmount: totals.escompteAmount,
      netFinancier: totals.netFinancier,
      advanceAmount,
      taxableHT: totals.subtotalHT,
      taxRate,
      taxAmount: totals.taxAmount,
      totalTTC: totals.totalTTC,
      consignationAmount: totals.consignationAmount,
      precompteRate,
      precompteAmount: totals.precompteAmount,
      netToPay: totals.netToPay,
      paidAmount: resolvedStatus === "payee" ? totals.netToPay : 0,
      paymentMethod: (paymentMethod || "Au choix") as PaymentMethodType,
      paymentDetail: paymentDetail.trim() || undefined,
      templateId: selectedTemplateId,
      items: formattedItems,
    };

    try {
      setIsSaving(true);
      const result = await onSaveInvoice(newInvoice, { navigateTo: "stay" });
      if (result !== false) {
        clearDraft();
        setSavedInvoiceModal({ invoice: newInvoice, isEdit: isEditing });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const previewInvoiceData: Partial<Invoice> = {
    templateId: selectedTemplateId,
    number: invoiceNumber,
    invoiceType,
    originalInvoiceRef: invoiceType === "avoir" ? originalInvoiceRef : undefined,
    avoirReason: invoiceType === "avoir" ? avoirReason : undefined,
    proformaValidityDays:
      invoiceType === "proforma" ? proformaValidityDays : undefined,
    company: { ...issuerCompany, invoiceTemplateId: selectedTemplateId },
    companyName: issuerCompany.name,
    clientName: resolvedClientName || "Nom du client",
    clientContactPerson: resolvedClientContact || undefined,
    clientNif: resolvedClientNif || undefined,
    clientEmail: resolvedClientEmail,
    clientPhone: resolvedClientPhone,
    clientCity: resolvedClientCity,
    clientAddress: resolvedClientAddress,
    object: invoiceObject || "Objet de la facture",
    issueDate,
    dueDate,
    paymentMethod: (paymentMethod || "Au choix") as PaymentMethodType,
    paymentDetail,
    poNumber,
    contractNumber,
    vendorNumber,
    ltiNumber,
    subtotalHT: totals.rawSubtotalHT,
    discountPercent: totals.discountPercent || undefined,
    discountAmount: totals.discountAmount,
    secondDiscountPercent: totals.secondDiscountPercent,
    secondDiscountAmount: totals.secondDiscountAmount,
    netCommercial1: totals.netCommercial1,
    cascadeDiscounts: totals.cascadeDiscounts.length > 0 ? totals.cascadeDiscounts : undefined,
    netCommercial: totals.netCommercial,
    transportAmount: totals.transportAmount > 0 ? totals.transportAmount : undefined,
    escomptePercent,
    escompteAmount: totals.escompteAmount,
    netFinancier: totals.netFinancier,
    advanceAmount,
    taxableHT: totals.subtotalHT,
    taxRate,
    taxAmount: totals.taxAmount,
    totalTTC: totals.totalTTC,
    consignationAmount: totals.consignationAmount,
    precompteRate,
    precompteAmount: totals.precompteAmount,
    netToPay: totals.netToPay,
    items: items.map((it) => {
      const qty = Number(it.quantity) || 1;
      const up = Math.round(Number(it.unitPrice) || 0);
      const computed = computeLineTotals({
        quantity: qty,
        unitPrice: up,
        discountPercent: it.discountPercent,
        reductions: it.reductions,
      });
      const firstRemise = computed.reductions.find((r) => r.type === "remise");
      return {
        id: it.id,
        description: it.description || "Désignation de la prestation",
        unit: it.unit || "Unité",
        quantity: qty,
        unitPrice: up,
        discountPercent: firstRemise ? firstRemise.rate : undefined,
        discountAmount: computed.totalReductionAmount > 0 ? computed.totalReductionAmount : undefined,
        reductions: computed.reductions.length > 0 ? computed.reductions : undefined,
        totalHT: computed.lineNetHT,
        currency: it.currency || "FCFA",
      };
    }),
  };

  const handlePrint = () => {
    if (mobileTab === "form") {
      setMobileTab("preview");
    }
    const tplLabels: Record<string, string> = {
      "tpl-1": "Standard",
      "tpl-2": "Moderne",
      "tpl-3": "Entreprise",
      "tpl-4": "Épuré",
    };
    setTimeout(() => {
      window.print();
      setActionDialog({
        icon: "print",
        title: "Impression prête",
        badge: `${invoiceNumber} · ${tplLabels[selectedTemplateId] || "Standard"}`,
        message: `La fenêtre d'impression de la facture ${invoiceNumber} (modèle ${tplLabels[selectedTemplateId] || "Standard"}) a été ouverte au format A4.`,
      });
    }, 180);
  };

  const handleDownloadPdf = async () => {
    const companyForPdf: CompanyProfile = {
      ...issuerCompany,
      invoiceTemplateId: selectedTemplateId,
    };
    await downloadInvoicePdf(
      { ...(previewInvoiceData as Invoice), templateId: selectedTemplateId },
      companyForPdf
    );
    const tplLabels: Record<string, string> = {
      "tpl-1": "Standard",
      "tpl-2": "Moderne",
      "tpl-3": "Entreprise",
      "tpl-4": "Épuré",
    };
    setActionDialog({
      icon: "download",
      title: "Facture téléchargée avec succès",
      badge: `${invoiceNumber} · ${tplLabels[selectedTemplateId] || "Standard"}`,
      message: `Votre facture PDF (${invoiceNumber}) au modèle « ${tplLabels[selectedTemplateId] || "Standard"} » a été téléchargée avec votre logo et toutes vos informations.`,
    });
  };

  const handleCancelInvoice = () => {
    clearDraft();
    onCancel();
  };

  // =========================================================================
  // INVITATION VERS PARAMÈTRES UNIQUEMENT AVANT DE COMMENCER (JAMAIS EN COURS DE FACTURE)
  // =========================================================================
  if (
    !isCompanyConfigured &&
    !editingInvoice &&
    !bypassSetupGate &&
    currentStep === "choose-type" &&
    onGoToSettings
  ) {
    return (
      <div className="max-w-lg mx-auto py-4 sm:py-10 px-1 animate-fade-in">
        <div className="bg-white rounded-3xl border border-[#e8e7e2] shadow-[0_12px_36px_-10px_rgba(17,21,34,0.08)] p-6 sm:p-8 text-center space-y-5">
          <div className="w-16 h-16 rounded-2xl bg-[#111522] text-[#ffdc45] flex items-center justify-center text-3xl mx-auto shadow-md">
            ⚙️
          </div>

          <div className="space-y-2">
            <h1 className="font-serif text-xl sm:text-2xl font-medium text-[#111522] tracking-tight">
              {isEn ? "Customize your invoice first" : "Personnalisez d'abord votre facture"}
            </h1>
            <p className="text-xs sm:text-sm text-[#5f6571] leading-relaxed">
              {isEn
                ? "Before creating your first invoice, configure your company details in Settings (legal name, logo, address, phone, NIF/RCCM and invoice template)."
                : "Avant de créer votre première facture, configurez les informations de votre entreprise dans les paramètres (nom légal, logo, adresse, téléphone, NIF/RCCM et modèle de facture)."}
            </p>
            <p className="text-xs text-[#697080] leading-relaxed">
              {isEn
                ? "Once saved, all your details and layout will automatically appear on your invoices and printouts."
                : "Une fois enregistrées, toutes vos coordonnées et votre mise en page apparaîtront automatiquement sur vos factures et à l'impression."}
            </p>
          </div>

          <div className="space-y-2.5 pt-2">
            <button
              type="button"
              onClick={onGoToSettings}
              className="w-full py-3.5 px-5 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-sm font-extrabold shadow-md shadow-[#ffdc45]/25 transition active:scale-95 flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>⚙️</span>
              <span>{isEn ? "Click here to customize my invoice" : "Cliquez ici pour personnaliser ma facture"}</span>
            </button>

            <button
              type="button"
              onClick={() => setBypassSetupGate(true)}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-[#697080] hover:text-[#111522] hover:bg-[#f8f7f3] transition cursor-pointer"
            >
              {isEn ? "Continue to form without configuring" : "Continuer vers le formulaire sans configurer"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // ÉTAPE 1 : DISPOSITION VERTICALE DES 3 TYPES DE FACTURES (1 CLIC DIRECT)
  // Ordre : 1. Facture standard (Doit) -> 2. Facture d'Avoir -> 3. Facture Proforma
  // =========================================================================
  if (currentStep === "choose-type") {
    const verticalTypes: Array<{
      type: InvoiceType;
      stepNum: string;
      title: string;
      desc: string;
      prefix: string;
      badgeBg: string;
    }> = [
      {
        type: "doit",
        stepNum: "01",
        title: UI.typeDoitTitle,
        desc: UI.typeDoitDesc,
        prefix: "FAC-",
        badgeBg: "bg-[#fff0a6] text-[#453700] border-[#ffe36a]",
      },
      {
        type: "avoir",
        stepNum: "02",
        title: UI.typeAvoirTitle,
        desc: UI.typeAvoirDesc,
        prefix: isEn ? "CN-" : "AVOIR-",
        badgeBg: "bg-[#dce6ff] text-[#111522] border-[#c6d1ff]",
      },
      {
        type: "proforma",
        stepNum: "03",
        title: UI.typeProformaTitle,
        desc: UI.typeProformaDesc,
        prefix: "PRO-",
        badgeBg: "bg-[#d9f0df] text-[#285b35] border-[#b9dfc8]",
      },
    ];

    return (
      <div className="max-w-2xl mx-auto py-2 sm:py-6 space-y-5 animate-fade-in">
        {/* En-tête épuré et professionnel sans cadre superflu */}
        <div className="flex items-center justify-between gap-4 pb-1">
          <div>
            <h1 className="font-serif text-2xl sm:text-3xl font-medium text-[#111522] tracking-tight">
              {UI.chooseTypeTitle}
            </h1>
            <p className="text-xs sm:text-sm text-[#697080] mt-1">
              {UI.chooseTypeSubtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={handleCancelInvoice}
            className="px-4 py-2 rounded-xl border border-[#e4e2d9] bg-white hover:bg-[#f2f0e8] text-[#111522] text-xs font-bold transition active:scale-95 shrink-0 cursor-pointer"
          >
            {t.cancel || "Annuler"}
          </button>
        </div>

        {/* Liste verticale : Doit (Haut), Avoir (Milieu), Proforma (Bas) */}
        <div className="flex flex-col gap-3.5">
          {verticalTypes.map((item) => (
            <button
              key={item.type}
              type="button"
              onClick={() => handleSelectInvoiceType(item.type, true)}
              className="group w-full text-left bg-white hover:bg-[#111522] text-[#111522] hover:text-white p-5 sm:p-6 rounded-3xl border border-[#e8e7e2] hover:border-[#111522] shadow-[0_6px_24px_-6px_rgba(17,21,34,0.05)] hover:shadow-xl hover:shadow-[#111522]/15 transition-all duration-150 active:scale-[0.99] flex items-center justify-between gap-4 cursor-pointer"
            >
              <div className="flex items-start sm:items-center gap-4 min-w-0">
                <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[#f2f0e8] group-hover:bg-[#191f30] text-[#111522] group-hover:text-[#ffdc45] font-mono font-extrabold text-sm flex items-center justify-center shrink-0 transition-colors">
                  {item.stepNum}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="font-serif text-base sm:text-lg font-medium tracking-tight text-[#111522] group-hover:text-white transition-colors">
                      {item.title}
                    </h2>
                    <span
                      className={`text-[10px] font-mono font-bold px-2.5 py-0.5 rounded-full border transition-colors group-hover:bg-[#191f30] group-hover:text-[#ffdc45] group-hover:border-[#ffdc45]/30 ${item.badgeBg}`}
                    >
                      {item.prefix}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-[#697080] group-hover:text-[#c4c7d1] mt-1 leading-relaxed transition-colors">
                    {item.desc}
                  </p>
                </div>
              </div>

              <div className="w-9 h-9 rounded-full bg-[#f8f7f3] group-hover:bg-[#ffdc45] text-[#697080] group-hover:text-[#111522] flex items-center justify-center shrink-0 font-bold transition-all">
                →
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  // =========================================================================
  // ÉTAPE 2 : FORMULAIRE AÉRÉ, LUMINEUX & APERÇU EN DIRECT
  // =========================================================================
  const quickTaxRates = [0, 5, 10, 18, 19];

  return (
    <div className="space-y-5 sm:space-y-6 animate-fade-in pb-16">
      {/* En-tête lumineux et épuré */}
      <div className="bg-white px-5 py-4 sm:px-6 sm:py-5 rounded-3xl border border-[#e8e7e2] shadow-[0_8px_30px_-8px_rgba(17,21,34,0.05)] flex flex-col sm:flex-row sm:items-center justify-between gap-4 no-print">
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-1">
            {!editingInvoice ? (
              <button
                type="button"
                onClick={() => setCurrentStep("choose-type")}
                className="text-xs font-semibold text-[#5f6571] hover:text-[#111522] flex items-center gap-1 transition active:scale-95"
              >
                <span>←</span>
                <span>{UI.changeType}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onCancel}
                className="text-xs font-semibold text-[#5f6571] hover:text-[#111522] flex items-center gap-1 transition active:scale-95"
              >
                <span>←</span>
                <span>{t.invoices || "Factures"}</span>
              </button>
            )}
            <span className="text-[#dcdbd4]">•</span>
            <span className="text-xs font-bold text-[#a18400]">
              {invoiceType === "doit" && UI.badgeDoit}
              {invoiceType === "avoir" && UI.badgeAvoir}
              {invoiceType === "proforma" && UI.badgeProforma}
            </span>
          </div>

          <h1 className="font-serif text-xl sm:text-2xl font-medium text-[#111522] tracking-tight">
            {editingInvoice
              ? UI.editInvoiceTitle(editingInvoice.number)
              : UI.newInvoiceTitle}
          </h1>
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded-xl border border-[#e4e2d9] bg-white hover:bg-[#f2f0e8] text-[#111522] text-xs font-bold transition active:scale-95 shrink-0 self-start sm:self-auto cursor-pointer"
        >
          {t.cancel || "Annuler"}
        </button>
      </div>

      {/* Bandeau compact confirmant l'émetteur synchronisé depuis Paramètres */}
      <div className="bg-white px-4 py-3 rounded-2xl border border-[#e8e7e2] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs no-print">
        <div className="flex items-center gap-3 min-w-0">
          {issuerCompany.logoUrl ? (
            <div className="w-9 h-9 rounded-lg border border-[#e8e7e2] bg-[#f8f7f3] p-1 flex items-center justify-center shrink-0 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={issuerCompany.logoUrl} alt={issuerCompany.name} className="max-h-full max-w-full object-contain" />
            </div>
          ) : (
            <div
              className="w-9 h-9 rounded-lg text-white font-mono font-black text-xs flex items-center justify-center shrink-0"
              style={{ backgroundColor: issuerCompany.invoiceAccentColor || "#111522" }}
            >
              {(issuerCompany.shortName || issuerCompany.name || "AM").slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-bold text-[#111522] truncate">
              {issuerCompany.name}
            </p>
            <p className="text-[11px] text-[#697080] truncate">
              {[
                issuerCompany.nif ? `NIF ${issuerCompany.nif}` : "",
                issuerCompany.rccm ? `RCCM ${issuerCompany.rccm}` : "",
                issuerCompany.phone || "",
                issuerCompany.city || "",
              ]
                .filter(Boolean)
                .join(" · ") || UI.settingsDetailsFallback}
            </p>
          </div>
        </div>
        {onGoToSettings && (
          <button
            type="button"
            onClick={onGoToSettings}
            className="text-[11px] font-bold text-[#111522] bg-[#f8f7f3] hover:bg-[#f2f0e8] border border-[#e4e2d9] px-3 py-1.5 rounded-xl transition active:scale-95 self-start sm:self-auto shrink-0 cursor-pointer"
          >
            {UI.editCompanyInfo}
          </button>
        )}
      </div>

      {/* Message d'erreur de validation éventuel */}
      {formError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 px-4 py-3 rounded-2xl text-xs sm:text-sm font-semibold flex items-center justify-between gap-3 animate-fade-in no-print">
          <span>{formError}</span>
          <button
            type="button"
            onClick={() => setFormError(null)}
            className="text-rose-600 hover:text-rose-900 font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Switcher Mobile Formulaire / Aperçu */}
      <div className="flex xl:hidden bg-white p-1.5 rounded-2xl border border-[#e8e7e2] shadow-sm sticky top-16 z-30 no-print">
        <button
          type="button"
          onClick={() => setMobileTab("form")}
          className={`flex-1 py-2.5 text-xs font-bold rounded-xl transition-all duration-150 active:scale-95 ${
            mobileTab === "form"
              ? "bg-[#111522] text-[#ffdc45] shadow-sm"
              : "text-[#5f6571] hover:text-[#111522]"
          }`}
        >
          {UI.tabForm}
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("preview")}
          className={`flex-1 py-2.5 text-xs font-bold rounded-xl transition-all duration-150 active:scale-95 ${
            mobileTab === "preview"
              ? "bg-[#111522] text-[#ffdc45] shadow-sm"
              : "text-[#5f6571] hover:text-[#111522]"
          }`}
        >
          {UI.tabPreview}
        </button>
      </div>

      {/* Grille Principale Aérée : Formulaire à gauche, Aperçu en direct à droite */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* COLONNE GAUCHE : FORMULAIRE LUMINEUX */}
        <div
          className={`xl:col-span-6 space-y-6 no-print print:hidden form-print-hidden ${
            mobileTab === "preview" ? "hidden xl:block" : "block"
          }`}
        >
          {/* Bloc contextuel Facture d'Avoir */}
          {invoiceType === "avoir" && (
            <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#c6d1ff] shadow-[0_6px_24px_-6px_rgba(17,21,34,0.06)] space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-[#111522]">
                  {UI.avoirSectionTitle}
                </h2>
                <span className="text-[11px] font-mono font-bold text-[#111522] bg-[#dce6ff] px-2.5 py-0.5 rounded-full border border-[#c6d1ff]">
                  {UI.avoirBadge}
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#5f6571] mb-1.5">
                    {UI.origInvoiceLabel}
                  </label>
                  <input
                    type="text"
                    placeholder={UI.origInvoicePlaceholder}
                    value={originalInvoiceRef}
                    onChange={(e) => setOriginalInvoiceRef(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-sm font-mono font-semibold text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-4 focus:ring-[#ffdc45]/20 transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#5f6571] mb-1.5">
                    {UI.avoirReasonLabel}
                  </label>
                  <input
                    type="text"
                    placeholder={UI.avoirReasonPlaceholder}
                    value={avoirReason}
                    onChange={(e) => setAvoirReason(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-sm text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-4 focus:ring-[#ffdc45]/20 transition"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Bloc contextuel Facture Proforma */}
          {invoiceType === "proforma" && (
            <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#ffe36a] shadow-[0_6px_24px_-6px_rgba(17,21,34,0.06)] space-y-3.5">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-extrabold text-[#111522]">
                  {UI.proformaValidityTitle}
                </h2>
                <span className="text-[11px] font-mono font-bold text-[#453700] bg-[#fff0a6] px-2.5 py-0.5 rounded-full border border-[#ffe36a]">
                  {UI.proformaBadge}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[15, 30, 45, 60, 90].map((days) => (
                  <button
                    key={days}
                    type="button"
                    onClick={() => setProformaValidityDays(days)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold transition active:scale-95 ${
                      proformaValidityDays === days
                        ? "bg-[#111522] text-[#ffdc45] shadow-sm"
                        : "bg-[#f8f7f3] text-[#5f6571] border border-[#e4e2d9] hover:bg-[#f2f0e8]"
                    }`}
                  >
                    {days} {UI.days}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* CARTE 1 : CLIENT DESTINATAIRE (1 SEUL CHAMP SIMPLE DE SÉLECTION) */}
          <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#e8e7e2] shadow-[0_6px_24px_-6px_rgba(17,21,34,0.04)] space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="invoice-client-select"
                className="font-serif text-lg font-medium text-[#111522]"
              >
                {t.clientRecipient || "Client destinataire"}
              </label>
              {onGoToClients && (
                <button
                  type="button"
                  onClick={onGoToClients}
                  className="text-xs font-semibold text-slate-600 hover:text-[#111522] underline underline-offset-2 transition cursor-pointer shrink-0"
                >
                  {UI.manageCustomers}
                </button>
              )}
            </div>

            {clients.length > 0 || isEditingFallbackClient ? (
              <select
                id="invoice-client-select"
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                className="w-full px-4 py-3 min-h-[46px] bg-[#f8f7f3] border border-[#e4e2d9] rounded-2xl text-base sm:text-sm font-semibold text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-4 focus:ring-[#ffdc45]/20 transition cursor-pointer"
              >
                <option value="" disabled>
                  {UI.selectCustomerPlaceholder}
                </option>
                {isEditingFallbackClient && editingInvoice && (
                  <option value={EDITING_CLIENT_ID}>
                    {editingInvoice.clientName}
                    {editingInvoice.clientCity ? ` — ${editingInvoice.clientCity}` : ""}
                  </option>
                )}
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.city ? ` — ${c.city}` : ""}
                  </option>
                ))}
              </select>
            ) : (
              <div className="p-4 rounded-2xl bg-[#f8f7f3] border border-[#e8e7e2] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs sm:text-sm text-[#5f6571]">
                  {UI.noCustomersYet}
                </p>
                {onGoToClients && (
                  <button
                    type="button"
                    onClick={onGoToClients}
                    className="px-4 py-2.5 rounded-xl bg-[#181B2C] hover:bg-[#0F1220] text-white text-xs font-semibold transition active:scale-[0.98] shrink-0 cursor-pointer"
                  >
                    {UI.addCustomerBtn}
                  </button>
                )}
              </div>
            )}
          </div>

          {/* CARTE 2 : INFORMATIONS DE LA FACTURE */}
          <div className="bg-white p-5 sm:p-7 rounded-3xl border border-[#e8e7e2] shadow-[0_6px_24px_-6px_rgba(17,21,34,0.04)] space-y-5">
            <h2 className="font-serif text-lg font-medium text-[#111522]">
              {UI.generalInfoTitle}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#5f6571] mb-1.5">
                  {t.invoiceNumberCol || (isEn ? "Invoice number" : "Numéro de facture")}
                </label>
                <input
                  type="text"
                  value={invoiceNumber}
                  onChange={(e) => setInvoiceNumber(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-sm font-mono font-bold text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-4 focus:ring-[#ffdc45]/20 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5f6571] mb-1.5">
                  {t.paymentMode || (isEn ? "Payment method" : "Mode de paiement")}
                </label>
                <select
                  value={paymentMethod || "Au choix"}
                  onChange={(e) => setPaymentMethod(e.target.value as PaymentMethodType)}
                  className="w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-sm font-semibold text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-4 focus:ring-[#ffdc45]/20 transition cursor-pointer"
                >
                  <option value="Au choix">{UI.payChoice}</option>
                  <option value="Mobile Money">Mobile Money (Airtel, Moov, MyNita, Amanata)</option>
                  <option value="Espèces (Cash / Liquidités)">{UI.payCash}</option>
                  <option value="Virement bancaire">{UI.payTransfer}</option>
                  <option value="Chèque">{UI.payCheck}</option>
                  <option value="Carte Bancaire">{UI.payBankCard}</option>
                  <option value="Carte de Crédit">{UI.payCreditCard}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5f6571] mb-1.5">
                  {t.issueDate || (isEn ? "Issue date" : "Date d'émission")}
                </label>
                <input
                  type="date"
                  value={issueDate}
                  onChange={(e) => setIssueDate(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-sm font-mono text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-4 focus:ring-[#ffdc45]/20 transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5f6571] mb-1.5">
                  {t.dueDate || (isEn ? "Due date" : "Date d'échéance")}
                </label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full px-4 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-sm font-mono text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-4 focus:ring-[#ffdc45]/20 transition"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#5f6571] mb-1.5 flex items-center justify-between gap-2">
                  <span>{UI.subjectLabel}</span>
                  <span className="text-[11px] text-[#808392] font-normal hidden sm:inline">
                    {UI.subjectHint}
                  </span>
                </label>
                <input
                  type="text"
                  value={invoiceObject}
                  onChange={(e) => {
                    const val = e.target.value;
                    setInvoiceObject(val);
                    if (items.length === 1 && (!items[0].description || items[0].description === invoiceObject)) {
                      handleUpdateItem(items[0].id, "description", val);
                    }
                  }}
                  placeholder={UI.subjectPlaceholder}
                  className="w-full px-4 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-sm text-[#111522] placeholder-[#808392] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-4 focus:ring-[#ffdc45]/20 transition"
                />
              </div>
            </div>
          </div>

          {/* CARTE 3 : LIGNES DE PRESTATIONS / ARTICLES */}
          <div className="bg-white p-5 sm:p-7 rounded-3xl border border-[#e8e7e2] shadow-[0_6px_24px_-6px_rgba(17,21,34,0.04)] space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-lg font-medium text-[#111522]">
                  {UI.serviceDetailsTitle}
                </h2>
                <p className="text-xs text-[#697080] mt-0.5">
                  {UI.serviceDetailsSubtitle}
                </p>
              </div>
              <button
                type="button"
                onClick={handleAddItem}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111522] hover:bg-[#191f30] text-white text-xs font-bold transition active:scale-95 shrink-0 cursor-pointer"
              >
                <IconPlus className="w-3.5 h-3.5 text-[#ffdc45]" />
                <span>{UI.addLineBtn}</span>
              </button>
            </div>

            <div className="space-y-4">
              {items.map((item, index) => {
                const lineCalc = computeLineTotals({
                  quantity: item.quantity,
                  unitPrice: item.unitPrice,
                  discountPercent: item.discountPercent,
                  reductions: item.reductions,
                });
                const rawReds = Array.isArray(item.reductions) ? item.reductions : [];
                return (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 rounded-2xl bg-[#f8f7f3] border border-[#e8e7e2] space-y-3.5 transition hover:border-[#dcdbd4]"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-mono font-bold text-[#5f6571]">
                        {UI.lineLabel(index + 1)}
                      </span>
                      {items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="text-rose-600 hover:bg-rose-50 px-2.5 py-1 rounded-lg text-xs font-semibold transition flex items-center gap-1 cursor-pointer"
                        >
                          <IconTrash className="w-3.5 h-3.5" />
                          <span>{UI.removeLine}</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#5f6571] mb-1">
                          {UI.descriptionLabel}
                        </label>
                        <input
                          type="text"
                          value={item.description}
                          onChange={(e) =>
                            handleUpdateItem(item.id, "description", e.target.value)
                          }
                          placeholder={UI.descriptionPlaceholder}
                          className="w-full px-3.5 py-2.5 bg-white border border-[#e4e2d9] rounded-xl text-base sm:text-sm text-[#111522] placeholder-[#808392] focus:outline-none focus:border-[#111522] transition"
                        />
                      </div>

                      <div className="grid grid-cols-3 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#5f6571] mb-1">
                            {UI.unitLabel}
                          </label>
                          <input
                            type="text"
                            value={item.unit}
                            onChange={(e) =>
                              handleUpdateItem(item.id, "unit", e.target.value)
                            }
                            placeholder={UI.unitPlaceholder}
                            className="w-full px-3 py-2 bg-white border border-[#e4e2d9] rounded-xl text-sm font-medium text-[#111522] focus:outline-none focus:border-[#111522] transition"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-[#5f6571] mb-1">
                            {UI.qtyLabel}
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={item.quantity}
                            onChange={(e) =>
                              handleUpdateItem(item.id, "quantity", e.target.value)
                            }
                            className="w-full px-3 py-2 bg-white border border-[#e4e2d9] rounded-xl text-sm font-mono font-bold text-[#111522] focus:outline-none focus:border-[#111522] transition"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-[#5f6571] mb-1">
                            {UI.unitPriceLabel}
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="100"
                            value={item.unitPrice || ""}
                            placeholder="0"
                            onChange={(e) =>
                              handleUpdateItem(item.id, "unitPrice", e.target.value)
                            }
                            className="w-full px-3 py-2 bg-white border border-[#e4e2d9] rounded-xl text-sm font-mono font-bold text-[#111522] focus:outline-none focus:border-[#111522] transition"
                          />
                        </div>
                      </div>

                      {/* Réductions propres à cette ligne (Remise commerciale et/ou Escompte financier en cascade) */}
                      <div className="pt-1 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#5f6571]">
                            {UI.lineDiscountsLabel}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleAddLineReduction(item.id, "remise")}
                              className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#111522] hover:text-white border border-[#dcdbd4] text-[#111522] text-[11px] font-bold transition active:scale-95 cursor-pointer"
                            >
                              {UI.addDiscountBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleAddLineReduction(item.id, "escompte")}
                              className="px-2.5 py-1 rounded-lg bg-white hover:bg-[#111522] hover:text-white border border-[#dcdbd4] text-[#111522] text-[11px] font-bold transition active:scale-95 cursor-pointer"
                            >
                              {UI.addCashDiscountBtn}
                            </button>
                          </div>
                        </div>

                        {rawReds.length > 0 && (
                          <div className="space-y-2 bg-white p-3 rounded-xl border border-[#e4e2d9]">
                            {rawReds.map((red, rIdx) => {
                              const computedStep = lineCalc.reductions[rIdx];
                              return (
                                <div key={red.id || rIdx} className="space-y-1">
                                  <div className="flex items-center gap-2">
                                    <select
                                      value={red.type}
                                      onChange={(e) =>
                                        handleUpdateLineReduction(
                                          item.id,
                                          rIdx,
                                          "type",
                                          e.target.value
                                        )
                                      }
                                      className="flex-1 min-w-0 px-2.5 py-1.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-lg text-xs font-semibold text-[#111522] focus:outline-none focus:border-[#111522] cursor-pointer"
                                    >
                                      <option value="remise">Remise commerciale</option>
                                      <option value="escompte">Escompte financier</option>
                                    </select>
                                    <div className="relative w-24 shrink-0">
                                      <input
                                        type="number"
                                        min="0"
                                        max="100"
                                        step="0.5"
                                        value={red.rate || ""}
                                        placeholder="0"
                                        onChange={(e) =>
                                          handleUpdateLineReduction(
                                            item.id,
                                            rIdx,
                                            "rate",
                                            e.target.value
                                          )
                                        }
                                        className="w-full pl-2.5 pr-6 py-1.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-lg text-xs font-mono font-bold text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522]"
                                      />
                                      <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-mono text-[#697080]">
                                        %
                                      </span>
                                    </div>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveLineReduction(item.id, rIdx)}
                                      className="w-7 h-7 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold flex items-center justify-center shrink-0 cursor-pointer"
                                      title="Retirer cette réduction"
                                    >
                                      ✕
                                    </button>
                                  </div>
                                  {computedStep && computedStep.amount > 0 && (
                                    <div className="flex items-center justify-between text-[11px] px-1 text-[#5f6571]">
                                      <span>
                                        {computedStep.type === "escompte"
                                          ? `Escompte (${computedStep.rate}%) : -${formatFCFA(computedStep.amount)}`
                                          : `Remise (${computedStep.rate}%) : -${formatFCFA(computedStep.amount)}`}
                                      </span>
                                      <span className="font-mono font-bold text-[#111522]">
                                        {computedStep.type === "escompte"
                                          ? "Net fin. "
                                          : "Net ccial "}
                                        {formatFCFA(computedStep.netAfter)}
                                      </span>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#e4e2d9] text-xs">
                      <span className="text-[#697080]">
                        {lineCalc.totalReductionAmount > 0 ? (
                          <span>
                            {UI.grossWord} <span className="font-mono">{formatFCFA(lineCalc.lineBrut)}</span> → {UI.lineNetHT}
                          </span>
                        ) : (
                          UI.lineAmountHT
                        )}
                      </span>
                      <span className="font-mono font-extrabold text-[#111522] text-sm">
                        {formatFCFA(lineCalc.lineNetHT)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* SECTIONS OPTIONNELLES DÉDUCTIBLES & MARCHÉS (AVEC FERMETURE AUTOMATIQUE AU CLIC DEHORS) */}
          <div className="space-y-3.5">
            {/* Remise, Escompte, Acompte & Précompte */}
            <div ref={deductionsRef} className="bg-white p-4 sm:p-5 rounded-3xl border border-[#e8e7e2] shadow-sm space-y-3">
              <button
                type="button"
                onClick={() => setShowAdvancedDeductions(!showAdvancedDeductions)}
                className="w-full py-2 px-3 rounded-2xl bg-[#f8f7f3] hover:bg-[#f2f0e8] border border-[#e4e2d9] text-xs font-bold text-[#111522] flex items-center justify-between transition cursor-pointer"
              >
                <span>
                  {UI.deductionsToggle}
                </span>
                <span className="font-mono text-[#5f6571] text-sm">
                  {showAdvancedDeductions ? "−" : "+"}
                </span>
              </button>

              {showAdvancedDeductions && (
                <div className="p-4 rounded-2xl bg-[#f8f7f3] border border-[#e8e7e2] grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs animate-fade-in">
                  {/* Remises commerciales en CASCADE (jamais additionnées) */}
                  <div className="sm:col-span-2 space-y-2.5 p-3 rounded-xl bg-white border border-[#e4e2d9]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-bold text-[#111522] block">
                          {UI.cascadingDiscountsTitle}
                        </span>
                        <span className="text-[10.5px] text-[#697080]">
                          {UI.cascadingDiscountsDesc}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCascadeDiscountRates((prev) => [...prev, 0])}
                        className="px-2.5 py-1.5 rounded-lg bg-[#111522] hover:bg-[#191f30] text-[#ffdc45] text-[11px] font-bold transition active:scale-95 cursor-pointer"
                      >
                        {UI.addCascadingDiscountBtn}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {cascadeDiscountRates.map((rateVal, idx) => (
                        <div key={idx} className="flex items-end gap-1.5">
                          <div className="flex-1">
                            <label className="block text-[11px] font-semibold text-[#5f6571] mb-1">
                              {idx === 0
                                ? "1ère Remise commerciale (%)"
                                : `${idx + 1}ème Remise en cascade (%)`}
                            </label>
                            <input
                              type="number"
                              min="0"
                              max="100"
                              step="0.5"
                              value={rateVal || ""}
                              placeholder="0"
                              onChange={(e) => {
                                const nextVal = Math.max(0, Math.min(100, Number(e.target.value) || 0));
                                setCascadeDiscountRates((prev) =>
                                  prev.map((v, i) => (i === idx ? nextVal : v))
                                );
                              }}
                              className="w-full px-3 py-2 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl font-mono font-bold text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522]"
                            />
                          </div>
                          {cascadeDiscountRates.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setCascadeDiscountRates((prev) => prev.filter((_, i) => i !== idx))
                              }
                              className="px-2.5 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100 font-bold text-xs cursor-pointer"
                              title="Supprimer cette remise"
                            >
                              ✕
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5f6571] mb-1">
                      {UI.shippingLabel}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      value={transportAmount || ""}
                      placeholder="0"
                      onChange={(e) => setTransportAmount(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                      className="w-full px-3 py-2 bg-white border border-[#e4e2d9] rounded-xl font-mono font-bold text-[#111522] focus:outline-none focus:border-[#111522]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5f6571] mb-1">
                      {UI.cashDiscountRateLabel}
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={escomptePercent || ""}
                      placeholder="0"
                      onChange={(e) => setEscomptePercent(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 bg-white border border-[#e4e2d9] rounded-xl font-mono font-bold text-[#111522] focus:outline-none focus:border-[#111522]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5f6571] mb-1">
                      {UI.advancePaidLabel}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="1000"
                      value={advanceAmount || ""}
                      placeholder="0"
                      onChange={(e) => setAdvanceAmount(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 bg-white border border-[#e4e2d9] rounded-xl font-mono font-bold text-[#111522] focus:outline-none focus:border-[#111522]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5f6571] mb-1">
                      {UI.withholdingRateLabel}
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      value={precompteRate || ""}
                      placeholder={UI.withholdingPlaceholder}
                      onChange={(e) => setPrecompteRate(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 bg-white border border-[#e4e2d9] rounded-xl font-mono font-bold text-[#111522] focus:outline-none focus:border-[#111522]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5f6571] mb-1">
                      {UI.depositLabel}
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      value={consignationAmount || ""}
                      placeholder="0"
                      onChange={(e) => setConsignationAmount(Number(e.target.value) || 0)}
                      className="w-full px-3 py-2 bg-white border border-[#e4e2d9] rounded-xl font-mono font-bold text-[#111522] focus:outline-none focus:border-[#111522]"
                    />
                  </div>

                  {/* Récapitulatif dynamique du décompte OHADA (ordre exact) */}
                  {(totals.cascadeDiscounts.length > 0 || transportAmount > 0 || escomptePercent > 0 || advanceAmount > 0 || precompteRate > 0) && (
                    <div className="sm:col-span-2 p-3.5 bg-[#111522] text-white border border-white/10 rounded-2xl space-y-1.5 text-xs">
                      <div className="flex items-center justify-between pb-1.5 border-b border-white/10">
                        <span className="font-extrabold text-white">
                          Décompte facture (Norme SYSCOHADA)
                        </span>
                        <span className="text-[10px] font-bold text-[#111522] bg-[#ffdc45] px-2 py-0.5 rounded-full">
                          OHADA
                        </span>
                      </div>
                      <div className="flex justify-between text-[#c4c7d1]">
                        <span>Brut HT :</span>
                        <span className="font-mono font-bold text-white">{formatFCFA(totals.rawSubtotalHT)}</span>
                      </div>
                      {totals.cascadeDiscounts.map((step, idx) => {
                        const isLast = idx === totals.cascadeDiscounts.length - 1;
                        return (
                          <React.Fragment key={`ded-step-${idx}`}>
                            <div className="flex justify-between text-rose-300">
                              <span>
                                {totals.cascadeDiscounts.length === 1
                                  ? `Remise (${step.rate}%) :`
                                  : idx === 0
                                  ? `1ère Remise (${step.rate}%) :`
                                  : `${idx + 1}ème Remise (${step.rate}%) :`}
                              </span>
                              <span className="font-mono font-bold">- {formatFCFA(step.amount)}</span>
                            </div>
                            <div
                              className={`flex justify-between py-0.5 px-2 rounded border border-white/10 ${
                                isLast
                                  ? "bg-[#141a2b] text-[#ffdc45] font-extrabold"
                                  : "bg-white/5 text-[#e5e6ea] font-semibold"
                              }`}
                            >
                              <span>
                                {totals.cascadeDiscounts.length === 1 || isLast
                                  ? "Net commercial :"
                                  : `${idx + 1}er Net commercial :`}
                              </span>
                              <span className="font-mono">{formatFCFA(step.netAfter)}</span>
                            </div>
                          </React.Fragment>
                        );
                      })}
                      {totals.transportAmount > 0 && (
                        <div className="flex justify-between text-emerald-300">
                          <span>Transport (port HT) :</span>
                          <span className="font-mono font-bold">+ {formatFCFA(totals.transportAmount)}</span>
                        </div>
                      )}
                      {totals.escompteAmount > 0 && (
                        <>
                          <div className="flex justify-between text-rose-300">
                            <span>Escompte ({totals.escomptePercent}%) :</span>
                            <span className="font-mono font-bold">- {formatFCFA(totals.escompteAmount)}</span>
                          </div>
                          <div className="flex justify-between py-0.5 px-2 bg-[#141a2b] rounded text-[#c9d4ff] font-extrabold border border-white/10">
                            <span>Net financier :</span>
                            <span className="font-mono">{formatFCFA(totals.netFinancier)}</span>
                          </div>
                        </>
                      )}
                      {totals.advanceAmount > 0 && (
                        <div className="flex justify-between text-[#c9d4ff]">
                          <span>Avance :</span>
                          <span className="font-mono font-bold">- {formatFCFA(totals.advanceAmount)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-white font-bold border-t border-white/10 pt-1">
                        <span>Montant HT :</span>
                        <span className="font-mono">{formatFCFA(totals.subtotalHT)}</span>
                      </div>
                      <div className="flex justify-between text-[#c4c7d1]">
                        <span>TVA ({taxRate}%) :</span>
                        <span className="font-mono font-bold text-white">+ {formatFCFA(totals.taxAmount)}</span>
                      </div>
                      <div className="flex justify-between py-0.5 px-2 bg-[#141a2b] rounded text-white font-black border border-white/10">
                        <span>Montant TTC :</span>
                        <span className="font-mono">{formatFCFA(totals.totalTTC)}</span>
                      </div>
                      {totals.precompteAmount > 0 && (
                        <div className="flex justify-between text-[#ffdc45]">
                          <span>Précompte ({totals.precompteRate}%) :</span>
                          <span className="font-mono font-bold">- {formatFCFA(totals.precompteAmount)}</span>
                        </div>
                      )}
                      {totals.consignationAmount > 0 && (
                        <div className="flex justify-between text-emerald-300">
                          <span>Consignation :</span>
                          <span className="font-mono font-bold">+ {formatFCFA(totals.consignationAmount)}</span>
                        </div>
                      )}
                      <div className="flex justify-between text-white font-black pt-1.5 border-t border-white/15 text-sm">
                        <span>Net à payer :</span>
                        <span className="font-mono text-[#ffdc45]">{formatFCFA(totals.netToPay)}</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Références Bon de Commande / Marché */}
            <div ref={orderRefsRef} className="bg-white p-4 sm:p-5 rounded-3xl border border-[#e8e7e2] shadow-sm space-y-3">
              <button
                type="button"
                onClick={() => setShowOrderRefs(!showOrderRefs)}
                className="w-full py-2 px-3 rounded-2xl bg-[#f8f7f3] hover:bg-[#f2f0e8] border border-[#e4e2d9] text-xs font-bold text-[#111522] flex items-center justify-between transition cursor-pointer"
              >
                <span>
                  {UI.orderRefsToggle}
                </span>
                <span className="font-mono text-[#5f6571] text-sm">
                  {showOrderRefs ? "−" : "+"}
                </span>
              </button>

              {showOrderRefs && (
                <div className="p-4 rounded-2xl bg-[#f8f7f3] border border-[#e8e7e2] grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs animate-fade-in">
                  <div>
                    <label className="block font-semibold text-[#5f6571] mb-1">
                      {UI.poLabel}
                    </label>
                    <input
                      type="text"
                      value={poNumber}
                      onChange={(e) => setPoNumber(e.target.value)}
                      placeholder={UI.optionalPlaceholder}
                      className="w-full px-3 py-2 bg-white border border-[#e4e2d9] rounded-xl font-mono text-[#111522] focus:outline-none focus:border-[#111522]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5f6571] mb-1">
                      {UI.contractLabel}
                    </label>
                    <input
                      type="text"
                      value={contractNumber}
                      onChange={(e) => setContractNumber(e.target.value)}
                      placeholder={UI.optionalPlaceholder}
                      className="w-full px-3 py-2 bg-white border border-[#e4e2d9] rounded-xl font-mono text-[#111522] focus:outline-none focus:border-[#111522]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5f6571] mb-1">
                      {UI.vendorLabel}
                    </label>
                    <input
                      type="text"
                      value={vendorNumber}
                      onChange={(e) => setVendorNumber(e.target.value)}
                      placeholder={UI.optionalPlaceholder}
                      className="w-full px-3 py-2 bg-white border border-[#e4e2d9] rounded-xl font-mono text-[#111522] focus:outline-none focus:border-[#111522]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#5f6571] mb-1">
                      {UI.ltiLabel}
                    </label>
                    <input
                      type="text"
                      value={ltiNumber}
                      onChange={(e) => setLtiNumber(e.target.value)}
                      placeholder={UI.optionalPlaceholder}
                      className="w-full px-3 py-2 bg-white border border-[#e4e2d9] rounded-xl font-mono text-[#111522] focus:outline-none focus:border-[#111522]"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* CARTE TVA VARIABLE & RÉSUMÉ FINANCIER DANS LE FORMULAIRE */}
          <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#e8e7e2] shadow-[0_6px_24px_-6px_rgba(17,21,34,0.04)] space-y-4 no-print">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <label className="block text-sm font-extrabold text-[#111522]">
                  {UI.variableVatLabel}
                </label>
                <p className="text-xs text-[#697080]">
                  {UI.variableVatDesc}
                </p>
              </div>
              <div className="relative w-28 shrink-0">
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.1"
                  value={taxRate}
                  onChange={(e) => {
                    const val = parseFloat(e.target.value);
                    setTaxRate(Number.isNaN(val) ? 0 : Math.max(0, Math.min(100, val)));
                  }}
                  className="w-full pl-3 pr-7 py-2 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-sm font-mono font-extrabold text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-2 focus:ring-[#ffdc45]/30"
                />
                <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-[#697080]">
                  %
                </span>
              </div>
            </div>

            {/* Quick tax rate pills */}
            <div className="flex flex-wrap items-center gap-2">
              {quickTaxRates.map((rate) => {
                const active = Number(taxRate) === rate;
                return (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => setTaxRate(rate)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-mono font-bold transition active:scale-95 cursor-pointer ${
                      active
                        ? "bg-[#111522] text-[#ffdc45] shadow-sm"
                        : "bg-[#f8f7f3] text-[#5f6571] border border-[#e4e2d9] hover:bg-[#f2f0e8]"
                    }`}
                  >
                    {rate}%
                  </button>
                );
              })}
            </div>

            {/* Décompte financier en direct (ordre comptable OHADA pur, sans mélange de remise de ligne) */}
            <div className="p-4 rounded-2xl bg-[#f8f7f3] border border-[#e8e7e2] space-y-2 text-xs">
              <div className="flex justify-between text-[#5f6571]">
                <span>{UI.subtotalHT}</span>
                <span className="font-mono font-bold text-[#111522]">
                  {formatFCFA(totals.rawSubtotalHT)}
                </span>
              </div>

              {totals.cascadeDiscounts.map((step, idx) => {
                const isLast = idx === totals.cascadeDiscounts.length - 1;
                return (
                  <React.Fragment key={`sum-step-${idx}`}>
                    <div className="flex justify-between text-rose-600">
                      <span>
                        {totals.cascadeDiscounts.length === 1
                          ? `Remise (${step.rate}%)`
                          : idx === 0
                          ? `1ère Remise (${step.rate}%)`
                          : `${idx + 1}ème Remise (${step.rate}%)`}
                      </span>
                      <span className="font-mono font-bold">
                        - {formatFCFA(step.amount)}
                      </span>
                    </div>
                    <div className={`flex justify-between ${isLast ? "text-[#111522] font-bold" : "text-[#5f6571] font-semibold"}`}>
                      <span>
                        {totals.cascadeDiscounts.length === 1 || isLast
                          ? "Net commercial"
                          : `${idx + 1}er Net commercial`}
                      </span>
                      <span className="font-mono">{formatFCFA(step.netAfter)}</span>
                    </div>
                  </React.Fragment>
                );
              })}

              {totals.transportAmount > 0 && (
                <div className="flex justify-between text-[#111522]">
                  <span>Transport</span>
                  <span className="font-mono font-bold">
                    + {formatFCFA(totals.transportAmount)}
                  </span>
                </div>
              )}

              {totals.escompteAmount > 0 && (
                <>
                  <div className="flex justify-between text-rose-600">
                    <span>Escompte ({escomptePercent}%)</span>
                    <span className="font-mono font-bold">
                      - {formatFCFA(totals.escompteAmount)}
                    </span>
                  </div>
                  <div className="flex justify-between text-[#111522] font-bold">
                    <span>Net financier</span>
                    <span className="font-mono">{formatFCFA(totals.netFinancier)}</span>
                  </div>
                </>
              )}

              {totals.advanceAmount > 0 && (
                <div className="flex justify-between text-amber-700">
                  <span>Avance</span>
                  <span className="font-mono font-bold">
                    - {formatFCFA(totals.advanceAmount)}
                  </span>
                </div>
              )}

              {(totals.discountAmount > 0 || totals.transportAmount > 0 || totals.escompteAmount > 0 || totals.advanceAmount > 0) && (
                <div className="flex justify-between text-[#111522] font-bold pt-1 border-t border-[#e8e7e2]">
                  <span>Montant HT</span>
                  <span className="font-mono">{formatFCFA(totals.subtotalHT)}</span>
                </div>
              )}

              <div className="flex justify-between text-[#5f6571]">
                <span>{UI.vatLabel(taxRate)}</span>
                <span className="font-mono font-bold text-[#111522]">
                  + {formatFCFA(totals.taxAmount)}
                </span>
              </div>

              <div className="flex justify-between text-[#111522] font-bold pt-1.5 border-t border-[#e8e7e2]">
                <span>{UI.totalTTC}</span>
                <span className="font-mono">{formatFCFA(totals.totalTTC)}</span>
              </div>

              {totals.precompteAmount > 0 && (
                <div className="flex justify-between text-rose-600">
                  <span>Précompte ({precompteRate}%)</span>
                  <span className="font-mono font-bold">
                    - {formatFCFA(totals.precompteAmount)}
                  </span>
                </div>
              )}

              {totals.consignationAmount > 0 && (
                <div className="flex justify-between text-[#111522]">
                  <span>Consignation</span>
                  <span className="font-mono font-bold">
                    + {formatFCFA(totals.consignationAmount)}
                  </span>
                </div>
              )}

              <div className="pt-2.5 mt-1 border-t-2 border-[#e8e7e2] bg-[#111522] text-white px-3.5 py-2.5 rounded-xl flex items-center justify-between">
                <span className="text-sm font-extrabold text-white">
                  {invoiceType === "avoir"
                    ? UI.netCredit
                    : invoiceType === "proforma"
                    ? UI.netProforma
                    : UI.netPayable}
                </span>
                <span className="text-lg sm:text-xl font-black font-mono text-[#ffdc45] whitespace-nowrap">
                  {formatFCFA(totals.netToPay)}
                </span>
              </div>
            </div>
          </div>

          {/* BARRE FINALE D'ENREGISTREMENT EN BAS DU FORMULAIRE */}
          <div className="bg-white p-5 sm:p-6 rounded-3xl border border-[#e8e7e2] shadow-[0_6px_24px_-6px_rgba(17,21,34,0.04)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <button
              type="button"
              onClick={handleCancelInvoice}
              className="px-4 py-3 rounded-xl border border-[#e4e2d9] bg-white hover:bg-[#f2f0e8] text-[#111522] text-xs font-bold transition active:scale-95 text-center cursor-pointer"
            >
              {t.cancel || "Annuler"}
            </button>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleSave("brouillon")}
                className="px-4 py-3 rounded-xl border border-[#e4e2d9] bg-[#f8f7f3] hover:bg-[#f2f0e8] text-[#111522] text-xs font-bold transition active:scale-95 disabled:opacity-50 text-center cursor-pointer"
              >
                {UI.saveDraft}
              </button>

              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleSave("envoyee")}
                className="px-6 py-3.5 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-xs sm:text-sm font-extrabold shadow-lg shadow-[#ffdc45]/25 transition-all duration-150 active:scale-95 flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
              >
                <IconCheck className="w-4 h-4 text-[#111522]" />
                <span>
                  {isSaving
                    ? UI.saving
                    : editingInvoice
                    ? UI.saveChanges
                    : UI.saveInvoice}
                </span>
              </button>
            </div>
          </div>
        </div>

        {/* COLONNE DROITE : APERÇU OFFICIEL DU DOCUMENT EN DIRECT (PUR ET NET) */}
        <div
          className={`xl:col-span-6 xl:sticky xl:top-20 space-y-4 preview-print-column print:block print:w-full print:static print:p-0 ${
            mobileTab === "form" ? "hidden xl:block" : "block"
          }`}
        >
          {/* Barre d'outils du document : Modèles & Exportation rapide */}
          <div className="bg-white px-4 py-3 rounded-2xl border border-[#e8e7e2] shadow-sm flex flex-wrap items-center justify-between gap-2 no-print">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: "tpl-1", label: UI.tplStandard },
                { id: "tpl-2", label: UI.tplModern },
                { id: "tpl-3", label: UI.tplCorporate },
                { id: "tpl-4", label: UI.tplMinimal },
              ].map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setSelectedTemplateId(tpl.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold transition active:scale-95 cursor-pointer ${
                    selectedTemplateId === tpl.id
                      ? "bg-[#111522] text-[#ffdc45] shadow-sm"
                      : "bg-[#f2f0e8] hover:bg-[#e8e7e2] text-[#5f6571] hover:text-[#111522]"
                  }`}
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handlePrint}
                className="px-3 py-1.5 rounded-xl border border-[#e4e2d9] bg-white hover:bg-[#f8f7f3] text-[#111522] text-xs font-bold transition active:scale-95 flex items-center gap-1.5 cursor-pointer"
                title={t.printInvoice || "Imprimer"}
              >
                <IconPrinter className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{t.printInvoice || "Imprimer"}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                className="px-3 py-1.5 rounded-xl bg-[#111522] hover:bg-[#191f30] text-white text-xs font-bold transition active:scale-95 flex items-center gap-1.5 shadow-sm cursor-pointer"
                title={t.downloadPDF || "Télécharger PDF"}
              >
                <IconDownload className="w-3.5 h-3.5 text-[#ffdc45]" />
                <span className="hidden sm:inline">{t.downloadPDF || "Télécharger PDF"}</span>
              </button>
            </div>
          </div>

          <div className="w-full overflow-x-auto no-scrollbar print:overflow-visible">
            <InvoiceLivePreview
              invoice={previewInvoiceData}
              company={issuerCompany}
              templateId={selectedTemplateId}
              accentColor={issuerCompany.invoiceAccentColor}
            />
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* DIALOGUE DE CONFIRMATION ÉPURÉ APRÈS ENREGISTREMENT / MODIFICATION    */}
      {/* ===================================================================== */}
      <SuccessDialog
        isOpen={Boolean(savedInvoiceModal)}
        icon="check"
        title={t.dialogInvoiceSavedTitle || "Facture enregistrée"}
        message={
          savedInvoiceModal
            ? `${t.dialogInvoiceSavedDesc || "Votre facture a bien été enregistrée."} (${localizeDigits(savedInvoiceModal.invoice.number, lang)} · ${savedInvoiceModal.invoice.clientName})`
            : ""
        }
        badgeText={
          savedInvoiceModal
            ? `${t.netToPay || "Net à payer"} : ${formatMoneyLang(savedInvoiceModal.invoice.netToPay ?? savedInvoiceModal.invoice.totalTTC ?? 0, lang)}`
            : undefined
        }
        secondaryLabel={t.downloadPDF || "Télécharger PDF"}
        onSecondary={() => {
          if (!savedInvoiceModal) return;
          const inv = savedInvoiceModal.invoice;
          void downloadInvoicePdf(inv, {
            ...issuerCompany,
            invoiceTemplateId: inv.templateId || selectedTemplateId,
          });
          setSavedInvoiceModal(null);
          if (onNavigateToInvoices) onNavigateToInvoices();
        }}
        tertiaryLabel={t.printInvoice || "Imprimer"}
        onTertiary={() => {
          setSavedInvoiceModal(null);
          handlePrint();
        }}
        onClose={() => {
          setSavedInvoiceModal(null);
          if (onNavigateToInvoices) onNavigateToInvoices();
        }}
      />

      {/* Modale d'Aperçu A4 */}
      {mounted &&
        showPrintModal &&
        createPortal(
          <div className="fixed inset-0 z-[99999] overflow-y-auto no-print">
            <div
              className="fixed inset-0 bg-[#0c111d]/75 backdrop-blur-sm"
              onClick={() => setShowPrintModal(false)}
            />
            <div className="flex min-h-full items-center justify-center p-2 sm:p-4">
              <div className="relative rounded-3xl bg-[#f8f7f3] text-left shadow-2xl w-full max-w-4xl border border-[#e8e7e2] animate-fade-in flex flex-col max-h-[92vh]">
                <div className="flex items-center justify-between px-5 py-4 bg-[#111522] text-white border-b border-white/10 rounded-t-3xl shrink-0">
                  <div>
                    <h3 className="font-serif text-base sm:text-lg font-medium text-white">
                      Aperçu A4 — {invoiceNumber}
                    </h3>
                    <p className="text-xs text-[#b9bdc9]">
                      Mise en page officielle prête pour PDF ou impression
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setShowPrintModal(false);
                        setTimeout(() => handlePrint(), 150);
                      }}
                      className="px-4 py-2 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-xs font-bold transition active:scale-95 flex items-center gap-2 cursor-pointer"
                    >
                      <IconPrinter className="w-3.5 h-3.5 text-[#111522]" />
                      <span>Imprimer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowPrintModal(false)}
                      className="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center text-sm font-bold cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto modal-scrollbar p-3 sm:p-6 bg-[#edece6] flex justify-center">
                  <div className="w-full max-w-[210mm] shadow-2xl rounded-sm bg-white border border-[#dcdbd4] overflow-hidden">
                    <InvoiceLivePreview
                      invoice={previewInvoiceData}
                      company={issuerCompany}
                      templateId={selectedTemplateId}
                      accentColor={issuerCompany.invoiceAccentColor}
                      isCompact={false}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}
      {/* Dialogue de confirmation Téléchargement / Impression */}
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
