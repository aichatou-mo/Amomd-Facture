"use client";

import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import {
  CompanyProfile,
  DEFAULT_REGION_SETTINGS,
  AFRICAN_COUNTRIES,
  Invoice,
  RegionSettings,
  TeamActivityLog,
  TeamMember,
} from "@/lib/mock-data";
import { IconCheck, IconClose, IconSearch } from "./Icons";
import InvoiceLivePreview from "./InvoiceLivePreview";
import SuccessDialog from "./SuccessDialog";
import { useTranslation, Language } from "@/lib/i18n";
import { getSettingsExtraLabels } from "@/lib/settings-i18n";
import { AVAILABLE_LANGUAGES } from "./GlobeLanguageSelector";
import { formatFCFA } from "@/lib/money";
import {
  ACTIVITY_EVENT_NAME,
  readTeamActivities,
  recordTeamActivity,
} from "@/lib/activity-log";

interface SettingsPageProps {
  companies?: CompanyProfile[];
  activeCompany: CompanyProfile;
  invoices?: Invoice[];
  onSelectCompany?: (company: CompanyProfile) => void;
  onSaveCompany: (updated: CompanyProfile) => void;
  onAddCompany?: (newComp: CompanyProfile) => void;
  onDeleteCompany?: (id: string) => void;
  showToast: (msg: string) => void;
  onCreateInvoiceWithTemplate?: (templateId: string) => void;
}

// 4 tabs: Profil de l'entreprise, Modèles de facturation (dédié), Régional & Devises, Équipe & Accès
type TabId = "profile" | "templates" | "region" | "team";

const INVOICE_TEMPLATES = [
  {
    id: "tpl-1",
    name: "Modèle Standard",
    tag: "Classique",
    description: "Format sobre, officiel et conforme OHADA.",
    preview: "📄",
    color: "from-[#111522] to-[#191f30]",
  },
  {
    id: "tpl-2",
    name: "Modèle Moderne",
    tag: "Élégant",
    description: "En-tête stylisée et mise en valeur du logo.",
    preview: "💎",
    color: "from-[#111522] to-[#1d253d]",
  },
  {
    id: "tpl-3",
    name: "Modèle Entreprise",
    tag: "Corporate",
    description: "Bandeau sombre Bleu Nuit et colonnes nettes.",
    preview: "🏢",
    color: "from-[#0c111d] to-[#111522]",
  },
  {
    id: "tpl-4",
    name: "Modèle Minimaliste",
    tag: "Épuré",
    description: "Présentation aérée et typographie fluide.",
    preview: "📑",
    color: "from-[#111522] to-[#232b42]",
  },
];

const INVOICE_PALETTES = [
  { name: "Vert Émeraude (Signature)", hex: "#059669" },
  { name: "Vert Forêt", hex: "#15803D" },
  { name: "Teal Sahélien", hex: "#0D9488" },
  { name: "Bleu Nuit (Signature)", hex: "#111522" },
  { name: "Bleu Sahel", hex: "#1D4ED8" },
  { name: "Bleu Indigo", hex: "#4338CA" },
  { name: "Violet Impérial", hex: "#7C3AED" },
  { name: "Pourpre Royal", hex: "#9333EA" },
  { name: "Rouge Brique", hex: "#DC2626" },
  { name: "Bordeaux Sombre", hex: "#991B1B" },
  { name: "Or Safran", hex: "#D97706" },
  { name: "Jaune Or", hex: "#ffdc45" },
];

export function generateAccessCode(prefix: string = "AMF"): string {
  const clean = (prefix || "AMF").replace(/[^a-zA-Z0-9]/g, "").substring(0, 4).toUpperCase() || "AMF";
  const num1 = Math.floor(1000 + Math.random() * 9000);
  const num2 = Math.floor(100 + Math.random() * 900);
  return `${clean}-${num1}-${num2}`;
}

function getOrCreateOwnerAccessCode(company: CompanyProfile): string {
  const ownerPrefix =
    (company.shortName || company.name || "SARL")
      .replace(/[^a-zA-Z0-9]/g, "")
      .substring(0, 4)
      .toUpperCase() || "SARL";
  // Code déterministe basé sur l'identifiant unique de l'entreprise (stable après F5, déconnexion/reconnexion et multi-appareils)
  const seed = `${company.id || "default"}:${ownerPrefix}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) % 9000;
  }
  const digits = String(1000 + Math.abs(hash)).slice(0, 4);
  return `MASTER-${ownerPrefix}-${digits}`;
}

function buildDefaultTeam(company: CompanyProfile): TeamMember[] {
  const ownerName = company.signatory || company.name || "Titulaire du compte";
  const initials = (company.shortName || company.name || "PR").substring(0, 2).toUpperCase();
  const ownerCode = getOrCreateOwnerAccessCode(company);
  return [
    {
      id: "owner-tenant",
      name: ownerName,
      email: company.email || "contact@amomd-facture.com",
      role: "Chef d'entreprise",
      status: "Actif",
      avatarBg: "bg-[#111522]",
      avatarText: initials,
      lastActive: "En ligne maintenant",
      isOwner: true,
      accessCode: ownerCode,
      permissions: {
        canCreateInvoice: true,
        canDeleteInvoice: true,
        canValidatePayment: true,
        canEditSettings: true,
        canManageTeam: true,
        canViewReports: true,
        canExport: true,
      },
    },
  ];
}

export default function SettingsPage({
  activeCompany,
  invoices = [],
  onSaveCompany,
  showToast,
  onCreateInvoiceWithTemplate,
}: SettingsPageProps) {
  const { t, lang, setLang } = useTranslation();
  const S = getSettingsExtraLabels(lang);

  const tplUI = (() => {
    const map: Record<Language, {
      sectionTitle: string;
      standardBadge: string;
      activeLabel: string;
      selectLabel: string;
      previewLabel: string;
      previewBtn: string;
      saveBtn: string;
      createBtn: string;
      noticePrefix: string;
      noColorBold: string;
      noticeMid: string;
      legalBold: string;
      noticeMid2: string;
      signBold: string;
      noticeEnd: string;
      templates: Record<string, { name: string; tag: string; description: string }>;
      subtitle: string;
      selectedToast: (name: string) => string;
    }> = {
      fr: {
        sectionTitle: "Modèles professionnels standards",
        standardBadge: "Norme OHADA",
        activeLabel: "Modèle actif",
        selectLabel: "Sélectionner",
        previewLabel: "Aperçu",
        previewBtn: "Aperçu de la facture",
        saveBtn: "Enregistrer",
        createBtn: "Créer une facture",
        noticePrefix: "Mise en page sobre ",
        noColorBold: "sans couleur",
        noticeMid: " (noir & blanc professionnel). Les ",
        legalBold: "mentions légales et l'arrêté en toutes lettres",
        noticeMid2: " sont inclus automatiquement, avec un espace vierge pour votre ",
        signBold: "signature et cachet physique",
        noticeEnd: " après impression.",
        subtitle: "Choisissez simplement l'un des 4 modèles professionnels standards.",
        selectedToast: (name) => `✅ ${name} sélectionné !`,
        templates: {
          "tpl-1": { name: "Modèle Standard", tag: "Classique", description: "Format sobre, officiel et conforme OHADA." },
          "tpl-2": { name: "Modèle Moderne", tag: "Élégant", description: "En-tête stylisée et mise en valeur du logo." },
          "tpl-3": { name: "Modèle Entreprise", tag: "Corporate", description: "Bandeau sombre Bleu Nuit et colonnes nettes." },
          "tpl-4": { name: "Modèle Minimaliste", tag: "Épuré", description: "Présentation aérée et typographie fluide." },
        },
      },
      en: {
        sectionTitle: "Standard Professional Templates",
        standardBadge: "OHADA Standard",
        activeLabel: "Active template",
        selectLabel: "Select",
        previewLabel: "Preview",
        previewBtn: "Preview invoice",
        saveBtn: "Save",
        createBtn: "Create an invoice",
        noticePrefix: "Clean ",
        noColorBold: "monochrome",
        noticeMid: " layout (professional black & white). ",
        legalBold: "Legal notices and amount in words",
        noticeMid2: " are included automatically, with a blank space for your ",
        signBold: "physical signature and stamp",
        noticeEnd: " after printing.",
        subtitle: "Choose one of the 4 standard professional invoice layouts.",
        selectedToast: (name) => `✅ ${name} selected!`,
        templates: {
          "tpl-1": { name: "Standard Template", tag: "Classic", description: "Clean, official layout compliant with OHADA standards." },
          "tpl-2": { name: "Modern Template", tag: "Elegant", description: "Stylish header highlighting your company logo." },
          "tpl-3": { name: "Corporate Template", tag: "Corporate", description: "Dark navy sidebar and crisp structured columns." },
          "tpl-4": { name: "Minimalist Template", tag: "Clean", description: "Airy layout with refined, fluid typography." },
        },
      },
      ha: {
        sectionTitle: "Samfuran Faktora na Ƙwararru",
        standardBadge: "Ƙa'idar OHADA",
        activeLabel: "Samfurin da ke aiki",
        selectLabel: "Zaɓi",
        previewLabel: "Duba",
        previewBtn: "Duba faktora",
        saveBtn: "Ajiye",
        createBtn: "Ƙirƙiri faktora",
        noticePrefix: "Tsari mai tsabta ",
        noColorBold: "ba tare da launi ba",
        noticeMid: " (baƙi da fari). ",
        legalBold: "Bayanai na doka da jimilla a rubutu",
        noticeMid2: " ana haɗa su ta atomatik, tare da filin ",
        signBold: "sa hannu da hatimi",
        noticeEnd: " bayan bugawa.",
        subtitle: "Zaɓi ɗaya daga cikin samfuran faktora guda 4.",
        selectedToast: (name) => `✅ An zaɓi ${name}!`,
        templates: {
          "tpl-1": { name: "Samfurin Standard", tag: "Na gargajiya", description: "Tsari na hukuma mai sauƙi da bin ƙa'idar OHADA." },
          "tpl-2": { name: "Samfurin Zamani", tag: "Kyakkyawa", description: "Kanun shafi mai kyau da nuna tambarin kamfani." },
          "tpl-3": { name: "Samfurin Kamfani", tag: "Kamfani", description: "Banga mai duhu a gefe da tsararrun ginshiƙai." },
          "tpl-4": { name: "Samfurin Sauƙaƙƙe", tag: "Mai sauƙi", description: "Fili mai yalwa da rubutu mai kyau." },
        },
      },
      ar: {
        sectionTitle: "القوالب المهنية القياسية",
        standardBadge: "معيار OHADA",
        activeLabel: "القالب النشط",
        selectLabel: "اختيار",
        previewLabel: "معاينة",
        previewBtn: "معاينة الفاتورة",
        saveBtn: "حفظ",
        createBtn: "إنشاء فاتورة",
        noticePrefix: "تصميم أنيق ",
        noColorBold: "أحادي اللون",
        noticeMid: " (أبيض وأسود احترافي). ",
        legalBold: "البيانات القانونية والمبلغ بالحروف",
        noticeMid2: " تُضاف تلقائياً مع مساحة فارغة لـ ",
        signBold: "التوقيع والختم",
        noticeEnd: " بعد الطباعة.",
        subtitle: "اختر أحد القوالب الأربعة الاحترافية للفواتير.",
        selectedToast: (name) => `✅ تم اختيار ${name}!`,
        templates: {
          "tpl-1": { name: "القالب القياسي", tag: "كلاسيكي", description: "تصميم رسمي وبسيط متوافق مع معايير OHADA." },
          "tpl-2": { name: "القالب الحديث", tag: "أنيق", description: "ترويسة عصرية تُبرز شعار الشركة." },
          "tpl-3": { name: "قالب الشركات", tag: "مؤسسي", description: "شريط جانبي داكن وأعمدة منظمة بوضوح." },
          "tpl-4": { name: "القالب البسيط", tag: "بسيط", description: "تنسيق مريح وخطوط واضحة." },
        },
      },
      es: {
        sectionTitle: "Plantillas profesionales estándar",
        standardBadge: "Norma OHADA",
        activeLabel: "Plantilla activa",
        selectLabel: "Seleccionar",
        previewLabel: "Vista previa",
        previewBtn: "Vista previa de la factura",
        saveBtn: "Guardar",
        createBtn: "Crear una factura",
        noticePrefix: "Diseño sobrio ",
        noColorBold: "sin color",
        noticeMid: " (blanco y negro profesional). Las ",
        legalBold: "menciones legales y el importe en letras",
        noticeMid2: " se incluyen automáticamente, con espacio para ",
        signBold: "firma y sello físico",
        noticeEnd: " tras imprimir.",
        subtitle: "Elige una de las 4 plantillas profesionales estándar.",
        selectedToast: (name) => `✅ ¡${name} seleccionada!`,
        templates: {
          "tpl-1": { name: "Plantilla Estándar", tag: "Clásica", description: "Formato sobrio, oficial y conforme a OHADA." },
          "tpl-2": { name: "Plantilla Moderna", tag: "Elegante", description: "Encabezado estilizado destacando el logotipo." },
          "tpl-3": { name: "Plantilla Corporativa", tag: "Corporativa", description: "Banda lateral oscura y columnas definidas." },
          "tpl-4": { name: "Plantilla Minimalista", tag: "Limpia", description: "Presentación aireada y tipografía fluida." },
        },
      },
      pt: {
        sectionTitle: "Modelos profissionais padrão",
        standardBadge: "Norma OHADA",
        activeLabel: "Modelo ativo",
        selectLabel: "Selecionar",
        previewLabel: "Pré-visualizar",
        previewBtn: "Pré-visualizar fatura",
        saveBtn: "Guardar",
        createBtn: "Criar uma fatura",
        noticePrefix: "Layout sóbrio ",
        noColorBold: "sem cor",
        noticeMid: " (preto e branco profissional). As ",
        legalBold: "menções legais e o valor por extenso",
        noticeMid2: " são incluídos automaticamente, com espaço para ",
        signBold: "assinatura e carimbo físico",
        noticeEnd: " após impressão.",
        subtitle: "Escolha um dos 4 modelos profissionais padrão.",
        selectedToast: (name) => `✅ ${name} selecionado!`,
        templates: {
          "tpl-1": { name: "Modelo Padrão", tag: "Clássico", description: "Formato sóbrio, oficial e conforme OHADA." },
          "tpl-2": { name: "Modelo Moderno", tag: "Elegante", description: "Cabeçalho estilizado destacando o logótipo." },
          "tpl-3": { name: "Modelo Empresarial", tag: "Corporate", description: "Barra lateral escura e colunas organizadas." },
          "tpl-4": { name: "Modelo Minimalista", tag: "Limpo", description: "Apresentação arejada e tipografia fluida." },
        },
      },
      de: {
        sectionTitle: "Professionelle Standardvorlagen",
        standardBadge: "OHADA-Standard",
        activeLabel: "Aktive Vorlage",
        selectLabel: "Auswählen",
        previewLabel: "Vorschau",
        previewBtn: "Rechnungsvorschau",
        saveBtn: "Speichern",
        createBtn: "Rechnung erstellen",
        noticePrefix: "Schlichtes ",
        noColorBold: "monochromes",
        noticeMid: " Layout (professionelles Schwarz-Weiß). ",
        legalBold: "Rechtliche Hinweise und Betrag in Worten",
        noticeMid2: " sind automatisch enthalten, mit Platz für ",
        signBold: "Unterschrift und Stempel",
        noticeEnd: " nach dem Druck.",
        subtitle: "Wählen Sie eine der 4 professionellen Standardvorlagen.",
        selectedToast: (name) => `✅ ${name} ausgewählt!`,
        templates: {
          "tpl-1": { name: "Standardvorlage", tag: "Klassisch", description: "Schlichtes, offizielles OHADA-konformes Format." },
          "tpl-2": { name: "Moderne Vorlage", tag: "Elegant", description: "Stilvolle Kopfzeile mit Fokus auf Ihrem Logo." },
          "tpl-3": { name: "Business-Vorlage", tag: "Corporate", description: "Dunkle Seitenleiste und klare Spaltenstruktur." },
          "tpl-4": { name: "Minimalistische Vorlage", tag: "Schlicht", description: "Luftiges Layout mit klarer Typografie." },
        },
      },
      zh: {
        sectionTitle: "标准专业发票模板",
        standardBadge: "OHADA 标准",
        activeLabel: "当前启用",
        selectLabel: "选择",
        previewLabel: "预览",
        previewBtn: "预览发票",
        saveBtn: "保存",
        createBtn: "创建发票",
        noticePrefix: "简洁的",
        noColorBold: "单色黑白",
        noticeMid: "专业排版。",
        legalBold: "法律声明与大写金额",
        noticeMid2: "将自动包含，并预留",
        signBold: "手写签名与实体印章",
        noticeEnd: "位置。",
        subtitle: "从 4 款标准专业发票模板中选择一款。",
        selectedToast: (name) => `✅ 已选择 ${name}！`,
        templates: {
          "tpl-1": { name: "标准模板", tag: "经典", description: "简洁正式，符合 OHADA 会计准则。" },
          "tpl-2": { name: "现代模板", tag: "优雅", description: "精致页眉，突出展示企业徽标。" },
          "tpl-3": { name: "企业模板", tag: "商务", description: "深蓝侧栏与清晰表格布局。" },
          "tpl-4": { name: "极简模板", tag: "简约", description: "留白充裕，排版清爽流畅。" },
        },
      },
    };
    return map[lang] || map.fr;
  })();
  const [activeTab, setActiveTab] = useState<TabId>("profile");
  const [formData, setFormData] = useState<CompanyProfile>(activeCompany);
  const [teamMembers, setTeamMembers] = useState<TeamMember[]>(() => buildDefaultTeam(activeCompany));
  const resolveStandardTemplate = (tplId?: string) =>
    tplId && ["tpl-1", "tpl-2", "tpl-3", "tpl-4"].includes(tplId) ? tplId : "tpl-1";

  const [selectedTemplate, setSelectedTemplate] = useState<string>(
    resolveStandardTemplate(activeCompany.invoiceTemplateId)
  );
  const [accentColor, setAccentColor] = useState<string>(
    activeCompany.invoiceAccentColor || "#059669"
  );
  const [previewModalOpen, setPreviewModalOpen] = useState<boolean>(false);
  const [previewTemplateId, setPreviewTemplateId] = useState<string>(
    resolveStandardTemplate(activeCompany.invoiceTemplateId)
  );
  const previewInvoiceCardRef = useRef<HTMLDivElement>(null);
  const previewAreaRef = useRef<HTMLDivElement>(null);
  const [previewViewMode, setPreviewViewMode] = useState<"fit" | "full">("fit");
  const [previewScale, setPreviewScale] = useState<number>(1);
  const [mounted, setMounted] = useState<boolean>(false);
  const [profileJustSaved, setProfileJustSaved] = useState<boolean>(false);
  const [successDialog, setSuccessDialog] = useState<{
    title: string;
    message: string;
    badge?: string;
  } | null>(null);

  useEffect(() => {
    setMounted(true);
    try {
      const savedTeam = window.localStorage.getItem("izifacture_team_members");
      const owner = buildDefaultTeam(activeCompany)[0];
      if (savedTeam) {
        const parsed = JSON.parse(savedTeam) as TeamMember[];
        // Filtrer strictement toutes les données fictives / mock (Ibrahim Salifou, Aïchatou Garba, @sahel-tech.ne)
        const collaborators = parsed
          .filter(
            (m) =>
              !m.isOwner &&
              m.name !== "Amadou Diallo" &&
              m.name !== "Ibrahim Salifou" &&
              m.name !== "Aïchatou Garba" &&
              !m.email?.toLowerCase().includes("@sahel-tech.ne") &&
              m.id !== "team-2" &&
              m.id !== "team-3"
          )
          .map((m) => ({
            ...m,
            accessCode: m.accessCode || generateAccessCode(activeCompany.shortName || activeCompany.name || "COLLAB"),
          }));
        setTeamMembers([owner, ...collaborators]);
        window.localStorage.setItem("izifacture_team_members", JSON.stringify([owner, ...collaborators]));
      } else {
        setTeamMembers([owner]);
        window.localStorage.setItem("izifacture_team_members", JSON.stringify([owner]));
      }
    } catch { }
  }, [activeCompany]);

  useEffect(() => {
    if (!mounted) return;
    try {
      window.localStorage.setItem("izifacture_team_members", JSON.stringify(teamMembers));
    } catch { }
  }, [teamMembers, mounted]);

  useEffect(() => {
    const safeTpl = resolveStandardTemplate(activeCompany.invoiceTemplateId);
    setFormData(activeCompany);
    setSelectedTemplate(safeTpl);
    setPreviewTemplateId(safeTpl);
    setAccentColor(activeCompany.invoiceAccentColor || "#059669");
  }, [activeCompany]);

  // Verrouillage du défilement de l'arrière-plan quand la modale aperçu est ouverte
  useEffect(() => {
    if (previewModalOpen) {
      const originalOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = originalOverflow;
      };
    }
  }, [previewModalOpen]);

  // Calcul dynamique de l'échelle d'affichage pour une visibilité intégrale de la facture à 100% sans coupure
  useEffect(() => {
    if (!previewModalOpen) return;
    const calculateScale = () => {
      if (previewViewMode === "fit" && previewInvoiceCardRef.current && previewAreaRef.current) {
        const availableH = previewAreaRef.current.clientHeight - 24;
        const availableW = previewAreaRef.current.clientWidth - 24;
        const cardH = previewInvoiceCardRef.current.scrollHeight;
        const cardW = previewInvoiceCardRef.current.scrollWidth;

        if (availableH > 0 && cardH > 0 && cardW > 0) {
          const scaleH = availableH / cardH;
          const scaleW = availableW / cardW;
          const bestScale = Math.min(1, scaleH, scaleW);
          setPreviewScale(Math.max(0.42, Math.min(1, bestScale)));
        }
      } else {
        setPreviewScale(1);
      }
    };

    calculateScale();
    const timer = setTimeout(calculateScale, 60);
    window.addEventListener("resize", calculateScale);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("resize", calculateScale);
    };
  }, [previewModalOpen, previewViewMode, previewTemplateId]);

  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteName, setInviteName] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<TeamMember["role"]>("Lecteur");
  const [inviteAccessCode, setInviteAccessCode] = useState<string>(() =>
    generateAccessCode(activeCompany.shortName || activeCompany.name || "COLLAB")
  );
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [memberToDelete, setMemberToDelete] = useState<TeamMember | null>(null);
  const [activityLogs, setActivityLogs] = useState<TeamActivityLog[]>([]);
  const [activityFilter, setActivityFilter] = useState<"all" | TeamActivityLog["type"]>("all");

  // Synchronisation en temps réel du journal d'activité "Qui fait quoi"
  useEffect(() => {
    const refreshLogs = () => {
      setActivityLogs(readTeamActivities(activeCompany.id));
    };
    refreshLogs();
    window.addEventListener(ACTIVITY_EVENT_NAME, refreshLogs);
    window.addEventListener("storage", refreshLogs);
    return () => {
      window.removeEventListener(ACTIVITY_EVENT_NAME, refreshLogs);
      window.removeEventListener("storage", refreshLogs);
    };
  }, [activeCompany.id]);

  // État pour tester la connexion d'un collaborateur par son code d'accès
  const [isCodeLoginModalOpen, setIsCodeLoginModalOpen] = useState<boolean>(false);
  const [codeLoginInput, setCodeLoginInput] = useState<string>("");
  const [activeCollaboratorSession, setActiveCollaboratorSession] = useState<TeamMember | null>(null);
  const [codeLoginFeedback, setCodeLoginFeedback] = useState<{
    success: boolean;
    member?: TeamMember;
    message: string;
  } | null>(null);

  const logoInputRef = useRef<HTMLInputElement>(null);

  const [regionSettings, setRegionSettings] = useState<RegionSettings>(DEFAULT_REGION_SETTINGS);
  const [langDropdownOpen, setLangDropdownOpen] = useState(false);
  const [langSearch, setLangSearch] = useState("");
  const [countryDropdownOpen, setCountryDropdownOpen] = useState(false);
  const [countrySearch, setCountrySearch] = useState("");
  const langDropdownRef = useRef<HTMLDivElement>(null);
  const countryDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideDropdowns = (e: MouseEvent) => {
      if (langDropdownRef.current && !langDropdownRef.current.contains(e.target as Node)) {
        setLangDropdownOpen(false);
      }
      if (countryDropdownRef.current && !countryDropdownRef.current.contains(e.target as Node)) {
        setCountryDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideDropdowns);
    return () => document.removeEventListener("mousedown", handleOutsideDropdowns);
  }, []);

  const currentCountryInfo =
    AFRICAN_COUNTRIES.find(
      (c) => c.name.toLowerCase() === (formData.country || "Niger").toLowerCase()
    ) || AFRICAN_COUNTRIES[0];

  const handleInputChange = (field: keyof CompanyProfile, value: string | boolean | number) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const allowedMimes = ["image/png", "image/jpeg", "image/webp"];
    if (!allowedMimes.includes(file.type)) {
      showToast(
        lang === "en"
          ? "Unsupported format (PNG, JPEG or WebP only)"
          : "Format non supporté (PNG, JPEG ou WebP uniquement)"
      );
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      showToast(lang === "en" ? "Image too large (max 5 MB)" : "L'image est trop volumineuse (max 5 Mo)");
      return;
    }

    const applyLogo = (dataUrl: string) => {
      const updated: CompanyProfile = {
        ...formData,
        logoUrl: dataUrl,
        invoiceTemplateId: selectedTemplate,
        invoiceAccentColor: accentColor,
        showStamp: false,
        showStampOnInvoice: false,
        showBankDetailsOnInvoice: false,
        showLegalMentionsOnInvoice: true,
      };
      setFormData(updated);
      onSaveCompany(updated);
      showToast(lang === "en" ? "Company logo saved!" : "✅ Logo de l'entreprise enregistré !");
    };

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      if (!rawDataUrl) return;
      // Redimensionnement propre (max 360px) pour garantir la synchronisation Supabase et le cache local sans dépassement de quota
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 360;
          const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(24, Math.round(img.width * ratio));
          const h = Math.max(24, Math.round(img.height * ratio));
          const canvas = document.createElement("canvas");
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.clearRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            const optimized = canvas.toDataURL("image/png");
            applyLogo(optimized);
            return;
          }
        } catch {}
        applyLogo(rawDataUrl);
      };
      img.onerror = () => applyLogo(rawDataUrl);
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleCountryChange = (countryName: string) => {
    const found = AFRICAN_COUNTRIES.find((c) => c.name === countryName);
    if (found) {
      setFormData((prev) => ({ ...prev, country: found.name, city: prev.city || found.capital }));
      setRegionSettings((prev) => ({
        ...prev,
        country: found.name,
        city: found.capital,
        timezone: found.timezone,
      }));
      showToast(`Pays sélectionné : ${found.name}`);
    } else {
      setFormData((prev) => ({ ...prev, country: countryName }));
      showToast(`Pays sélectionné : ${countryName}`);
    }
  };

  const handleSave = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!formData.name.trim()) {
      showToast(lang === "en" ? "Company name is required." : "La raison sociale est obligatoire.");
      return;
    }
    const updatedCompany: CompanyProfile = {
      ...formData,
      name: formData.name.trim(),
      invoiceTemplateId: selectedTemplate,
      invoiceAccentColor: accentColor,
      stampUrl: undefined,
      bankAccount: undefined,
      showStamp: false,
      showStampOnInvoice: false,
      showBankDetailsOnInvoice: false,
      showLegalMentionsOnInvoice: true,
      profileConfigured: true,
    };
    setFormData(updatedCompany);
    onSaveCompany(updatedCompany);
    setProfileJustSaved(true);
    setSuccessDialog({
      title: "Paramètres mis à jour",
      message:
        "Vos nouvelles informations d'entreprise ont bien été enregistrées. Elles apparaîtront sur vos prochaines factures.",
    });
  };

  const handleLanguageChange = (newLanguage: Language) => {
    setLang(newLanguage);
    const selectedLangObj = AVAILABLE_LANGUAGES.find((l) => l.code === newLanguage);
    showToast(`✅ Langue activée : ${selectedLangObj?.nativeName || newLanguage.toUpperCase()}`);
  };

  // Team management avec Code d'Accès Unique
  const handleCopyAccessCode = (code: string, memberName: string) => {
    if (!code) return;
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    showToast(`📋 Code d'accès (${code}) copié pour ${memberName} !`);
    setTimeout(() => setCopiedCode(null), 2500);
  };

  const handleClearDemoMembers = () => {
    const owner = buildDefaultTeam(activeCompany)[0];
    setTeamMembers([owner]);
    try {
      window.localStorage.setItem("izifacture_team_members", JSON.stringify([owner]));
    } catch { }
    showToast("🧹 Collaborateurs fictifs effacés : seul votre compte principal est conservé.");
  };

  const handleOpenInviteModal = () => {
    setInviteAccessCode(generateAccessCode(activeCompany.shortName || activeCompany.name || "COLLAB"));
    setIsInviteModalOpen(true);
  };

  const handleInviteMember = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteName.trim() || !inviteEmail.trim()) return;
    const finalCode = inviteAccessCode || generateAccessCode(activeCompany.shortName || activeCompany.name || "COLLAB");
    const newMember: TeamMember = {
      id: `mem-${Date.now()}`,
      name: inviteName.trim(),
      email: inviteEmail.trim(),
      role: inviteRole,
      status: "Actif",
      avatarBg: "bg-purple-600",
      avatarText: inviteName.trim().substring(0, 2).toUpperCase(),
      lastActive: "Code d'accès actif",
      accessCode: finalCode,
      permissions: {
        canCreateInvoice: inviteRole !== "Lecteur",
        canDeleteInvoice: false,
        canValidatePayment: inviteRole === "Comptable",
        canEditSettings: false,
        canManageTeam: false,
        canViewReports: inviteRole !== "Facturier / Commercial",
        canExport: true,
      },
    };
    setTeamMembers((prev) => [...prev, newMember]);
    setIsInviteModalOpen(false);
    setInviteName("");
    setInviteEmail("");
    setInviteRole("Lecteur");
    setInviteAccessCode(generateAccessCode(activeCompany.shortName || activeCompany.name || "COLLAB"));
    showToast(`✅ Collaborateur ajouté ! Code d'accès unique : ${finalCode}`);
  };

  const handleRemoveMember = (memberId: string) => {
    const member = teamMembers.find((m) => m.id === memberId);
    if (member?.isOwner) {
      showToast("❌ Le propriétaire du compte ne peut pas être supprimé.");
      return;
    }
    setTeamMembers((prev) => prev.filter((m) => m.id !== memberId));
    setMemberToDelete(null);
    showToast(`✅ ${member?.name || "Membre"} retiré de l'équipe.`);
  };

  const handleToggleMemberStatus = (memberId: string) => {
    setTeamMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId && !m.isOwner) {
          const newStatus = m.status === "Actif" ? "Suspendu" : "Actif";
          showToast(`${m.name} → ${newStatus}`);
          return { ...m, status: newStatus };
        }
        return m;
      })
    );
  };

  const handleTogglePermission = (
    memberId: string,
    permKey: keyof NonNullable<TeamMember["permissions"]>
  ) => {
    setTeamMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId && !m.isOwner) {
          const current = m.permissions || {
            canCreateInvoice: false,
            canDeleteInvoice: false,
            canValidatePayment: false,
            canEditSettings: false,
            canManageTeam: false,
            canViewReports: false,
            canExport: false,
          };
          const nextPerms = { ...current, [permKey]: !current[permKey] };
          showToast(`Autorisations mises à jour pour ${m.name}`);
          return { ...m, permissions: nextPerms };
        }
        return m;
      })
    );
  };

  const handleVerifyCodeLogin = (codeToVerify?: string) => {
    const raw = (codeToVerify || codeLoginInput).trim().toUpperCase();
    if (!raw) {
      setCodeLoginFeedback({
        success: false,
        message: "Veuillez saisir le code d'accès collaborateur.",
      });
      return;
    }
    const found = teamMembers.find(
      (m) => (m.accessCode || "").toUpperCase() === raw
    );
    if (found) {
      setCodeLoginFeedback({
        success: true,
        member: found,
        message: `✅ Code vérifié avec succès ! Collaborateur identifié : ${found.name} (${found.role}).`,
      });
      setActiveCollaboratorSession(found);
      showToast(`Session active pour ${found.name} (${found.role})`);
    } else {
      setCodeLoginFeedback({
        success: false,
        message: `❌ Code « ${raw} » non reconnu. Vérifiez le format (ex: SARL-1234-567) ou demandez un code à l'administrateur.`,
      });
    }
  };

  // Input styles
  const inputCls =
    "w-full px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-sm text-[#111522] placeholder:text-[#808392] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-2 focus:ring-[#ffdc45]/40 transition duration-150";
  const labelCls = "block text-xs font-bold text-[#111522] mb-1.5";

  // Section Header inside Cards
  const SectionHeader = ({ title, subtitle }: { title: string; subtitle: string }) => (
    <div className="pb-3 mb-4 border-b border-[#edece6]">
      <h2 className="text-base sm:text-lg font-serif font-medium text-[#111522] tracking-tight">{title}</h2>
      <p className="text-xs text-[#697080] mt-0.5">{subtitle}</p>
    </div>
  );

  const handleSaveTemplateSettings = () => {
    const safeTpl = resolveStandardTemplate(selectedTemplate);
    const updated: CompanyProfile = {
      ...formData,
      invoiceTemplateId: safeTpl,
      invoiceAccentColor: accentColor,
      stampUrl: undefined,
      bankAccount: undefined,
      showStamp: false,
      showStampOnInvoice: false,
      showBankDetailsOnInvoice: false,
      showLegalMentionsOnInvoice: true,
      profileConfigured: true,
    };
    setFormData(updated);
    onSaveCompany(updated);
    const tplName = INVOICE_TEMPLATES.find((x) => x.id === safeTpl)?.name || "Modèle Standard";
    setSuccessDialog({
      title: "Modèle mis à jour",
      message: `Le ${tplName} a bien été enregistré. Toutes vos factures, PDF et impressions utiliseront automatiquement ce modèle.`,
    });
  };

  const tabs: { id: TabId; label: string; icon: string; desc: string }[] = [
    {
      id: "profile",
      label: t.tabCompanyProfile || "Profil de l'entreprise",
      icon: "🏢",
      desc: lang === "en" ? "Company identity, address, contact & logo" : "Identité légale, coordonnées & logo",
    },
    {
      id: "templates",
      label: t.tabInvoiceTemplates || "Modèles de facturation",
      icon: "📄",
      desc: lang === "en" ? "Choose OHADA compliant invoice template layout" : "Choisissez la mise en page de vos factures conformes OHADA",
    },
    {
      id: "region",
      label: t.tabRegionCalendar || "Régional & Devises",
      icon: "🌍",
      desc: lang === "en" ? "Country, currency (FCFA), VAT rates and language" : "Pays de facturation, devise FCFA, TVA et langue",
    },
    {
      id: "team",
      label: t.tabTeamAccess || "Équipe & Accès",
      icon: "👥",
      desc: lang === "en" ? "Collaborators, access permissions and invitations" : "Collaborateurs autorisés, rôles et gestion de l'équipe",
    },
  ];

  return (
    <div className="space-y-5 animate-fade-in pb-20 lg:pb-8">
      {/* TOP PAGE HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div>
          <h1 className="text-2xl sm:text-3xl font-serif font-medium text-[#111522] tracking-tight">
            {t.settingsTitle}
          </h1>
          <p className="text-xs sm:text-sm text-[#697080] mt-1">
            {t.settingsSubtitle}
          </p>
        </div>
      </div>

      {/* BARRE D'ONGLETS DIRECTE — ACCÈS EN 1 CLIC, SANS FLÈCHES NI CADRES INTERMÉDIAIRES */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1.5 border-b border-[#e8e7e2]">
        {tabs.map((tab) => {
          const isCurrent = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 rounded-2xl text-xs sm:text-sm font-extrabold flex items-center gap-2 transition-all duration-150 active:scale-95 shrink-0 cursor-pointer ${isCurrent
                ? "bg-[#111522] text-white shadow-md shadow-[#111522]/15 ring-2 ring-[#ffdc45]/45"
                : "bg-white text-[#5f6571] hover:text-[#111522] hover:bg-[#f2f0e8] border border-[#e8e7e2]"
                }`}
            >
              <span className="text-base">{tab.icon}</span>
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="space-y-5 animate-fade-in">

        {/* =========================================== */}
        {/* TAB 1: PROFIL DE L'ENTREPRISE + MODÈLES    */}
        {/* =========================================== */}
        {activeTab === "profile" && (
          <form onSubmit={handleSave} className="space-y-5 animate-fade-in">

            {/* CARD 1: Identité */}
            <div className="bg-white p-5 sm:p-6 rounded-2xl border border-[#e8e7e2] shadow-[0_4px_20px_-4px_rgba(17,21,34,0.04)]">
              <SectionHeader
                title={t.companyIdentityTitle}
                subtitle={t.companyIdentityDesc}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>{t.legalNameLabel} *</label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) => handleInputChange("name", e.target.value)}
                    placeholder="Ex: AMOMD FACTURE SARL"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>{S.rccmLabel}</label>
                  <input
                    type="text"
                    value={formData.rccm || ""}
                    onChange={(e) => handleInputChange("rccm", e.target.value)}
                    placeholder="Ex: RCCM-NI-NIA-2024-B-1234"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className={labelCls}>{t.headquartersAddressLabel}</label>
                  <input
                    type="text"
                    value={formData.address || ""}
                    onChange={(e) => handleInputChange("address", e.target.value)}
                    placeholder="Ex: Quartier Plateau, Rue 12"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>{t.cityLabel || "Ville"}</label>
                  <input
                    type="text"
                    value={formData.city || ""}
                    onChange={(e) => handleInputChange("city", e.target.value)}
                    placeholder={`Ex: ${currentCountryInfo.capital}`}
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>{lang === "en" ? "Tax ID (NIF)" : lang === "ar" ? "رقم التعريف الضريبي (NIF)" : "NIF (Numéro Fiscal)"}</label>
                  <input
                    type="text"
                    value={formData.nif || ""}
                    onChange={(e) => handleInputChange("nif", e.target.value)}
                    placeholder="54291/R"
                    className={`${inputCls} font-mono`}
                  />
                </div>

                <div>
                  <label className={labelCls}>{lang === "en" ? "Short Code / Acronym" : lang === "ar" ? "الاختصار / الاسم المختصر" : "Sigle / Nom Court (Facture)"}</label>
                  <input
                    type="text"
                    value={formData.shortName || ""}
                    onChange={(e) => handleInputChange("shortName", e.target.value)}
                    placeholder="AMF, STS..."
                    className={`${inputCls} font-bold`}
                  />
                </div>
              </div>
            </div>

            {/* CARD 2: Coordonnées (sans RIB ni Mobile Money) */}
            <div className="bg-white p-4 sm:p-6 rounded-2xl border border-[#e8e7e2] shadow-[0_4px_20px_-4px_rgba(17,21,34,0.04)]">
              <SectionHeader
                title={t.contactDetailsTitle}
                subtitle={t.contactDetailsDesc}
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>{t.billingEmailLabel}</label>
                  <input
                    type="email"
                    value={formData.email || ""}
                    onChange={(e) => handleInputChange("email", e.target.value)}
                    placeholder="contact@monentreprise.com"
                    className={inputCls}
                  />
                </div>

                <div>
                  <label className={labelCls}>{t.businessPhoneLabel}</label>
                  <input
                    type="tel"
                    value={formData.phone || ""}
                    onChange={(e) => handleInputChange("phone", e.target.value)}
                    placeholder="+227 77 06 38 37"
                    className={`${inputCls} font-mono`}
                  />
                </div>
              </div>
            </div>

            {/* CARD 3: Logo officiel de l'entreprise (sans cachet numérique) */}
            <div className="bg-white p-4 sm:p-6 rounded-2xl border border-[#e8e7e2] shadow-[0_4px_20px_-4px_rgba(17,21,34,0.04)]">
              <SectionHeader
                title={t.companyLogoLabel || "Logo de l'entreprise"}
                subtitle={S.logoSubtitle}
              />
              <div className="p-4 bg-[#f8f7f3] border border-[#e8e7e2] rounded-xl flex flex-col sm:flex-row sm:items-center gap-4">
                <div className="w-16 h-16 rounded-xl border-2 border-white bg-white flex items-center justify-center overflow-hidden shrink-0 shadow-sm">
                  {formData.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={formData.logoUrl}
                      alt="Logo"
                      className="max-h-full max-w-full object-contain"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                    />
                  ) : (
                    <span className="text-xs font-mono font-bold text-[#808392]">{formData.shortName || "LOGO"}</span>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <span className="font-extrabold text-[#111522] block text-xs sm:text-sm">
                    {t.companyLogoLabel || "Logo de l'entreprise"}
                  </span>
                  <span className="text-[11px] text-[#697080] block mb-2.5">{S.logoHint}</span>
                  <input type="file" ref={logoInputRef} onChange={handleLogoUpload} accept="image/*" className="hidden" />
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => logoInputRef.current?.click()}
                      className="px-3.5 py-2 bg-[#111522] hover:bg-[#191f30] text-white text-xs font-bold rounded-xl transition active:scale-95 shadow-xs cursor-pointer"
                    >
                      {formData.logoUrl ? (lang === "en" ? "Change logo" : "Changer le logo") : (t.uploadLogoBtn || "Importer un logo")}
                    </button>
                    {formData.logoUrl && (
                      <button
                        type="button"
                        onClick={() => {
                          const updated = { ...formData, logoUrl: "" };
                          setFormData(updated);
                          onSaveCompany(updated);
                        }}
                        className="px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-xs text-rose-600 hover:bg-rose-100 font-semibold transition active:scale-95 cursor-pointer"
                      >
                        {t.removeLogoBtn || "Supprimer"}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom Action Profil */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-3 pt-2">
              {profileJustSaved && onCreateInvoiceWithTemplate && (
                <button
                  type="button"
                  onClick={() => onCreateInvoiceWithTemplate(selectedTemplate)}
                  className="w-full sm:w-auto px-5 py-3 rounded-xl bg-[#111522] hover:bg-[#191f30] text-[#ffdc45] font-extrabold text-xs sm:text-sm transition active:scale-95 inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                >
                  <span>📝</span>
                  <span>{S.createInvoiceNow}</span>
                </button>
              )}
              <button
                type="submit"
                className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] font-extrabold text-xs sm:text-sm shadow-md shadow-[#ffdc45]/20 transition active:scale-95 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <IconCheck className="w-4 h-4 text-[#111522]" />
                <span>{t.saveSettings}</span>
              </button>
            </div>
          </form>
        )}

        {/* =========================================== */}
        {/* TAB 2: MODÈLES DE FACTURATION (SIMPLE : 4 MODÈLES STANDARDS) */}
        {/* =========================================== */}
        {activeTab === "templates" && (
          <div className="space-y-5 animate-fade-in w-full">
            <div className="bg-white p-4 sm:p-7 rounded-2xl border border-[#e8e7e2] shadow-[0_4px_20px_-4px_rgba(17,21,34,0.04)] space-y-5 sm:space-y-6">
              {/* Header de la page */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#edece6]">
                <div>
                  <h2 className="text-lg sm:text-xl font-serif font-medium text-[#111522] tracking-tight flex items-center gap-2">
                    <span>📄</span>
                    <span>{t.tabInvoiceTemplates || "Modèles de facturation"}</span>
                  </h2>
                  <p className="text-xs sm:text-sm text-[#697080] mt-0.5">
                    {tplUI.subtitle}
                  </p>
                </div>
                <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-[#fff0a6] text-[#453700] border border-[#ffe36a]">
                    <span className="w-2 h-2 rounded-full bg-[#111522] animate-pulse" />
                    <span>
                      {tplUI.templates[selectedTemplate]?.name || tplUI.templates["tpl-1"].name}
                    </span>
                  </span>
                </div>
              </div>

              {/* 1. Grille des 4 modèles professionnels standards */}
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#111522] flex items-center gap-1.5">
                    <span>✨</span>
                    <span>{tplUI.sectionTitle}</span>
                  </span>
                  <span className="text-[11px] text-[#697080] font-medium">{tplUI.standardBadge}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {INVOICE_TEMPLATES.map((tpl) => {
                    const isSelected = selectedTemplate === tpl.id;
                    const locTpl = tplUI.templates[tpl.id] || {
                      name: tpl.name,
                      tag: tpl.tag,
                      description: tpl.description,
                    };
                    return (
                      <div
                        key={tpl.id}
                        onClick={() => {
                          setSelectedTemplate(tpl.id);
                          setPreviewTemplateId(tpl.id);
                          const updatedComp: CompanyProfile = {
                            ...formData,
                            invoiceTemplateId: tpl.id,
                            invoiceAccentColor: accentColor,
                            stampUrl: undefined,
                            bankAccount: undefined,
                            showStamp: false,
                            showStampOnInvoice: false,
                            showBankDetailsOnInvoice: false,
                            showLegalMentionsOnInvoice: true,
                            profileConfigured: true,
                          };
                          setFormData(updatedComp);
                          onSaveCompany(updatedComp);
                          showToast(tplUI.selectedToast(locTpl.name));
                        }}
                        className={`p-4 rounded-2xl border-2 transition-all duration-150 active:scale-95 cursor-pointer text-left flex flex-col justify-between group ${isSelected
                          ? "bg-[#111522] text-white border-[#ffdc45] shadow-xl ring-2 ring-[#ffdc45]/35"
                          : "bg-white text-[#111522] border-[#e8e7e2] hover:border-[#111522] hover:bg-[#f8f7f3] shadow-[0_4px_20px_-4px_rgba(17,21,34,0.04)]"
                          }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-2.5">
                            <span className="text-2xl">{tpl.preview}</span>
                            <span
                              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${isSelected
                                ? "bg-[#ffdc45]/20 text-[#ffdc45] border-[#ffdc45]/35"
                                : "bg-[#f2f0e8] text-[#5f6571] border-[#e4e2d9]"
                                }`}
                            >
                              {locTpl.tag}
                            </span>
                          </div>
                          <h3
                            className={`font-extrabold text-sm sm:text-base tracking-tight ${isSelected ? "text-white" : "text-[#111522]"
                              }`}
                          >
                            {locTpl.name}
                          </h3>
                          <p
                            className={`text-xs mt-1.5 leading-relaxed ${isSelected ? "text-[#c4c7d1]" : "text-[#697080]"
                              }`}
                          >
                            {locTpl.description}
                          </p>
                        </div>

                        <div
                          className={`pt-3 mt-3 border-t text-[11px] font-bold flex items-center justify-between ${isSelected
                            ? "border-white/10 text-[#ffdc45]"
                            : "border-[#edece6] text-[#697080] group-hover:text-[#111522]"
                            }`}
                        >
                          <span className="flex items-center gap-1.5">
                            {isSelected ? (
                              <>
                                <span className="w-1.5 h-1.5 rounded-full bg-[#ffdc45] animate-pulse" />
                                <span>{tplUI.activeLabel}</span>
                              </>
                            ) : (
                              <span>{tplUI.selectLabel}</span>
                            )}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewTemplateId(tpl.id);
                              setPreviewModalOpen(true);
                            }}
                            className={`px-2 py-0.5 rounded-lg text-[10.5px] font-bold transition ${
                              isSelected
                                ? "bg-white/15 text-white hover:bg-white/25"
                                : "bg-[#f2f0e8] text-[#111522] hover:bg-[#e8e7e2]"
                            }`}
                          >
                            👁️ {tplUI.previewLabel}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Information sobre sur les mentions automatiques */}
              <div className="p-3.5 rounded-xl bg-[#f8f7f3] border border-[#e4e2d9] text-xs text-[#111522] flex items-start gap-2.5">
                <span className="text-base shrink-0">✓</span>
                <p className="leading-relaxed">
                  {tplUI.noticePrefix}<strong>{tplUI.noColorBold}</strong>{tplUI.noticeMid}<strong>{tplUI.legalBold}</strong>{tplUI.noticeMid2}<strong>{tplUI.signBold}</strong>{tplUI.noticeEnd}
                </p>
              </div>

              {/* 3. Actions & Sauvegarde */}
              <div className="pt-4 border-t border-[#edece6] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setPreviewTemplateId(selectedTemplate);
                    setPreviewModalOpen(true);
                  }}
                  className="px-4 py-2.5 rounded-xl border border-[#e4e2d9] bg-white hover:bg-[#f2f0e8] text-[#111522] text-xs font-bold transition active:scale-95 inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                >
                  <span>👁️</span>
                  <span>{tplUI.previewBtn}</span>
                </button>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleSaveTemplateSettings}
                    className="px-5 py-2.5 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-xs sm:text-sm font-extrabold shadow-md shadow-[#ffdc45]/20 transition active:scale-95 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <IconCheck className="w-4 h-4 text-[#111522]" />
                    <span>{tplUI.saveBtn}</span>
                  </button>
                  {onCreateInvoiceWithTemplate && (
                    <button
                      type="button"
                      onClick={() => {
                        handleSaveTemplateSettings();
                        onCreateInvoiceWithTemplate(selectedTemplate);
                      }}
                      className="px-5 py-2.5 rounded-xl bg-[#111522] hover:bg-[#191f30] text-[#ffdc45] text-xs sm:text-sm font-extrabold transition active:scale-95 inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                    >
                      <span>📝 {tplUI.createBtn}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* =========================================== */}
        {/* TAB 3: RÉGIONAL & DEVISES + LANGUE         */}
        {/* =========================================== */}
        {activeTab === "region" && (
          <div className="bg-white p-5 sm:p-7 rounded-3xl border border-[#e8e7e2] shadow-[0_8px_30px_-8px_rgba(17,21,34,0.05)] space-y-6 animate-fade-in">
            <SectionHeader
              title={t.regionalSettingsTitle}
              subtitle={t.regionalSettingsDesc}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-sm">
              {/* 1. Langue — clic + recherche ou choix direct */}
              <div ref={langDropdownRef} className="relative">
                <label className={labelCls}>{t.languageLabel || "Langue de l'application"}</label>
                <button
                  type="button"
                  onClick={() => {
                    setLangDropdownOpen(!langDropdownOpen);
                    setCountryDropdownOpen(false);
                  }}
                  className="w-full px-3.5 py-2.5 bg-white border border-[#e4e2d9] hover:border-[#111522] rounded-xl text-left flex items-center justify-between transition shadow-2xs cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-[#111522] text-[#ffdc45] font-mono text-[10px] font-extrabold uppercase">
                      {lang}
                    </span>
                    <span className="font-bold text-[#111522] truncate">
                      {AVAILABLE_LANGUAGES.find((l) => l.code === lang)?.nativeName || "Français"}
                    </span>
                  </div>
                  <svg className={`w-4 h-4 text-[#697080] transition-transform ${langDropdownOpen ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>

                {langDropdownOpen && (
                  <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl border border-[#e8e7e2] shadow-2xl z-40 overflow-hidden animate-scale-up">
                    <div className="p-2.5 border-b border-[#edece6]">
                      <div className="relative">
                        <IconSearch className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#808392]" />
                        <input
                          type="text"
                          autoFocus
                          value={langSearch}
                          onChange={(e) => setLangSearch(e.target.value)}
                          placeholder={S.searchLangPlaceholder}
                          className="w-full pl-8 pr-3 py-2 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-xs text-[#111522] placeholder-[#808392] focus:bg-white focus:outline-none focus:border-[#111522]"
                        />
                      </div>
                    </div>
                    <div className="max-h-60 overflow-y-auto p-1.5 space-y-1">
                      {AVAILABLE_LANGUAGES.filter((l) => {
                        const q = langSearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          l.nativeName.toLowerCase().includes(q) ||
                          l.code.toLowerCase().includes(q) ||
                          l.region.toLowerCase().includes(q)
                        );
                      }).map((l) => {
                        const isSelected = lang === l.code;
                        return (
                          <button
                            key={l.code}
                            type="button"
                            onClick={() => {
                              handleLanguageChange(l.code);
                              setLangSearch("");
                              setLangDropdownOpen(false);
                            }}
                            className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition ${isSelected
                              ? "bg-[#111522] text-white"
                              : "text-[#5f6571] hover:bg-[#f8f7f3] hover:text-[#111522]"
                              }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span
                                className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-extrabold uppercase ${isSelected ? "bg-[#ffdc45] text-[#111522]" : "bg-[#f2f0e8] text-[#5f6571]"
                                  }`}
                              >
                                {l.code}
                              </span>
                              <span className="font-bold">{l.nativeName}</span>
                            </div>
                            {isSelected && <IconCheck className="w-4 h-4 text-[#ffdc45]" />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>

              {/* 2. Pays — clic + recherche libre, sans NE/BF ni TVA fixe */}
              <div ref={countryDropdownRef} className="relative">
                <label className={labelCls}>{t.countryLabel || "Pays"} *</label>
                <button
                  type="button"
                  onClick={() => {
                    setCountryDropdownOpen(!countryDropdownOpen);
                    setLangDropdownOpen(false);
                  }}
                  className="w-full px-3.5 py-2.5 bg-white border border-[#e4e2d9] hover:border-[#111522] rounded-xl text-left flex items-center justify-between transition shadow-2xs cursor-pointer"
                >
                  <span className="font-bold text-[#111522] truncate">
                    {formData.country || S.selectCountryFallback}
                  </span>
                  <svg className={`w-4 h-4 text-[#697080] transition-transform ${countryDropdownOpen ? "rotate-180" : ""}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>

                {countryDropdownOpen && (
                  <div className="absolute left-0 right-0 mt-2 bg-white rounded-2xl border border-[#e8e7e2] shadow-2xl z-40 overflow-hidden animate-scale-up">
                    <div className="p-2.5 border-b border-[#edece6]">
                      <div className="relative">
                        <IconSearch className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#808392]" />
                        <input
                          type="text"
                          autoFocus
                          value={countrySearch}
                          onChange={(e) => setCountrySearch(e.target.value)}
                          placeholder={S.searchCountryPlaceholder}
                          className="w-full pl-8 pr-3 py-2 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-xs text-[#111522] placeholder-[#808392] focus:bg-white focus:outline-none focus:border-[#111522]"
                        />
                      </div>
                    </div>
                    <div className="max-h-60 overflow-y-auto p-1.5 space-y-1">
                      {AFRICAN_COUNTRIES.filter((ct) => {
                        const q = countrySearch.trim().toLowerCase();
                        if (!q) return true;
                        return (
                          ct.name.toLowerCase().includes(q) ||
                          ct.capital.toLowerCase().includes(q)
                        );
                      }).map((ct) => {
                        const isSelected =
                          (formData.country || "").toLowerCase() === ct.name.toLowerCase();
                        return (
                          <button
                            key={ct.name}
                            type="button"
                            onClick={() => {
                              handleCountryChange(ct.name);
                              setCountrySearch("");
                              setCountryDropdownOpen(false);
                            }}
                            className={`w-full px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-between transition ${isSelected
                              ? "bg-[#111522] text-white"
                              : "text-[#5f6571] hover:bg-[#f8f7f3] hover:text-[#111522]"
                              }`}
                          >
                            <span className="font-bold">{ct.name}</span>
                            {isSelected && <IconCheck className="w-4 h-4 text-[#ffdc45]" />}
                          </button>
                        );
                      })}
                      {countrySearch.trim() &&
                        !AFRICAN_COUNTRIES.some(
                          (ct) => ct.name.toLowerCase() === countrySearch.trim().toLowerCase()
                        ) && (
                          <button
                            type="button"
                            onClick={() => {
                              handleCountryChange(countrySearch.trim());
                              setCountrySearch("");
                              setCountryDropdownOpen(false);
                            }}
                            className="w-full px-3 py-2 rounded-xl text-xs font-bold text-[#111522] bg-[#fff0a6] hover:bg-[#ffdc45] text-left"
                          >
                            {S.useCountryPrefix(countrySearch.trim())}
                          </button>
                        )}
                    </div>
                  </div>
                )}
              </div>

              {/* 3. Ville — saisie libre + suggestions rapides */}
              <div>
                <label className={labelCls}>{t.cityLabel || "Ville"}</label>
                <input
                  type="text"
                  value={formData.city ?? ""}
                  onChange={(e) => handleInputChange("city", e.target.value)}
                  placeholder={`Ex: ${currentCountryInfo.capital}`}
                  className={inputCls}
                />
                {currentCountryInfo.cities.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {currentCountryInfo.cities.slice(0, 5).map((cityName) => (
                      <button
                        key={cityName}
                        type="button"
                        onClick={() => handleInputChange("city", cityName)}
                        className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold transition cursor-pointer ${formData.city === cityName
                          ? "bg-[#111522] text-[#ffdc45]"
                          : "bg-[#f2f0e8] text-[#5f6571] hover:bg-[#e8e7e2] hover:text-[#111522]"
                          }`}
                      >
                        {cityName}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* 4. Taux de TVA par défaut — 100% VARIABLE */}
              <div>
                <label className={labelCls}>
                  {S.defaultVatLabel}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={formData.defaultTaxRate ?? 19}
                    onChange={(e) =>
                      handleInputChange(
                        "defaultTaxRate",
                        e.target.value === "" ? 0 : Number(e.target.value)
                      )
                    }
                    placeholder="Ex: 19, 18, 10, 5, 0..."
                    className={`${inputCls} font-mono pr-10`}
                  />
                  <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-xs font-mono font-bold text-[#808392]">
                    %
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                  {[0, 5, 10, 18, 19].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => handleInputChange("defaultTaxRate", rate)}
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-mono font-bold transition cursor-pointer ${(formData.defaultTaxRate ?? 19) === rate
                        ? "bg-[#111522] text-[#ffdc45]"
                        : "bg-[#f2f0e8] text-[#5f6571] hover:bg-[#e8e7e2] hover:text-[#111522]"
                        }`}
                    >
                      {rate}%
                    </button>
                  ))}
                  <span className="text-[10px] text-[#808392] ml-1">
                    {S.editablePerInvoiceHint}
                  </span>
                </div>
              </div>

              {/* 5. Devise principale */}
              <div className="sm:col-span-2">
                <label className={labelCls}>{t.mainCurrencyLabel || "Devise de facturation"}</label>
                <input
                  type="text"
                  disabled
                  value={S.currencyDisplay}
                  className={`${inputCls} font-mono bg-[#f2f0e8] text-[#5f6571]`}
                />
              </div>
            </div>

            <div className="flex justify-end pt-3 border-t border-[#edece6]">
              <button
                type="button"
                onClick={() => handleSave()}
                className="px-6 py-2.5 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] font-extrabold text-xs sm:text-sm shadow-md shadow-[#ffdc45]/20 transition active:scale-95 inline-flex items-center gap-2 cursor-pointer"
              >
                <IconCheck className="w-4 h-4 text-[#111522]" />
                <span>{t.saveSettings}</span>
              </button>
            </div>
          </div>
        )}

        {/* =========================================== */}
        {/* TAB 4: ÉQUIPE & ACCÈS — Complet            */}
        {/* =========================================== */}
        {activeTab === "team" && (
          <div className="space-y-4 animate-fade-in">
            {/* Header + Invite button (100% mobile-first) */}
            <div className="bg-white p-4 sm:p-6 rounded-2xl border border-[#e8e7e2] shadow-[0_4px_20px_-4px_rgba(17,21,34,0.04)] overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 mb-4 border-b border-[#edece6]">
                <div className="min-w-0">
                  <h2 className="text-base sm:text-lg font-serif font-medium text-[#111522]">{t.teamAccessTitle || "Équipe & Accès"}</h2>
                  <p className="text-xs text-[#697080] mt-0.5 break-words">
                    {S.teamAuthorizedFor(formData.name)}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setCodeLoginFeedback(null);
                      setCodeLoginInput("");
                      setIsCodeLoginModalOpen(true);
                    }}
                    className="w-full sm:w-auto min-h-[40px] flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#111522] hover:bg-[#191f30] text-[#ffdc45] text-xs font-bold transition active:scale-95 shadow-sm cursor-pointer"
                    title={S.testCodeTitle}
                  >
                    <span>{S.testCodeBtn}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenInviteModal}
                    className="w-full sm:w-auto min-h-[40px] flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-xs font-extrabold transition active:scale-95 shadow-sm cursor-pointer"
                  >
                    + {t.inviteMemberBtn || "Inviter un collaborateur"}
                  </button>
                </div>
              </div>

              {/* Bannière de session active de test collaborateur */}
              {activeCollaboratorSession && (
                <div className="mb-4 p-3.5 rounded-2xl bg-[#111522] text-white border border-[#ffdc45]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg animate-fade-in">
                  <div className="flex items-center gap-3">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#ffdc45] animate-ping shrink-0" />
                    <div className="text-xs">
                      <span className="text-[#9096a5]">{S.activeSessionLabel} </span>
                      <strong className="text-[#ffdc45] font-bold">{activeCollaboratorSession.name}</strong>
                      <span className="text-[#e5e6ea]"> — {activeCollaboratorSession.role}</span>
                      <span className="ml-2 font-mono text-[10px] px-2 py-0.5 rounded bg-[#191f30] text-[#ffdc45] border border-white/10">
                        {activeCollaboratorSession.accessCode}
                      </span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCollaboratorSession(null);
                      showToast("Session collaborateur terminée. Retour au profil Propriétaire.");
                    }}
                    className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition active:scale-95 cursor-pointer self-start sm:self-auto shrink-0 border border-white/15"
                  >
                    {S.endSessionBtn}
                  </button>
                </div>
              )}
              <div className="space-y-3.5">
                {teamMembers.map((member) => (
                  <div
                    key={member.id}
                    className="p-4 sm:p-5 bg-[#f8f7f3] border border-[#e8e7e2] rounded-2xl space-y-3 hover:bg-[#f2f0e8]/70 transition shadow-2xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className={`w-10 h-10 rounded-xl ${member.avatarBg} text-white font-bold text-sm flex items-center justify-center font-mono shrink-0 shadow-2xs`}>
                          {member.avatarText}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-extrabold text-[#111522] text-sm">
                              {member.name}
                            </span>
                            {member.isOwner ? (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#111522] text-[#ffdc45] border border-[#111522]">
                                {S.ownerBadge}
                              </span>
                            ) : (
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${member.status === "Actif"
                                  ? "bg-[#d9f0df] text-[#285b35] border-[#b9dfc8]"
                                  : member.status === "Invité"
                                    ? "bg-[#fff0a6] text-[#453700] border-[#ffe36a]"
                                    : "bg-rose-50 text-rose-800 border-rose-200"
                                  }`}
                              >
                                {member.role}
                              </span>
                            )}
                          </div>
                          <span className="text-xs text-[#697080] font-mono break-all sm:truncate block mt-0.5">
                            {member.email}
                          </span>
                        </div>
                      </div>

                      {/* Actions statut & suppression */}
                      <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                        {member.isOwner ? (
                          <span className="text-xs font-semibold text-[#453700] bg-[#fff0a6] px-3 py-1 rounded-xl border border-[#ffe36a]">
                            {S.fullAccessBadge}
                          </span>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => handleToggleMemberStatus(member.id)}
                              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition active:scale-95 cursor-pointer ${member.status === "Actif"
                                ? "bg-[#d9f0df] hover:bg-[#b9dfc8] text-[#285b35] border border-[#b9dfc8]"
                                : "bg-rose-100 hover:bg-rose-200 text-rose-900 border border-rose-300"
                                }`}
                            >
                              {member.status === "Actif" ? S.accessAllowed : S.accessSuspended}
                            </button>

                            <button
                              type="button"
                              onClick={() => setMemberToDelete(member)}
                              className="px-2.5 py-1.5 rounded-xl text-rose-600 hover:bg-rose-50 border border-rose-200 text-xs font-bold transition active:scale-95 cursor-pointer"
                              title={S.removeMember}
                            >
                              {S.removeMember}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Bannière du Code d'Accès Unique (responsive 360px+) */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 p-3 bg-[#111522] text-white rounded-xl text-xs font-mono border border-white/10 shadow-inner">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="text-[10px] font-extrabold text-[#ffdc45] uppercase tracking-wider shrink-0">
                          {S.accessCodeLabel}
                        </span>
                        <span className="font-extrabold text-[#ffdc45] tracking-wider text-xs sm:text-sm bg-[#191f30] px-2.5 py-1 rounded-lg border border-white/10 select-all break-all">
                          {member.accessCode || generateAccessCode(activeCompany.shortName || activeCompany.name || "COLLAB")}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 sm:flex items-center gap-1.5 w-full sm:w-auto shrink-0">
                        <button
                          type="button"
                          onClick={() => handleCopyAccessCode(member.accessCode || "", member.name)}
                          className="min-h-[36px] px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-lg text-[11px] font-bold transition active:scale-95 cursor-pointer border border-white/15 flex items-center justify-center gap-1 shadow-sm"
                          title={S.copyBtn}
                        >
                          <span>{copiedCode === member.accessCode ? S.copiedBtn : S.copyBtn}</span>
                        </button>
                        <a
                          href={`https://wa.me/?text=${encodeURIComponent(`Bonjour ${member.name}, voici votre code d'accès unique pour vous connecter à la plateforme AMOMD FACTURE de ${activeCompany.name} :\nCode d'accès : ${member.accessCode || ""}\nAccédez à la plateforme ici : ${typeof window !== "undefined" ? window.location.origin : "https://amomd-facture.vercel.app"}`)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[36px] px-3 py-1.5 bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] rounded-lg text-[11px] font-bold transition active:scale-95 flex items-center justify-center gap-1 shadow-sm"
                          title="Partager le code d'accès par WhatsApp au collaborateur"
                        >
                          <span>WhatsApp</span>
                        </a>
                      </div>
                    </div>

                    {/* Matrice complète des autorisations accordées par le titulaire */}
                    <div className="pt-3 border-t border-[#e8e7e2]">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1 mb-2.5">
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#5f6571]">
                          {S.permissionsTitle}
                        </span>
                        {!member.isOwner && (
                          <span className="text-[10.5px] text-[#697080]">
                            {S.permissionsHint}
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {[
                          { key: "canCreateInvoice" as const, label: S.permCreateInvoice },
                          { key: "canValidatePayment" as const, label: S.permValidatePayment },
                          { key: "canDeleteInvoice" as const, label: S.permDeleteInvoice },
                          { key: "canEditSettings" as const, label: S.permEditSettings },
                          { key: "canManageTeam" as const, label: S.permManageTeam },
                          { key: "canExport" as const, label: S.permExport },
                        ].map((perm) => {
                          const isAllowed = member.isOwner || Boolean(member.permissions?.[perm.key]);
                          return (
                            <button
                              key={perm.key}
                              type="button"
                              disabled={member.isOwner}
                              onClick={() => {
                                handleTogglePermission(member.id, perm.key);
                                recordTeamActivity(activeCompany.id, {
                                  memberId: "owner",
                                  memberName: activeCompany.signatory || "Titulaire du compte",
                                  memberRole: "Chef d'entreprise",
                                  action: isAllowed ? "Permission retirée" : "Permission accordée",
                                  detail: `${perm.label} → ${member.name}`,
                                  type: "security",
                                });
                              }}
                              className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-xs font-semibold border transition active:scale-[0.98] flex items-center justify-between gap-2 text-left ${member.isOwner
                                ? "bg-[#111522] text-white border-[#111522] cursor-default"
                                : isAllowed
                                  ? "bg-[#fff0a6] text-[#111522] border-[#ffe36a] hover:bg-[#ffdc45] cursor-pointer"
                                  : "bg-[#f2f0e8] text-[#697080] border-[#e4e2d9] hover:bg-[#e8e7e2] cursor-pointer"
                                }`}
                            >
                              <span className="truncate">{perm.label}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                                  member.isOwner
                                    ? "bg-[#ffdc45] text-[#111522]"
                                    : isAllowed
                                    ? "bg-[#111522] text-[#ffdc45]"
                                    : "bg-white text-[#808392] border border-[#e4e2d9]"
                                }`}
                              >
                                {isAllowed ? S.allowedBadge : S.blockedBadge}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ))}

                {teamMembers.filter((m) => !m.isOwner).length === 0 && (
                  <div className="p-4 rounded-2xl border border-dashed border-[#e4e2d9] bg-[#f8f7f3] text-center">
                    <p className="text-xs font-semibold text-[#5f6571]">{S.noMembersYet}</p>
                    <p className="text-[11px] text-[#808392] mt-0.5">
                      {S.noMembersHint}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Qui a créé quelle facture */}
            <div className="bg-white p-4 sm:p-6 rounded-2xl border border-[#e8e7e2] shadow-[0_4px_20px_-4px_rgba(17,21,34,0.04)] overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-3 border-b border-[#edece6]">
                <div>
                  <h3 className="text-sm sm:text-base font-serif font-medium text-[#111522]">
                    {S.whoCreatedTitle}
                  </h3>
                  <p className="text-xs text-[#697080]">
                    {S.whoCreatedSubtitle(invoices.length)}
                  </p>
                </div>
              </div>
              {invoices.length === 0 ? (
                <p className="text-xs text-[#808392] text-center py-6">
                  {S.noInvoicesYet}
                </p>
              ) : (
                <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
                  {invoices.slice(0, 20).map((inv) => (
                    <div
                      key={inv.id}
                      className="p-3 rounded-xl bg-[#f8f7f3] border border-[#e8e7e2] flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-[#111522]">{inv.number}</span>
                          <span className="text-[#5f6571] truncate">{inv.clientName}</span>
                        </div>
                        <p className="text-[11px] text-[#697080] mt-0.5">
                          {S.byLabel} <strong className="text-[#111522]">{inv.createdByName || activeCompany.signatory || "Titulaire du compte"}</strong>
                          {inv.createdByRole ? ` · ${inv.createdByRole}` : ""}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-[#111522] shrink-0 whitespace-nowrap self-start sm:self-center">
                        {formatFCFA(inv.netToPay ?? inv.totalTTC ?? 0)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Journal d'activité en temps réel : "Qui fait quoi" */}
            <div className="bg-white p-4 sm:p-6 rounded-2xl border border-[#e8e7e2] shadow-[0_4px_20px_-4px_rgba(17,21,34,0.04)] overflow-hidden">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 mb-3 border-b border-[#edece6]">
                <div>
                  <h3 className="text-sm sm:text-base font-serif font-medium text-[#111522] flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                    <span>{S.activityTitle}</span>
                  </h3>
                  <p className="text-xs text-[#697080] mt-0.5">
                    {S.activitySubtitle}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { id: "all" as const, label: S.filterAll },
                    { id: "invoice" as const, label: S.filterInvoices },
                    { id: "payment" as const, label: S.filterPayments },
                    { id: "security" as const, label: S.filterSecurity },
                    { id: "settings" as const, label: S.filterSettings },
                  ].map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setActivityFilter(f.id)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition active:scale-95 cursor-pointer ${
                        activityFilter === f.id
                          ? "bg-[#111522] text-[#ffdc45]"
                          : "bg-[#f2f0e8] text-[#5f6571] hover:bg-[#e8e7e2]"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {(() => {
                const visibleLogs =
                  activityFilter === "all"
                    ? activityLogs
                    : activityLogs.filter((l) => l.type === activityFilter);
                if (visibleLogs.length === 0) {
                  return (
                    <p className="text-xs text-[#808392] text-center py-6">
                      {S.noActivityForFilter}
                    </p>
                  );
                }
                return (
                  <div className="space-y-2 max-h-80 overflow-y-auto pr-0.5">
                    {visibleLogs.map((log) => (
                      <div
                        key={log.id}
                        className="p-3 rounded-xl bg-[#f8f7f3] border border-[#e8e7e2] flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-[#111522]">{log.memberName}</span>
                            <span className="text-[#808392]">·</span>
                            <span className="font-semibold text-[#111522]">{log.action}</span>
                          </div>
                          <p className="text-[11px] text-[#5f6571] break-words mt-0.5">
                            {log.detail}
                          </p>
                        </div>
                        <span className="font-mono text-[10.5px] text-[#808392] shrink-0 whitespace-nowrap">
                          {log.time}
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        )}

      </div>

      {/* Modal Invite Member */}
      {mounted && isInviteModalOpen && createPortal(
        <div className="fixed inset-0 z-[99999] flex items-end sm:items-center justify-center bg-[#0c111d]/70 backdrop-blur-sm animate-fade-in p-3 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl border border-[#e8e7e2] shadow-2xl w-full max-w-md animate-scale-up">
            <div className="flex items-center justify-between p-5 border-b border-[#edece6]">
              <h3 className="text-lg font-serif font-medium text-[#111522]">
                👥 {t.inviteMemberBtn || "Inviter un collaborateur"}
              </h3>
              <button
                onClick={() => setIsInviteModalOpen(false)}
                className="p-1.5 rounded-xl text-[#808392] hover:text-[#111522] hover:bg-[#f2f0e8] active:scale-95 transition"
              >
                <IconClose className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleInviteMember} className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1">{S.inviteFullName}</label>
                <input
                  type="text"
                  required
                  placeholder={S.inviteFullName.replace(" *", "")}
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-[#111522] font-bold focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-2 focus:ring-[#ffdc45]/35 transition"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1">{S.inviteEmail}</label>
                <input
                  type="email"
                  required
                  placeholder="member@company.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="w-full px-3 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-2 focus:ring-[#ffdc45]/35 transition"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1">{S.inviteRole}</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as TeamMember["role"])}
                  className="w-full px-3 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl text-[#111522] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-2 focus:ring-[#ffdc45]/35 transition"
                >
                  <option value="Administrateur">Administrateur</option>
                  <option value="Comptable">Comptable</option>
                  <option value="Facturier / Commercial">Facturier / Commercial</option>
                  <option value="Lecteur">Lecteur (lecture seule)</option>
                </select>
              </div>

              {/* Code d'accès unique généré */}
              <div className="p-3.5 bg-[#111522] border border-white/10 rounded-xl space-y-1.5 text-white shadow-inner">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#ffdc45] flex items-center gap-1.5">
                    <span>🔑</span>
                    <span>{S.inviteCodeTitle}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(inviteAccessCode);
                      showToast(`📋 ${inviteAccessCode}`);
                    }}
                    className="px-2 py-0.5 rounded-lg bg-white/10 hover:bg-white/20 text-[#ffdc45] text-[10.5px] font-bold transition active:scale-95 cursor-pointer border border-white/15"
                  >
                    📋 {S.copyBtn}
                  </button>
                </div>
                <div className="font-mono font-black text-white text-base tracking-widest bg-[#191f30] px-3 py-1.5 rounded-lg border border-white/10 select-all">
                  {inviteAccessCode}
                </div>
                <p className="text-[10px] text-[#9096a5] leading-tight">
                  {S.inviteCodeDesc}
                </p>
              </div>

              <div className="flex gap-2 pt-2 border-t border-[#edece6]">
                <button
                  type="button"
                  onClick={() => setIsInviteModalOpen(false)}
                  className="flex-1 py-2.5 rounded-xl border border-[#e4e2d9] text-[#5f6571] hover:bg-[#f2f0e8] font-bold active:scale-95 transition"
                >
                  {S.cancel}
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] font-extrabold active:scale-95 transition shadow-sm flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <span>{S.inviteSubmit}</span>
                </button>
              </div>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Modal Tester la Connexion par Code Collaborateur */}
      {mounted && isCodeLoginModalOpen && createPortal(
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-[#0c111d]/70 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl border border-[#e8e7e2] shadow-2xl max-w-lg w-full overflow-hidden animate-scale-up text-[#111522]">
            {/* Header Modal */}
            <div className="flex items-center justify-between p-5 border-b border-[#edece6] bg-[#f8f7f3]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-[#111522] text-[#ffdc45] flex items-center justify-center text-lg border border-[#111522] font-bold">
                  🔑
                </div>
                <div>
                  <h3 className="text-lg font-serif font-medium text-[#111522]">
                    {S.codeLoginTitle}
                  </h3>
                  <p className="text-xs text-[#697080]">
                    {S.codeLoginSubtitle(formData.name)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCodeLoginModalOpen(false)}
                className="p-1.5 rounded-xl text-[#808392] hover:text-[#111522] hover:bg-[#f2f0e8] active:scale-95 transition cursor-pointer"
              >
                <IconClose className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <p className="text-xs text-[#5f6571] leading-relaxed">
                Chaque collaborateur invité dispose d&apos;un code d&apos;accès unique. Saisissez ou sélectionnez un code ci-dessous pour vérifier ses droits et simuler sa connexion :
              </p>

              {/* Saisie du Code */}
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#5f6571] mb-1.5">
                  Code d&apos;accès collaborateur
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={codeLoginInput}
                    onChange={(e) => setCodeLoginInput(e.target.value)}
                    placeholder="Ex: ESE-7130-825 ou MASTER-SARL-..."
                    className="flex-1 px-3.5 py-2.5 bg-[#f8f7f3] border border-[#e4e2d9] rounded-xl font-mono text-sm font-bold text-[#111522] placeholder:text-[#808392] focus:bg-white focus:outline-none focus:border-[#111522] focus:ring-2 focus:ring-[#ffdc45]/35 transition uppercase"
                  />
                  <button
                    type="button"
                    onClick={() => handleVerifyCodeLogin()}
                    className="px-4 py-2.5 rounded-xl bg-[#111522] hover:bg-[#191f30] text-[#ffdc45] font-bold text-xs transition active:scale-95 cursor-pointer shadow-sm"
                  >
                    Vérifier
                  </button>
                </div>
              </div>

              {/* Suggestions rapides des codes existants */}
              {teamMembers.length > 0 && (
                <div className="p-3 bg-[#f8f7f3] rounded-2xl border border-[#e8e7e2] space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#5f6571] block">
                    Codes existants dans votre entreprise :
                  </span>
                  <div className="flex gap-1.5 flex-wrap">
                    {teamMembers.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setCodeLoginInput(m.accessCode || "");
                          handleVerifyCodeLogin(m.accessCode);
                        }}
                        className={`text-[11px] px-2.5 py-1 rounded-xl font-bold font-mono transition active:scale-95 flex items-center gap-1.5 cursor-pointer ${
                          m.isOwner
                            ? "bg-[#111522] text-white"
                            : "bg-white text-[#111522] hover:bg-[#f2f0e8] border border-[#e4e2d9]"
                        }`}
                      >
                        <span className="font-sans font-semibold">{m.name}</span>
                        <span className={`text-[10px] ${m.isOwner ? "text-[#ffdc45]" : "text-[#697080]"}`}>({m.accessCode})</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Résultat de la vérification */}
              {codeLoginFeedback && (
                <div
                  className={`p-4 rounded-2xl border text-xs space-y-2 animate-fade-in ${
                    codeLoginFeedback.success
                      ? "bg-[#d9f0df]/70 border-[#b9dfc8] text-[#111522]"
                      : "bg-rose-50/80 border-rose-200 text-rose-950"
                  }`}
                >
                  <p className="font-bold flex items-center gap-1.5">
                    {codeLoginFeedback.message}
                  </p>

                  {codeLoginFeedback.member && (
                    <div className="mt-2 pt-2 border-t border-[#b9dfc8] space-y-1.5 text-[11px]">
                      <div className="font-semibold text-[#285b35]">
                        Autorisations accordées par le titulaire du compte :
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-[10.5px]">
                        <span className="flex items-center gap-1">
                          {codeLoginFeedback.member.permissions?.canCreateInvoice ? "✅" : "❌"} Créer des factures
                        </span>
                        <span className="flex items-center gap-1">
                          {codeLoginFeedback.member.permissions?.canDeleteInvoice ? "✅" : "❌"} Supprimer des factures
                        </span>
                        <span className="flex items-center gap-1">
                          {codeLoginFeedback.member.permissions?.canValidatePayment ? "✅" : "❌"} Valider les paiements
                        </span>
                        <span className="flex items-center gap-1">
                          {codeLoginFeedback.member.permissions?.canEditSettings ? "✅" : "❌"} Modifier paramètres
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#edece6]">
                <button
                  type="button"
                  onClick={() => setIsCodeLoginModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#e4e2d9] text-[#5f6571] text-xs font-bold hover:bg-[#f2f0e8] transition active:scale-95 cursor-pointer"
                >
                  Fermer
                </button>
                {codeLoginFeedback?.success && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsCodeLoginModalOpen(false);
                      showToast(`Connecté avec succès en tant que ${codeLoginFeedback.member?.name} !`);
                    }}
                    className="px-4 py-2 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-xs font-extrabold transition active:scale-95 cursor-pointer shadow-sm"
                  >
                    Activer cette session
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Confirmation suppression membre */}
      {mounted && memberToDelete && createPortal(
        <div className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-[#0c111d]/70 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-3xl shadow-2xl border border-[#e8e7e2] max-w-sm w-full p-6 space-y-4 animate-scale-up">
            <h3 className="font-serif font-medium text-[#111522] text-lg">Retirer ce membre ?</h3>
            <p className="text-sm text-[#5f6571]">
              Confirmez-vous le retrait de <strong>{memberToDelete.name}</strong> de l&apos;espace de facturation ?
            </p>
            <div className="flex gap-2 pt-2">
              <button
                onClick={() => setMemberToDelete(null)}
                className="flex-1 py-2.5 rounded-xl border border-[#e4e2d9] text-[#5f6571] hover:bg-[#f2f0e8] font-bold active:scale-95 transition"
              >
                Annuler
              </button>
              <button
                onClick={() => handleRemoveMember(memberToDelete.id)}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold active:scale-95 transition shadow-sm"
              >
                Retirer
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      

      {/* Modal Aperçu de la facture : Rendu haute fidélité direct, épuré et intégralement visible */}
      {mounted && previewModalOpen && createPortal(
        <div
          className="fixed inset-0 z-[99999] bg-[#0c111d]/92 backdrop-blur-md flex flex-col animate-fade-in select-none overflow-hidden"
          onClick={() => setPreviewModalOpen(false)}
        >
          {/* BARRE SUPÉRIEURE DE NAVIGATION ET CONTRÔLE : FIXE, DÉDIÉE, NE COUVRE JAMAIS LA FACTURE */}
          <header
            className="w-full bg-[#111522] border-b border-white/10 text-white px-3 sm:px-6 py-2.5 sm:py-3 shrink-0 flex items-center justify-between gap-3 shadow-xl z-20"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Gauche : Onglets sélecteurs de modèles */}
            <div className="flex items-center gap-2 sm:gap-3 overflow-x-auto no-scrollbar py-0.5 max-w-[70vw]">
              <div className="hidden md:flex items-center gap-2 pr-2 border-r border-white/10 shrink-0">
                <span className="text-base">📄</span>
                <span className="text-xs font-bold text-[#c4c7d1]">Modèles :</span>
              </div>

              {/* Onglets des 4 Modèles standards */}
              <div className="flex items-center gap-1.5 shrink-0">
                {INVOICE_TEMPLATES.map((tpl) => {
                  const isCurrent = previewTemplateId === tpl.id;
                  const isSaved = selectedTemplate === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => {
                        setPreviewTemplateId(tpl.id);
                        setSelectedTemplate(tpl.id);
                        const updatedComp: CompanyProfile = {
                          ...formData,
                          invoiceTemplateId: tpl.id,
                          invoiceAccentColor: accentColor,
                          stampUrl: undefined,
                          bankAccount: undefined,
                          showStamp: false,
                          showStampOnInvoice: false,
                          showBankDetailsOnInvoice: false,
                          showLegalMentionsOnInvoice: true,
                          profileConfigured: true,
                        };
                        setFormData(updatedComp);
                        onSaveCompany(updatedComp);
                        showToast(`✅ ${tpl.name} activé !`);
                      }}
                      className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition-all duration-150 active:scale-95 cursor-pointer flex items-center gap-1.5 ${isCurrent
                        ? "bg-[#ffdc45] text-[#111522] shadow-md ring-2 ring-[#ffdc45]/40 font-extrabold"
                        : "bg-white/10 text-[#e5e6ea] hover:text-white hover:bg-white/15"
                        }`}
                    >
                      <span className="text-sm">{tpl.preview}</span>
                      <span className="whitespace-nowrap">{tpl.name}</span>
                      {isSaved && (
                        <span className={`w-1.5 h-1.5 rounded-full animate-pulse ${isCurrent ? "bg-[#111522]" : "bg-[#ffdc45]"}`} title="Modèle actif" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Droite : Mode de Vue (Facture Entière vs 100%) + Fermer */}
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPreviewViewMode(previewViewMode === "fit" ? "full" : "fit")}
                className="px-2.5 sm:px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-[#e5e6ea] text-xs font-bold transition-all duration-150 active:scale-95 flex items-center gap-1.5 border border-white/15 cursor-pointer"
                title={previewViewMode === "fit" ? "Passer en taille réelle (100%)" : "Ajuster pour voir la facture entière"}
              >
                <span>{previewViewMode === "fit" ? "🔍" : "👁️"}</span>
                <span className="hidden md:inline">
                  {previewViewMode === "fit" ? "Taille 100%" : "Facture entière"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setPreviewModalOpen(false)}
                className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-rose-600 text-[#e5e6ea] hover:text-white text-xs font-bold transition-all duration-150 active:scale-95 flex items-center gap-1 border border-white/15 shadow-sm cursor-pointer"
                aria-label="Fermer"
              >
                <span>✕</span>
                <span className="hidden sm:inline">Fermer</span>
              </button>
            </div>
          </header>

          {/* ZONE PRINCIPALE : AUCUN ÉLÉMENT PAR-DESSUS, VISIBILITÉ INTÉGRALE */}
          <div
            ref={previewAreaRef}
            className={`flex-1 w-full p-2 sm:p-4 flex flex-col items-center cursor-pointer ${previewViewMode === "fit"
              ? "justify-center overflow-hidden"
              : "justify-start overflow-y-auto no-scrollbar"
              }`}
            onClick={() => setPreviewModalOpen(false)}
          >
            {/* LA FACTURE ENTIÈRE DIRECTEMENT ET INTÉGRALEMENT VISIBLE */}
            <div
              ref={previewInvoiceCardRef}
              style={
                previewViewMode === "fit" && previewScale < 1
                  ? {
                    transform: `scale(${previewScale})`,
                    transformOrigin: "center center",
                  }
                  : undefined
              }
              className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden border border-[#e8e7e2] cursor-default shrink-0 transition-transform duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              <InvoiceLivePreview
                invoice={{
                  number: "FAC-DEMO-001",
                  clientName: "ENTREPRISE PARTENAIRE SA",
                  clientCity: formData.city || "Niamey",
                  object: "Prestation d'ingénierie & déploiement technique",
                  issueDate: new Date().toISOString().split("T")[0],
                  dueDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split("T")[0],
                  status: "envoyee",
                  subtotalHT: 10500000,
                  taxRate: formData.defaultTaxRate ?? 19,
                  taxAmount: Math.round((10500000 * (formData.defaultTaxRate ?? 19)) / 100),
                  totalTTC: 10500000 + Math.round((10500000 * (formData.defaultTaxRate ?? 19)) / 100),
                  netToPay: 10500000 + Math.round((10500000 * (formData.defaultTaxRate ?? 19)) / 100),
                  items: [
                    {
                      id: "demo-1",
                      description: "Prestation d'ingénierie & Déploiement infrastructure réseau",
                      quantity: 1,
                      unitPrice: 7500000,
                      totalHT: 7500000,
                    },
                    {
                      id: "demo-2",
                      description: "Fourniture d'équipements certifiés UEMOA et licences pro",
                      quantity: 2,
                      unitPrice: 1500000,
                      totalHT: 3000000,
                    },
                  ],
                }}
                company={formData}
                templateId={previewTemplateId}
                accentColor={accentColor}
                isCompact={true}
              />
            </div>
          </div>
        </div>,
        document.body
      )}

      
      {/* Boîte de dialogue de confirmation d'enregistrement */}
      <SuccessDialog
        isOpen={Boolean(successDialog)}
        title={successDialog?.title || ""}
        message={successDialog?.message || ""}
        badgeText={successDialog?.badge}
        secondaryLabel={onCreateInvoiceWithTemplate ? "Créer une facture maintenant" : undefined}
        onSecondary={
          onCreateInvoiceWithTemplate
            ? () => {
                setSuccessDialog(null);
                onCreateInvoiceWithTemplate(selectedTemplate);
              }
            : undefined
        }
        onClose={() => setSuccessDialog(null)}
      />
    </div>
  );
}
