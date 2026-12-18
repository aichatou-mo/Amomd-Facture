export type InvoiceStatus = "payee" | "envoyee" | "en_retard" | "brouillon";
export type PaymentMethodType =
  | "Mobile Money"
  | "Carte Bancaire"
  | "Carte de Crédit"
  | "Espèces (Cash / Liquidités)"
  | "Virement bancaire"
  | "Chèque"
  | "Au choix"
  | (string & {});

export type InvoiceType = "doit" | "avoir" | "proforma";

export interface CascadeDiscountStep {
  rate: number; // Pourcentage de cette remise (ex: 1, 4)
  amount: number; // Montant déduit en FCFA sur le net précédent
  netAfter: number; // Net commercial intermédiaire après cette remise
}

export interface LineReduction {
  id?: string;
  type: "remise" | "escompte"; // Réduction commerciale (Remise) ou financière (Escompte)
  rate: number; // Pourcentage (%)
  amount?: number; // Montant calculé en FCFA
  netAfter?: number; // Net commercial ou net financier après cette réduction
}

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  discountPercent?: number; // Réduction éventuelle sur la ligne (%) - rétrocompatibilité
  discountAmount?: number; // Montant réduit sur la ligne (FCFA)
  reductions?: LineReduction[]; // Réductions commerciales (remises) et financières (escomptes) en cascade propres à cette ligne
  totalHT: number;
  unit?: string; // Unité : MT, KG, ITEM, FORFAIT, VOYAGE, SAC, HEURE...
  currency?: string; // Devise de la ligne : FCFA, USD, EUR...
}

export interface Invoice {
  id: string;
  number: string;
  invoiceType?: InvoiceType; // "doit" (défaut) | "avoir" | "proforma"
  templateId?: string; // "tpl-1" | "tpl-2" | "tpl-3" | "tpl-4" | "custom"
  originalInvoiceRef?: string; // Référence de la facture d'origine (pour facture d'avoir)
  avoirReason?: string; // Motif de l'avoir (retour marchandise, rabais commercial...)
  proformaValidityDays?: number; // Validité de l'offre en jours (pour facture proforma)
  company?: CompanyProfile; // Profil entreprise émettrice
  companyName?: string;
  clientName: string;
  clientContactPerson?: string; // Personne de contact chez le client
  clientNif?: string; // NIF du client
  clientEmail: string;
  clientPhone: string;
  clientCity: string;
  clientAddress?: string;
  object?: string; // Objet de la facture
  issueDate: string;
  dueDate: string;
  status: InvoiceStatus;
  poNumber?: string; // N° Bon de Commande / PO NO. (ex: 4700795005)
  contractNumber?: string; // Contrat NR (ex: DA/LOG/149-15A...MO)
  vendorNumber?: string; // N° Fournisseur / WFP Vendor NO. (ex: 50045826)
  ltiNumber?: string; // N° LTI (ex: 7700776450/7700784099/7700780024)
  bankAccountRef?: string; // N° de compte bancaire
  subtotalHT: number; // Montant brut des lignes HT
  discountPercent?: number; // 1ère Remise commerciale en %
  discountAmount?: number; // Montant de la remise en FCFA
  secondDiscountPercent?: number; // 2ème Remise en cascade en % (calculée sur Net Commercial 1)
  secondDiscountAmount?: number; // Montant 2ème Remise en FCFA
  netCommercial1?: number; // 1er Net Commercial si multi-remises
  cascadeDiscounts?: CascadeDiscountStep[]; // Détail complet des remises commerciales en cascade (1ère, 2ème, 3ème...)
  netCommercial?: number; // Brut - Remise(s)
  transportAmount?: number; // Frais de transport / port HT ajoutés après le Net Commercial (FCFA)
  escomptePercent?: number; // Escompte de règlement en %
  escompteAmount?: number; // Montant de l'escompte en FCFA (calculé sur Net Commercial + Transport)
  netFinancier?: number; // (Net Commercial + Transport) - Escompte
  advanceAmount?: number; // Acompte / Avance déduite en FCFA
  taxableHT?: number; // Montant HT imposable
  taxRate: number; // Taux TVA (19%, 18%, 0%...)
  taxAmount: number;
  totalTTC: number;
  precompteRate?: number; // Précompte fiscal (ex: 2%, 5%)
  precompteAmount?: number; // Montant du précompte en FCFA
  isbRate?: number; // ISB alias
  isbAmount?: number;
  consignationAmount?: number;
  netToPay?: number; // Net à payer réel (Total TTC - Précompte/ISB)
  paidAmount: number;
  paymentMethod: PaymentMethodType;
  paymentDetail?: string;
  createdByName?: string; // Nom du créateur / collaborateur ayant émis la facture
  createdByRole?: string; // Rôle du créateur
  createdByEmail?: string; // Email du créateur
  items: InvoiceItem[];
}

export interface Client {
  id: string;
  name: string;
  contactPerson: string;
  email: string;
  phone: string;
  address?: string;
  city: string;
  country: string;
  totalBilled: number;
  invoicesCount: number;
  nif?: string;
  whatsapp?: string;
}

export interface CompanyProfile {
  id: string;
  name: string; // Raison sociale
  shortName?: string; // Sigle (ex: STS, ADT...)
  tagline?: string; // Slogan ou sous-titre
  logoUrl?: string; // Image/Logo uploadé ou URL (Optionnel)
  stampUrl?: string; // Image du vrai tampon/cachet physique officiel uploadé par l'entrepreneur
  nif?: string; // Numéro NIF (Optionnel)
  rccm?: string; // Registre de commerce (Optionnel)
  phone?: string; // Téléphone (Optionnel)
  email?: string; // Email (Optionnel)
  address?: string; // Adresse géographique (Optionnel)
  city?: string; // Ville (Optionnel)
  country?: string; // Pays (Optionnel)
  bankAccount?: string; // Coordonnées bancaires / RIB (Optionnel)
  signatory?: string; // Mention de signature (Optionnel)
  showStamp?: boolean; // Afficher le tampon/cachet sur la facture (Optionnel)
  invoiceTemplateId?: string; // Modèle actif : tpl-1, tpl-2, tpl-3, tpl-4, custom
  invoiceAccentColor?: string; // Couleur d'accentuation (hex)
  showStampOnInvoice?: boolean; // Afficher le cachet sur la facture émise
  showBankDetailsOnInvoice?: boolean; // Afficher RIB / Mobile Money en bas
  showLegalMentionsOnInvoice?: boolean; // Afficher NIF/RCCM/Arrêté de compte
  defaultPaymentMethod?: PaymentMethodType; // Mode de paiement par défaut choisi
  defaultPaymentDetail?: string; // Détails du mode de paiement par défaut
  defaultTaxRate?: number; // Taux de TVA par défaut variable choisi par l'utilisateur
  profileConfigured?: boolean; // Indique si l'utilisateur a personnalisé ses paramètres
  customTemplateFileName?: string; // Nom du gabarit personnalisé importé
  customTemplateMime?: string; // Type MIME du document importé
  customTemplateUrl?: string; // Data URL ou aperçu du gabarit personnalisé
  customInvoiceData?: Partial<Invoice>; // Données modifiables de la facture personnalisée importée
}

export interface CountryInfo {
  name: string;
  flag: string;
  capital: string;
  cities: string[];
  timezone: string;
  defaultVat: number;
  phonePrefix: string;
}

export const AFRICAN_COUNTRIES: CountryInfo[] = [
  {
    name: "Niger",
    flag: "",
    capital: "Niamey",
    cities: ["Niamey", "Maradi", "Zinder", "Tahoua", "Agadez", "Diffa", "Dosso", "Tillabéri"],
    timezone: "GMT+1 (Africa/Niamey)",
    defaultVat: 19,
    phonePrefix: "+227",
  },
  {
    name: "Burkina Faso",
    flag: "",
    capital: "Ouagadougou",
    cities: ["Ouagadougou", "Bobo-Dioulasso", "Koudougou", "Ouahigouya", "Banfora", "Dédougou", "Kaya"],
    timezone: "GMT+0 (Africa/Ouagadougou)",
    defaultVat: 18,
    phonePrefix: "+226",
  },
  {
    name: "Mali",
    flag: "",
    capital: "Bamako",
    cities: ["Bamako", "Sikasso", "Ségou", "Mopti", "Kayes", "Gao", "Koutiala", "San"],
    timezone: "GMT+0 (Africa/Bamako)",
    defaultVat: 18,
    phonePrefix: "+223",
  },
  {
    name: "Côte d'Ivoire",
    flag: "",
    capital: "Yamoussoukro",
    cities: ["Abidjan", "Yamoussoukro", "Bouaké", "San-Pédro", "Korhogo", "Daloa", "Man"],
    timezone: "GMT+0 (Africa/Abidjan)",
    defaultVat: 18,
    phonePrefix: "+225",
  },
  {
    name: "Sénégal",
    flag: "",
    capital: "Dakar",
    cities: ["Dakar", "Thiès", "Saint-Louis", "Touba", "Ziguinchor", "Kaolack", "Mbour", "Rufisque"],
    timezone: "GMT+0 (Africa/Dakar)",
    defaultVat: 18,
    phonePrefix: "+221",
  },
  {
    name: "Bénin",
    flag: "",
    capital: "Porto-Novo",
    cities: ["Cotonou", "Porto-Novo", "Parakou", "Abomey-Calavi", "Djougou", "Bohicon", "Natitingou"],
    timezone: "GMT+1 (Africa/Porto-Novo)",
    defaultVat: 18,
    phonePrefix: "+229",
  },
  {
    name: "Togo",
    flag: "",
    capital: "Lomé",
    cities: ["Lomé", "Kara", "Sokodé", "Atakpamé", "Kpalimé", "Dapaong", "Tsévié"],
    timezone: "GMT+0 (Africa/Lome)",
    defaultVat: 18,
    phonePrefix: "+228",
  },
  {
    name: "Cameroun",
    flag: "",
    capital: "Yaoundé",
    cities: ["Douala", "Yaoundé", "Bafoussam", "Garoua", "Maroua", "Bamenda", "Ngaoundéré"],
    timezone: "GMT+1 (Africa/Douala)",
    defaultVat: 19.25,
    phonePrefix: "+237",
  },
  {
    name: "Guinée",
    flag: "",
    capital: "Conakry",
    cities: ["Conakry", "Kankan", "Nzérékoré", "Kindia", "Labé", "Mamou", "Boké"],
    timezone: "GMT+0 (Africa/Conakry)",
    defaultVat: 18,
    phonePrefix: "+224",
  },
  {
    name: "Gabon",
    flag: "",
    capital: "Libreville",
    cities: ["Libreville", "Port-Gentil", "Franceville", "Oyem", "Moanda"],
    timezone: "GMT+1 (Africa/Libreville)",
    defaultVat: 18,
    phonePrefix: "+241",
  },
  {
    name: "Tchad",
    flag: "",
    capital: "N'Djamena",
    cities: ["N'Djamena", "Moundou", "Sarh", "Abéché", "Kélo"],
    timezone: "GMT+1 (Africa/Ndjamena)",
    defaultVat: 18,
    phonePrefix: "+235",
  },
  {
    name: "République du Congo",
    flag: "",
    capital: "Brazzaville",
    cities: ["Brazzaville", "Pointe-Noire", "Dolisie", "Nkayi"],
    timezone: "GMT+1 (Africa/Brazzaville)",
    defaultVat: 18,
    phonePrefix: "+242",
  },
  {
    name: "RD Congo",
    flag: "",
    capital: "Kinshasa",
    cities: ["Kinshasa", "Lubumbashi", "Goma", "Kisangani", "Matadi"],
    timezone: "GMT+1 (Africa/Kinshasa)",
    defaultVat: 16,
    phonePrefix: "+243",
  },
  {
    name: "Guinée-Bissau",
    flag: "",
    capital: "Bissau",
    cities: ["Bissau", "Bafatá", "Gabú"],
    timezone: "GMT+0 (Africa/Bissau)",
    defaultVat: 17,
    phonePrefix: "+245",
  },
  {
    name: "Mauritanie",
    flag: "",
    capital: "Nouakchott",
    cities: ["Nouakchott", "Nouadhibou", "Kaédi", "Rosso"],
    timezone: "GMT+0 (Africa/Nouakchott)",
    defaultVat: 16,
    phonePrefix: "+222",
  },
  {
    name: "Maroc",
    flag: "",
    capital: "Rabat",
    cities: ["Casablanca", "Rabat", "Marrakech", "Tanger", "Fès", "Agadir"],
    timezone: "GMT+1 (Africa/Casablanca)",
    defaultVat: 20,
    phonePrefix: "+212",
  },
  {
    name: "Tunisie",
    flag: "",
    capital: "Tunis",
    cities: ["Tunis", "Sfax", "Sousse", "Bizerte"],
    timezone: "GMT+1 (Africa/Tunis)",
    defaultVat: 19,
    phonePrefix: "+216",
  },
  {
    name: "Algérie",
    flag: "",
    capital: "Alger",
    cities: ["Alger", "Oran", "Constantine", "Annaba"],
    timezone: "GMT+1 (Africa/Algiers)",
    defaultVat: 19,
    phonePrefix: "+213",
  },
  {
    name: "Nigeria",
    flag: "",
    capital: "Abuja",
    cities: ["Lagos", "Abuja", "Kano", "Sokoto", "Port Harcourt"],
    timezone: "GMT+1 (Africa/Lagos)",
    defaultVat: 7.5,
    phonePrefix: "+234",
  },
  {
    name: "Ghana",
    flag: "",
    capital: "Accra",
    cities: ["Accra", "Kumasi", "Tamale", "Takoradi"],
    timezone: "GMT+0 (Africa/Accra)",
    defaultVat: 15,
    phonePrefix: "+233",
  },
  {
    name: "Rwanda",
    flag: "",
    capital: "Kigali",
    cities: ["Kigali", "Butare", "Gisenyi"],
    timezone: "GMT+2 (Africa/Kigali)",
    defaultVat: 18,
    phonePrefix: "+250",
  },
  {
    name: "France",
    flag: "",
    capital: "Paris",
    cities: ["Paris", "Lyon", "Marseille", "Bordeaux", "Lille"],
    timezone: "GMT+1 (Europe/Paris)",
    defaultVat: 20,
    phonePrefix: "+33",
  },
  {
    name: "Belgique",
    flag: "",
    capital: "Bruxelles",
    cities: ["Bruxelles", "Anvers", "Liège", "Charleroi"],
    timezone: "GMT+1 (Europe/Brussels)",
    defaultVat: 21,
    phonePrefix: "+32",
  },
  {
    name: "Canada",
    flag: "",
    capital: "Ottawa",
    cities: ["Montréal", "Ottawa", "Toronto", "Québec"],
    timezone: "GMT-5 (America/Montreal)",
    defaultVat: 15,
    phonePrefix: "+1",
  },
];

export const DEFAULT_COMPANIES: CompanyProfile[] = [
  {
    id: "comp-sahel-tech",
    name: "SAHÉLIENNE TECH & SERVICES SARL",
    shortName: "STS",
    tagline: "Solutions Numériques & Ingénierie Télécoms",
    logoUrl: "",
    nif: "54291/R",
    rccm: "RCCM-NI-NIA-2021-B-1120",
    phone: "+227 90 24 55 12",
    email: "contact@sahel-tech.ne",
    address: "Avenue Charles de Gaulle, Plateau",
    city: "Niamey",
    country: "Niger",
    bankAccount: "SONIBANK Niamey — Compte N° 041029481001/45",
    defaultPaymentMethod: "Carte de Crédit",
    defaultPaymentDetail: "SONIBANK Niamey — Compte N° 041029481001/45",
    signatory: "Le Gérant & Directeur Général",
    showStamp: true,
  },
  {
    id: "comp-atlas-log",
    name: "ATLAS DISTRIBUTION & TRANSIT",
    shortName: "ADT",
    tagline: "Logistique Sahel, Fret & Approvisionnement",
    logoUrl: "",
    nif: "18940/M",
    rccm: "RCCM-NI-ZIN-2019-A-045",
    phone: "+227 96 11 00 23",
    email: "logistique@atlas-transit.ne",
    address: "Zone Franche, Route de Maradi",
    city: "Zinder",
    country: "Niger",
    bankAccount: "BOA Niger — Compte N° 120048172002/10",
    signatory: "La Direction Administrative",
    showStamp: true,
  },
  {
    id: "comp-emo",
    name: "ENTREPRISE MOUSSA OUSMANE",
    shortName: "EMO",
    tagline: "Prestations Générales & Location de Véhicules",
    logoUrl: "",
    nif: "3452/S",
    rccm: "NI-DIF-2017-M-048",
    phone: "+227 97 04 29 12",
    email: "contact@entreprise-emo.ne",
    address: "Boulevard du 15 Avril",
    city: "Mainé Soroa / Diffa",
    country: "Niger",
    bankAccount: "Banque Islamique Diffa — Compte N° 251063453001/65",
    signatory: "Pour le Directeur Général",
    showStamp: true,
  },
];

export const DEFAULT_COMPANY = DEFAULT_COMPANIES[0];

export const COMPANY_INFO = {
  name: DEFAULT_COMPANY.name,
  shortName: DEFAULT_COMPANY.shortName || "STS",
  rccm: DEFAULT_COMPANY.rccm || "",
  nif: DEFAULT_COMPANY.nif || "",
  phone: DEFAULT_COMPANY.phone || "",
  phoneDisplay: DEFAULT_COMPANY.phone || "",
  bankAccount: DEFAULT_COMPANY.bankAccount || "",
  location: `${DEFAULT_COMPANY.city}, ${DEFAULT_COMPANY.country}`,
  country: DEFAULT_COMPANY.country || "Niger",
  signatory: DEFAULT_COMPANY.signatory || "Pour la Direction",
};

export const CURRENT_USER = {
  name: "Amadou Diallo",
  role: "Directeur Général",
  email: "contact@sahel-tech.ne",
  company: DEFAULT_COMPANY.name,
  shortName: DEFAULT_COMPANY.shortName || "STS",
  nif: `NIF : ${DEFAULT_COMPANY.nif} · ${DEFAULT_COMPANY.rccm}`,
  city: "Niamey, Niger",
  phone: "+227 90 24 55 12",
  bankAccount: DEFAULT_COMPANY.bankAccount,
  avatarUrl: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150&auto=format&fit=crop&q=80",
};

export const KPIS = {
  totalBilled: {
    label: "Total facturé",
    amount: 12610362,
    variation: "+18.4%",
    isPositive: true,
    subtext: "vs mois dernier",
    invoicesCount: 48,
  },
  totalPaid: {
    label: "Montant encaissé",
    amount: 9850000,
    variation: "+24.0%",
    isPositive: true,
    subtext: "Recouvrement 79%",
    invoicesCount: 28,
  },
  pending: {
    label: "En attente",
    amount: 2100000,
    variation: "-4.2%",
    isPositive: false,
    subtext: "12 non échues",
    invoicesCount: 12,
  },
  overdue: {
    label: "En retard",
    amount: 500000,
    variation: "-15.0%",
    isPositive: false,
    subtext: "2 à relancer",
    invoicesCount: 2,
  },
};

export const MONTHLY_TRENDS = [
  { month: "Jan", billed: 4200000, collected: 3800000 },
  { month: "Fév", billed: 5100000, collected: 4600000 },
  { month: "Mar", billed: 4800000, collected: 4200000 },
  { month: "Avr", billed: 6300000, collected: 5900000 },
  { month: "Mai", billed: 7900000, collected: 7100000 },
  { month: "Juin", billed: 7200000, collected: 6800000 },
  { month: "Juil", billed: 8500000, collected: 7900000 },
  { month: "Août", billed: 9100000, collected: 8200000 },
  { month: "Sep", billed: 10400000, collected: 9100000 },
  { month: "Oct", billed: 12450000, collected: 9850000, isCurrent: true },
];

// Les 3 types de paiement requis expressément par l'utilisateur :
// 1. Mobile Money (Airtel, Moov, MyNita, Amanata)
// 2. Carte bancaire (Visa, Mastercard, GIM-UEMOA)
// 3. Carte de crédit
export const PAYMENT_CHANNELS = [
  {
    type: "Mobile Money" as PaymentMethodType,
    name: "Mobile Money",
    sublabel: "Airtel Money, Moov, MyNita, Amanata",
    amount: 6400000,
    percentage: 65,
    color: "#059669",
    badge: "65%",
    icon: "phone",
  },
  {
    type: "Carte Bancaire" as PaymentMethodType,
    name: "Carte Bancaire",
    sublabel: "Visa, Mastercard, GIM-UEMOA",
    amount: 2450000,
    percentage: 25,
    color: "#2563EB",
    badge: "25%",
    icon: "card",
  },
  {
    type: "Carte de Crédit" as PaymentMethodType,
    name: "Carte de Crédit",
    sublabel: "Cartes bancaires de crédit & affaires",
    amount: 1000000,
    percentage: 10,
    color: "#D97706",
    badge: "10%",
    icon: "credit",
  },
];

export const STATUS_DISTRIBUTION = [
  { status: "payee", label: "Payées", count: 14, percentage: 28, color: "#059669" },
  { status: "envoyee", label: "Envoyées", count: 12, percentage: 24, color: "#D97706" },
  { status: "en_retard", label: "En retard", count: 12, percentage: 24, color: "#DC2626" },
  { status: "brouillon", label: "Brouillons", count: 12, percentage: 24, color: "#64748B" },
];

export const TOP_CLIENTS: Client[] = [
  {
    id: "cl-care",
    name: "CARE INTERNATIONAL",
    contactPerson: "Direction Mission Niger",
    email: "procurement.niger@care.org",
    phone: "+227 97 04 29 12",
    address: "Boulevard du 15 Avril / Antenne Diffa - Mainé Soroa",
    city: "Diffa / Mainé Soroa",
    country: "Niger",
    totalBilled: 161721,
    invoicesCount: 1,
    nif: "",
    whatsapp: "+227 97 04 29 12",
  },
  {
    id: "cl-1",
    name: "Société Sahélienne de BTP",
    contactPerson: "Ibrahim Moussa",
    email: "contact@sahel-btp.ne",
    phone: "+227 96 41 22 10",
    address: "Rue des Bâtisseurs, Quartier Plateau",
    city: "Niamey (Plateau)",
    country: "Niger",
    totalBilled: 4650000,
    invoicesCount: 6,
    nif: "18940/M",
    whatsapp: "+227 96 41 22 10",
  },
  {
    id: "cl-2",
    name: "Nita Tech Solutions",
    contactPerson: "Mariama Souley",
    email: "facturation@nitatech.ne",
    phone: "+227 91 88 43 00",
    address: "Avenue du Sahel, Yantala",
    city: "Niamey (Yantala)",
    country: "Niger",
    totalBilled: 3200000,
    invoicesCount: 4,
    nif: "54291/R",
    whatsapp: "+227 91 88 43 00",
  },
  {
    id: "cl-3",
    name: "Zeyna Agro Industrie SARL",
    contactPerson: "Abdoulaye Garba",
    email: "direction@zeyna-agro.ne",
    phone: "+227 90 12 77 99",
    address: "Zone Industrielle Route Kano",
    city: "Maradi",
    country: "Niger",
    totalBilled: 2150000,
    invoicesCount: 5,
    nif: "3452/S",
    whatsapp: "+227 90 12 77 99",
  },
  {
    id: "cl-4",
    name: "Zamani Distribution SARL",
    contactPerson: "Fati Adamou",
    email: "compta@zamani-distrib.ne",
    phone: "+227 97 50 11 34",
    address: "Grand Marché, Secteur 4",
    city: "Zinder",
    country: "Niger",
    totalBilled: 1450000,
    invoicesCount: 3,
    nif: "89120/P",
    whatsapp: "+227 97 50 11 34",
  },
  {
    id: "cl-5",
    name: "Pharmacie du Grand Marché",
    contactPerson: "Dr. Ousmane Kane",
    email: "pharma.gm@gmail.com",
    phone: "+227 92 33 60 15",
    address: "Place de la Grande Mosquée",
    city: "Niamey (Grand Marché)",
    country: "Niger",
    totalBilled: 1000000,
    invoicesCount: 4,
    nif: "41029/K",
    whatsapp: "+227 92 33 60 15",
  },
  {
    id: "cl-6",
    name: "Mines du Sahara & Énergie",
    contactPerson: "Amadou Diallo",
    email: "direction@sahara-mines.ne",
    phone: "+227 96 11 80 40",
    address: "Zone Industrielle Arlit",
    city: "Agadez",
    country: "Niger",
    totalBilled: 7394000,
    invoicesCount: 4,
    nif: "99102/M",
    whatsapp: "+227 96 11 80 40",
  },
  {
    id: "cl-7",
    name: "Sahel Telecom & Fibre",
    contactPerson: "Mariama Seydou",
    email: "finance@saheltelecom.ne",
    phone: "+227 90 44 11 22",
    address: "Avenue Charles de Gaulle",
    city: "Niamey (Plateau)",
    country: "Niger",
    totalBilled: 5750000,
    invoicesCount: 4,
    nif: "77210/T",
    whatsapp: "+227 90 44 11 22",
  },
  {
    id: "cl-8",
    name: "Grand Hôtel du Niger",
    contactPerson: "Ibrahim Ousmane",
    email: "comptabilite@grandhotel.ne",
    phone: "+227 91 30 00 11",
    address: "Corniche Yantala / Fleuve",
    city: "Niamey (Fleuve)",
    country: "Niger",
    totalBilled: 2230000,
    invoicesCount: 3,
    nif: "33104/H",
    whatsapp: "+227 91 30 00 11",
  },
  {
    id: "cl-9",
    name: "Ciments du Sahel SARL",
    contactPerson: "Moussa Dan Kassa",
    email: "achats@ciments-sahel.ne",
    phone: "+227 98 12 34 56",
    address: "Route de Malbaza",
    city: "Tahoua",
    country: "Niger",
    totalBilled: 7150000,
    invoicesCount: 2,
    nif: "55410/C",
    whatsapp: "+227 98 12 34 56",
  },
  {
    id: "cl-10",
    name: "BTP & Travaux Publics du Fleuve",
    contactPerson: "Ibrahim Saley",
    email: "direction@btp-fleuve.ne",
    phone: "+227 90 22 15 48",
    address: "Boulevard Tanimoune, Goudel",
    city: "Niamey (Goudel)",
    country: "Niger",
    totalBilled: 8450000,
    invoicesCount: 5,
    nif: "88401/F",
    whatsapp: "+227 90 22 15 48",
  },
  {
    id: "cl-11",
    name: "Coopérative Agricole de Dosso",
    contactPerson: "Ousmane Amadou",
    email: "contact@coop-dosso.ne",
    phone: "+227 94 60 33 21",
    address: "Route Nationale 1, Zone Agro",
    city: "Dosso",
    country: "Niger",
    totalBilled: 3120000,
    invoicesCount: 3,
    nif: "12904/D",
    whatsapp: "+227 94 60 33 21",
  },
  {
    id: "cl-12",
    name: "Niger Lait SA",
    contactPerson: "Aïchatou Boubacar",
    email: "commandes@nigerlait.ne",
    phone: "+227 96 55 40 70",
    address: "Zone Industrielle Nord",
    city: "Niamey (Zone Industrielle)",
    country: "Niger",
    totalBilled: 6890000,
    invoicesCount: 4,
    nif: "63102/L",
    whatsapp: "+227 96 55 40 70",
  },
  {
    id: "cl-13",
    name: "Office des Forages Ruraux",
    contactPerson: "Ing. Mahamadou Lawan",
    email: "marches@forages-sahel.ne",
    phone: "+227 91 77 12 30",
    address: "Secteur Hydraulique, Quartier Dan Goulbi",
    city: "Maradi",
    country: "Niger",
    totalBilled: 9400000,
    invoicesCount: 6,
    nif: "44219/O",
    whatsapp: "+227 91 77 12 30",
  },
  {
    id: "cl-14",
    name: "Transport & Transit de l'Aïr",
    contactPerson: "Elhadj Almoustapha",
    email: "transit.air@sahara-fret.ne",
    phone: "+227 97 88 50 14",
    address: "Gare Routière Centrale",
    city: "Agadez",
    country: "Niger",
    totalBilled: 4200000,
    invoicesCount: 3,
    nif: "91034/T",
    whatsapp: "+227 97 88 50 14",
  },
  {
    id: "cl-15",
    name: "Imprimerie Moderne du Sahel",
    contactPerson: "Nana Hadiza K.",
    email: "edition@imprimerie-sahel.ne",
    phone: "+227 92 14 66 90",
    address: "Rue du Commerce, Birni",
    city: "Zinder (Birni)",
    country: "Niger",
    totalBilled: 1850000,
    invoicesCount: 2,
    nif: "20145/I",
    whatsapp: "+227 92 14 66 90",
  },
];

export const MOCK_INVOICES: Invoice[] = [
  // ── FACTURES DÉMO POUR RAPPROCHEMENT INTELLIGENT DE MONTANTS (1 000 000 + 500 000 = 1 500 000 FCFA) ──
  {
    id: "inv-demo-1000",
    number: "FAC-2026-1000",
    invoiceType: "doit",
    clientName: "Société STS SARL",
    clientEmail: "contact@sts-niger.com",
    clientPhone: "+227 90 25 14 30",
    clientCity: "Niamey",
    clientAddress: "Zone Industrielle, Niamey",
    object: "Transport et acheminement de marchandises (Lot 1)",
    issueDate: "2026-11-01",
    dueDate: "2026-11-16",
    status: "payee",
    subtotalHT: 1000000,
    taxRate: 0,
    taxAmount: 0,
    totalTTC: 1000000,
    netToPay: 1000000,
    paidAmount: 1000000,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money (+227 90 25 14 30)",
    items: [
      { id: "it-demo-1", description: "Transport et acheminement de marchandises (Lot 1)", quantity: 1, unitPrice: 1000000, totalHT: 1000000 },
    ],
  },
  {
    id: "inv-demo-500",
    number: "FAC-2026-0500",
    invoiceType: "doit",
    clientName: "Entreprise Sahel & Énergie",
    clientEmail: "direction@sahel-energie.ne",
    clientPhone: "+227 96 11 80 40",
    clientCity: "Agadez",
    clientAddress: "Quartier Commercial, Agadez",
    object: "Maintenance technique et supervision de parc",
    issueDate: "2026-11-03",
    dueDate: "2026-11-18",
    status: "envoyee",
    subtotalHT: 500000,
    taxRate: 0,
    taxAmount: 0,
    totalTTC: 500000,
    netToPay: 500000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Moov Money (+227 96 11 80 40)",
    items: [
      { id: "it-demo-2", description: "Maintenance technique et supervision de parc", quantity: 1, unitPrice: 500000, totalHT: 500000 },
    ],
  },
  // ── FACTURE EXEMPLE OFFICIELLE N°105 (Modèle Décompte en Cascade SYSCOHADA / Niger) ──
  {
    id: "inv-cascade-105",
    number: "FAC-105",
    invoiceType: "doit",
    clientName: "Société STS SARL",
    clientEmail: "contact@sts-niger.com",
    clientPhone: "+227 90 25 14 30",
    clientCity: "Niamey",
    clientAddress: "Zone Industrielle, Niamey",
    object: "Fourniture et prestations commerciales (Norme SYSCOHADA)",
    issueDate: "2026-11-08",
    dueDate: "2026-11-23",
    status: "envoyee",
    subtotalHT: 15000000,
    discountPercent: 8,
    discountAmount: 1200000,
    netCommercial: 13800000,
    escomptePercent: 5,
    escompteAmount: 690000,
    netFinancier: 13110000,
    advanceAmount: 2500000,
    taxableHT: 10610000,
    taxRate: 19,
    taxAmount: 2015900,
    totalTTC: 12625900,
    precompteRate: 2,
    precompteAmount: 252518,
    netToPay: 12373382,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money (+227 90 24 55 12) / Virement SONIBANK",
    items: [
      {
        id: "it-105-1",
        description: "Fourniture et prestations commerciales",
        quantity: 1,
        unitPrice: 15000000,
        totalHT: 15000000,
        unit: "FORFAIT",
        currency: "FCFA",
      },
    ],
  },
  // ── 8 FACTURES PAYÉES (Pages 1 & 2) ──
  {
    id: "inv-emo-001",
    number: "FACTURE N°1/EMO/2026",
    invoiceType: "doit",
    clientName: "CARE INTERNATIONAL",
    clientEmail: "procurement.niger@care.org",
    clientPhone: "+227 97 04 29 12",
    clientCity: "Diffa / Mainé Soroa",
    clientAddress: "Boulevard du 15 Avril / Antenne Diffa",
    object: "Location d'un véhicule Hard-top pendant trois (03) jours avec chauffeur sans carburant.",
    issueDate: "2026-05-19",
    dueDate: "2026-06-03",
    status: "payee",
    subtotalHT: 135900,
    taxRate: 18,
    taxAmount: 24462,
    totalTTC: 160362,
    paidAmount: 160362,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money / Banque Islamique Diffa (N° 251063453001/65)",
    items: [
      { id: "it-emo-1", description: "Location d'un véhicule Hard-top pendant 3 jours", quantity: 3, unitPrice: 45300, totalHT: 135900 },
    ],
  },
  {
    id: "inv-av-001",
    number: "AVOIR-2026-0012",
    invoiceType: "avoir",
    originalInvoiceRef: "FACTURE N°1/EMO/2026",
    avoirReason: "Retour de matériel & réduction commerciale accordée",
    clientName: "CARE INTERNATIONAL",
    clientEmail: "procurement.niger@care.org",
    clientPhone: "+227 97 04 29 12",
    clientCity: "Diffa / Mainé Soroa",
    clientAddress: "Boulevard du 15 Avril / Antenne Diffa",
    object: "Avoir sur prestation de transport : réajustement 1 journée",
    issueDate: "2026-05-22",
    dueDate: "2026-06-05",
    status: "payee",
    subtotalHT: 45300,
    taxRate: 18,
    taxAmount: 8154,
    totalTTC: 53454,
    netToPay: 53454,
    paidAmount: 53454,
    paymentMethod: "Mobile Money",
    paymentDetail: "Remboursement Airtel Money",
    items: [
      { id: "it-av-1", description: "Avoir pour 1 jour de location non effectué", quantity: 1, unitPrice: 45300, totalHT: 45300 },
    ],
  },
  {
    id: "inv-pro-001",
    number: "PRO-2026-0089",
    invoiceType: "proforma",
    proformaValidityDays: 30,
    clientName: "Nita Tech Solutions",
    clientEmail: "facturation@nitatech.ne",
    clientPhone: "+227 91 88 43 00",
    clientCity: "Niamey (Yantala)",
    clientAddress: "Avenue du Sahel, Yantala",
    object: "Facture Proforma : Déploiement infrastructure Cloud et sécurité",
    issueDate: "2026-10-15",
    dueDate: "2026-11-15",
    status: "envoyee",
    subtotalHT: 3500000,
    taxRate: 19,
    taxAmount: 665000,
    totalTTC: 4165000,
    netToPay: 4165000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel / Moov Money",
    items: [
      { id: "it-pro-1", description: "Audit préliminaire et architecture réseau sécurisé", quantity: 1, unitPrice: 1500000, totalHT: 1500000 },
      { id: "it-pro-2", description: "Serveurs cloud haute disponibilité et sauvegarde", quantity: 2, unitPrice: 1000000, totalHT: 2000000 },
    ],
  },
  {
    id: "inv-0048",
    number: "FAC-2026-0048",
    invoiceType: "doit",
    clientName: "Société Sahélienne de BTP",
    clientEmail: "contact@sahel-btp.ne",
    clientPhone: "+227 96 41 22 10",
    clientCity: "Niamey (Plateau)",
    clientAddress: "Rue des Bâtisseurs, Quartier Plateau",
    issueDate: "2026-10-10",
    dueDate: "2026-10-25",
    status: "payee",
    subtotalHT: 1250000,
    taxRate: 18,
    taxAmount: 225000,
    totalTTC: 1475000,
    paidAmount: 1475000,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money (+227 96 41 22 10)",
    items: [
      { id: "it-1", description: "Audit infrastructure réseau & sécurité", quantity: 1, unitPrice: 750000, totalHT: 750000 },
      { id: "it-2", description: "Licences logicielles annuelles (5 postes)", quantity: 5, unitPrice: 100000, totalHT: 500000 },
    ],
  },
  {
    id: "inv-0045",
    number: "FAC-2026-0045",
    invoiceType: "doit",
    clientName: "Zamani Distribution SARL",
    clientEmail: "compta@zamani-distrib.ne",
    clientPhone: "+227 97 50 11 34",
    clientCity: "Zinder",
    object: "Fourniture de marchandises & consignation d'emballages",
    issueDate: "2026-10-02",
    dueDate: "2026-10-17",
    status: "payee",
    subtotalHT: 1500000,
    taxRate: 18,
    taxAmount: 270000,
    totalTTC: 1770000,
    consignationAmount: 80000,
    netToPay: 1850000,
    paidAmount: 1850000,
    paymentMethod: "Carte de Crédit",
    paymentDetail: "Carte Crédit Entreprise",
    items: [
      { id: "it-5", description: "Fourniture de produits sous emballages consignés (lots)", quantity: 1, unitPrice: 1500000, totalHT: 1500000 },
    ],
  },
  {
    id: "inv-0043",
    number: "FAC-2026-0043",
    clientName: "Mines du Sahara & Énergie",
    clientEmail: "direction@sahara-mines.ne",
    clientPhone: "+227 96 11 80 40",
    clientCity: "Agadez",
    issueDate: "2026-09-28",
    dueDate: "2026-10-13",
    status: "payee",
    subtotalHT: 2800000,
    taxRate: 18,
    taxAmount: 504000,
    totalTTC: 3304000,
    paidAmount: 3304000,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Mastercard Business",
    items: [
      { id: "it-7", description: "Interconnexion télécom site minier Arlit", quantity: 1, unitPrice: 2800000, totalHT: 2800000 },
    ],
  },
  {
    id: "inv-0040",
    number: "FAC-2026-0040",
    clientName: "Sahel Telecom & Fibre",
    clientEmail: "finance@saheltelecom.ne",
    clientPhone: "+227 90 44 11 22",
    clientCity: "Niamey (Plateau)",
    issueDate: "2026-09-15",
    dueDate: "2026-09-30",
    status: "payee",
    subtotalHT: 2118644,
    taxRate: 18,
    taxAmount: 381356,
    totalTTC: 2500000,
    paidAmount: 2500000,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Visa Gold Business",
    items: [
      { id: "it-40", description: "Fourniture liaison fibre optique 100 Mbps", quantity: 1, unitPrice: 2118644, totalHT: 2118644 },
    ],
  },
  {
    id: "inv-0038",
    number: "FAC-2026-0038",
    clientName: "Grand Hôtel du Niger",
    clientEmail: "comptabilite@grandhotel.ne",
    clientPhone: "+227 91 30 00 11",
    clientCity: "Niamey (Fleuve)",
    issueDate: "2026-09-10",
    dueDate: "2026-09-25",
    status: "payee",
    subtotalHT: 720339,
    taxRate: 18,
    taxAmount: 129661,
    totalTTC: 850000,
    paidAmount: 850000,
    paymentMethod: "Mobile Money",
    paymentDetail: "Moov Money (+227 91 30 00 11)",
    items: [
      { id: "it-38", description: "Maintenance réseau Wi-Fi clientèle et serveurs", quantity: 1, unitPrice: 720339, totalHT: 720339 },
    ],
  },
  {
    id: "inv-0035",
    number: "FAC-2026-0035",
    clientName: "Ciments du Sahel SARL",
    clientEmail: "achats@ciments-sahel.ne",
    clientPhone: "+227 98 12 34 56",
    clientCity: "Tahoua",
    issueDate: "2026-09-01",
    dueDate: "2026-09-16",
    status: "payee",
    subtotalHT: 3559322,
    taxRate: 18,
    taxAmount: 640678,
    totalTTC: 4200000,
    paidAmount: 4200000,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "GIM-UEMOA Business",
    items: [
      { id: "it-35", description: "Installation système de pesage & traçabilité camion", quantity: 1, unitPrice: 3559322, totalHT: 3559322 },
    ],
  },
  {
    id: "inv-0032",
    number: "FAC-2026-0032",
    clientName: "Nita Tech Solutions",
    clientEmail: "facturation@nitatech.ne",
    clientPhone: "+227 91 88 43 00",
    clientCity: "Niamey (Yantala)",
    issueDate: "2026-08-25",
    dueDate: "2026-09-09",
    status: "payee",
    subtotalHT: 830508,
    taxRate: 18,
    taxAmount: 149492,
    totalTTC: 980000,
    paidAmount: 980000,
    paymentMethod: "Mobile Money",
    paymentDetail: "MyNita / Amanata",
    items: [
      { id: "it-32", description: "Hébergement Cloud sécurisé Sahel (Trimestre)", quantity: 1, unitPrice: 830508, totalHT: 830508 },
    ],
  },
  {
    id: "inv-0020",
    number: "FAC-2026-0020",
    clientName: "Société Sahélienne de BTP",
    clientEmail: "contact@sahel-btp.ne",
    clientPhone: "+227 96 41 22 10",
    clientCity: "Niamey (Plateau)",
    issueDate: "2026-08-15",
    dueDate: "2026-08-30",
    status: "payee",
    subtotalHT: 1779661,
    taxRate: 18,
    taxAmount: 320339,
    totalTTC: 2100000,
    paidAmount: 2100000,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money Entreprise",
    items: [
      { id: "it-20", description: "Travaux d'électricité et groupes électrogènes", quantity: 1, unitPrice: 1779661, totalHT: 1779661 },
    ],
  },
  {
    id: "inv-0019",
    number: "FAC-2026-0019",
    clientName: "Zamani Distribution SARL",
    clientEmail: "compta@zamani-distrib.ne",
    clientPhone: "+227 97 50 11 34",
    clientCity: "Zinder",
    issueDate: "2026-08-10",
    dueDate: "2026-08-25",
    status: "payee",
    subtotalHT: 1144068,
    taxRate: 18,
    taxAmount: 205932,
    totalTTC: 1350000,
    paidAmount: 1350000,
    paymentMethod: "Carte de Crédit",
    paymentDetail: "Carte Crédit Entreprise",
    items: [
      { id: "it-19", description: "Audit comptable et paramétrage logiciel stock", quantity: 1, unitPrice: 1144068, totalHT: 1144068 },
    ],
  },
  {
    id: "inv-0018",
    number: "FAC-2026-0018",
    clientName: "Mines du Sahara & Énergie",
    clientEmail: "direction@sahara-mines.ne",
    clientPhone: "+227 96 11 80 40",
    clientCity: "Agadez",
    issueDate: "2026-08-01",
    dueDate: "2026-08-16",
    status: "payee",
    subtotalHT: 3813559,
    taxRate: 18,
    taxAmount: 686441,
    totalTTC: 4500000,
    paidAmount: 4500000,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Mastercard Business",
    items: [
      { id: "it-18", description: "Fourniture stations météo autonomes pour carrières", quantity: 2, unitPrice: 1906780, totalHT: 3813559 },
    ],
  },
  {
    id: "inv-0017",
    number: "FAC-2026-0017",
    clientName: "CARE INTERNATIONAL",
    clientEmail: "procurement.niger@care.org",
    clientPhone: "+227 97 04 29 12",
    clientCity: "Diffa / Mainé Soroa",
    issueDate: "2026-07-20",
    dueDate: "2026-08-04",
    status: "payee",
    subtotalHT: 754237,
    taxRate: 18,
    taxAmount: 135763,
    totalTTC: 890000,
    paidAmount: 890000,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money Diffa",
    items: [
      { id: "it-17", description: "Maintenance flottes véhicules humanitaires", quantity: 1, unitPrice: 754237, totalHT: 754237 },
    ],
  },
  {
    id: "inv-0016",
    number: "FAC-2026-0016",
    clientName: "Grand Hôtel du Niger",
    clientEmail: "comptabilite@grandhotel.ne",
    clientPhone: "+227 91 30 00 11",
    clientCity: "Niamey (Fleuve)",
    issueDate: "2026-07-15",
    dueDate: "2026-07-30",
    status: "payee",
    subtotalHT: 974576,
    taxRate: 18,
    taxAmount: 175424,
    totalTTC: 1150000,
    paidAmount: 1150000,
    paymentMethod: "Mobile Money",
    paymentDetail: "Moov Money Niger",
    items: [
      { id: "it-16", description: "Système de contrôle d'accès biométrique chambres", quantity: 1, unitPrice: 974576, totalHT: 974576 },
    ],
  },
  {
    id: "inv-0015",
    number: "FAC-2026-0015",
    clientName: "Sahel Telecom & Fibre",
    clientEmail: "finance@saheltelecom.ne",
    clientPhone: "+227 90 44 11 22",
    clientCity: "Niamey (Plateau)",
    issueDate: "2026-07-01",
    dueDate: "2026-07-16",
    status: "payee",
    subtotalHT: 2711864,
    taxRate: 18,
    taxAmount: 488136,
    totalTTC: 3200000,
    paidAmount: 3200000,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Visa Corporate",
    items: [
      { id: "it-15", description: "Contrat d'interconnexion data datacenter Plateau", quantity: 1, unitPrice: 2711864, totalHT: 2711864 },
    ],
  },

  // ── 12 FACTURES ENVOYÉES (Pages 1 & 2) ──
  {
    id: "inv-0047",
    number: "FAC-2026-0047",
    clientName: "Nita Tech Solutions",
    clientEmail: "facturation@nitatech.ne",
    clientPhone: "+227 91 88 43 00",
    clientCity: "Niamey (Yantala)",
    issueDate: "2026-10-08",
    dueDate: "2026-10-23",
    status: "envoyee",
    subtotalHT: 820000,
    taxRate: 18,
    taxAmount: 147600,
    totalTTC: 967600,
    paidAmount: 0,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Carte Visa Business",
    items: [
      { id: "it-3", description: "Développement module d'interconnexion API", quantity: 1, unitPrice: 820000, totalHT: 820000 },
    ],
  },
  {
    id: "inv-0042",
    number: "FAC-2026-0042",
    clientName: "Société Sahélienne de BTP",
    clientEmail: "contact@sahel-btp.ne",
    clientPhone: "+227 96 41 22 10",
    clientCity: "Niamey (Plateau)",
    issueDate: "2026-10-14",
    dueDate: "2026-10-29",
    status: "envoyee",
    subtotalHT: 1567797,
    taxRate: 18,
    taxAmount: 282203,
    totalTTC: 1850000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money Entreprise",
    items: [
      { id: "it-42", description: "Câblage structuré chantier BTP Siège", quantity: 1, unitPrice: 1567797, totalHT: 1567797 },
    ],
  },
  {
    id: "inv-0039",
    number: "FAC-2026-0039",
    clientName: "Zeyna Agro Industrie SARL",
    clientEmail: "direction@zeyna-agro.ne",
    clientPhone: "+227 90 12 77 99",
    clientCity: "Maradi",
    issueDate: "2026-10-15",
    dueDate: "2026-10-30",
    status: "envoyee",
    subtotalHT: 1822034,
    taxRate: 18,
    taxAmount: 327966,
    totalTTC: 2150000,
    paidAmount: 0,
    paymentMethod: "Carte de Crédit",
    paymentDetail: "Carte Crédit Entreprise",
    items: [
      { id: "it-39", description: "Fourniture capteurs IoT silos de céréales", quantity: 5, unitPrice: 364407, totalHT: 1822034 },
    ],
  },
  {
    id: "inv-0036",
    number: "FAC-2026-0036",
    clientName: "CARE INTERNATIONAL",
    clientEmail: "procurement.niger@care.org",
    clientPhone: "+227 97 04 29 12",
    clientCity: "Diffa / Mainé Soroa",
    issueDate: "2026-10-18",
    dueDate: "2026-11-02",
    status: "envoyee",
    subtotalHT: 542373,
    taxRate: 18,
    taxAmount: 97627,
    totalTTC: 640000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money Diffa",
    items: [
      { id: "it-36", description: "Kit panneaux solaires pour poste de santé mobile", quantity: 2, unitPrice: 271186, totalHT: 542373 },
    ],
  },
  {
    id: "inv-0033",
    number: "FAC-2026-0033",
    clientName: "Mines du Sahara & Énergie",
    clientEmail: "direction@sahara-mines.ne",
    clientPhone: "+227 96 11 80 40",
    clientCity: "Agadez",
    issueDate: "2026-10-19",
    dueDate: "2026-11-03",
    status: "envoyee",
    subtotalHT: 1016949,
    taxRate: 18,
    taxAmount: 183051,
    totalTTC: 1200000,
    paidAmount: 0,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Visa Corporate",
    items: [
      { id: "it-33", description: "Assistance technique géolocalisation flottes", quantity: 1, unitPrice: 1016949, totalHT: 1016949 },
    ],
  },
  {
    id: "inv-0030",
    number: "FAC-2026-0030",
    clientName: "Zamani Distribution SARL",
    clientEmail: "compta@zamani-distrib.ne",
    clientPhone: "+227 97 50 11 34",
    clientCity: "Zinder",
    issueDate: "2026-10-20",
    dueDate: "2026-11-04",
    status: "envoyee",
    subtotalHT: 2627119,
    taxRate: 18,
    taxAmount: 472881,
    totalTTC: 3100000,
    paidAmount: 0,
    paymentMethod: "Carte de Crédit",
    paymentDetail: "Mastercard Affaires",
    items: [
      { id: "it-30", description: "Déploiement logiciel de caisse multi-boutiques", quantity: 1, unitPrice: 2627119, totalHT: 2627119 },
    ],
  },
  {
    id: "inv-0028",
    number: "FAC-2026-0028",
    clientName: "Pharmacie du Grand Marché",
    clientEmail: "pharma.gm@gmail.com",
    clientPhone: "+227 92 33 60 15",
    clientCity: "Niamey (Grand Marché)",
    issueDate: "2026-10-21",
    dueDate: "2026-11-05",
    status: "envoyee",
    subtotalHT: 610169,
    taxRate: 18,
    taxAmount: 109831,
    totalTTC: 720000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Amanata / MyNita",
    items: [
      { id: "it-28", description: "Système onduleur et régulation d'énergie", quantity: 1, unitPrice: 610169, totalHT: 610169 },
    ],
  },
  {
    id: "inv-0014",
    number: "FAC-2026-0014",
    clientName: "Zeyna Agro Industrie SARL",
    clientEmail: "direction@zeyna-agro.ne",
    clientPhone: "+227 90 12 77 99",
    clientCity: "Maradi",
    issueDate: "2026-10-22",
    dueDate: "2026-11-06",
    status: "envoyee",
    subtotalHT: 1228814,
    taxRate: 18,
    taxAmount: 221186,
    totalTTC: 1450000,
    paidAmount: 0,
    paymentMethod: "Carte de Crédit",
    paymentDetail: "Carte Crédit Entreprise",
    items: [
      { id: "it-14", description: "Fourniture convoyeurs à grain motorisés", quantity: 1, unitPrice: 1228814, totalHT: 1228814 },
    ],
  },
  {
    id: "inv-0013",
    number: "FAC-2026-0013",
    clientName: "Ciments du Sahel SARL",
    clientEmail: "achats@ciments-sahel.ne",
    clientPhone: "+227 98 12 34 56",
    clientCity: "Tahoua",
    issueDate: "2026-10-23",
    dueDate: "2026-11-07",
    status: "envoyee",
    subtotalHT: 2330508,
    taxRate: 18,
    taxAmount: 419492,
    totalTTC: 2750000,
    paidAmount: 0,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "GIM-UEMOA Business",
    items: [
      { id: "it-13", description: "Audit énergétique fours cimenterie Tahoua", quantity: 1, unitPrice: 2330508, totalHT: 2330508 },
    ],
  },
  {
    id: "inv-0012",
    number: "FAC-2026-0012",
    clientName: "Pharmacie du Grand Marché",
    clientEmail: "pharma.gm@gmail.com",
    clientPhone: "+227 92 33 60 15",
    clientCity: "Niamey (Grand Marché)",
    issueDate: "2026-10-24",
    dueDate: "2026-11-08",
    status: "envoyee",
    subtotalHT: 449153,
    taxRate: 18,
    taxAmount: 80847,
    totalTTC: 530000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Amanata / MyNita",
    items: [
      { id: "it-12", description: "Fourniture tiroirs sécurisés et caisses électroniques", quantity: 1, unitPrice: 449153, totalHT: 449153 },
    ],
  },
  {
    id: "inv-0011",
    number: "FAC-2026-0011",
    clientName: "Nita Tech Solutions",
    clientEmail: "facturation@nitatech.ne",
    clientPhone: "+227 91 88 43 00",
    clientCity: "Niamey (Yantala)",
    issueDate: "2026-10-24",
    dueDate: "2026-11-08",
    status: "envoyee",
    subtotalHT: 1601695,
    taxRate: 18,
    taxAmount: 288305,
    totalTTC: 1890000,
    paidAmount: 0,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Visa Corporate",
    items: [
      { id: "it-11", description: "Fourniture serveurs de virtualisation", quantity: 1, unitPrice: 1601695, totalHT: 1601695 },
    ],
  },
  {
    id: "inv-0010",
    number: "FAC-2026-0010",
    clientName: "Société Sahélienne de BTP",
    clientEmail: "contact@sahel-btp.ne",
    clientPhone: "+227 96 41 22 10",
    clientCity: "Niamey (Plateau)",
    issueDate: "2026-10-25",
    dueDate: "2026-11-09",
    status: "envoyee",
    subtotalHT: 830508,
    taxRate: 18,
    taxAmount: 149492,
    totalTTC: 980000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money Entreprise",
    items: [
      { id: "it-10", description: "Raccordement réseau fibre chantier Dosso", quantity: 1, unitPrice: 830508, totalHT: 830508 },
    ],
  },

  // ── 12 FACTURES EN RETARD (Pages 1 & 2) ──
  {
    id: "inv-0046",
    number: "FAC-2026-0046",
    clientName: "Zeyna Agro Industrie SARL",
    clientEmail: "direction@zeyna-agro.ne",
    clientPhone: "+227 90 12 77 99",
    clientCity: "Maradi",
    issueDate: "2026-09-20",
    dueDate: "2026-10-05",
    status: "en_retard",
    subtotalHT: 423729,
    taxRate: 18,
    taxAmount: 76271,
    totalTTC: 500000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Moov Money Niger",
    items: [
      { id: "it-4", description: "Maintenance système de gestion des stocks", quantity: 1, unitPrice: 423729, totalHT: 423729 },
    ],
  },
  {
    id: "inv-0041",
    number: "FAC-2026-0041",
    clientName: "Société Sahélienne de BTP",
    clientEmail: "contact@sahel-btp.ne",
    clientPhone: "+227 96 41 22 10",
    clientCity: "Niamey (Plateau)",
    issueDate: "2026-09-18",
    dueDate: "2026-10-03",
    status: "en_retard",
    subtotalHT: 1398305,
    taxRate: 18,
    taxAmount: 251695,
    totalTTC: 1650000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money (+227 96 41 22 10)",
    items: [
      { id: "it-41", description: "Installation interphones et caméras surveillance", quantity: 1, unitPrice: 1398305, totalHT: 1398305 },
    ],
  },
  {
    id: "inv-0037",
    number: "FAC-2026-0037",
    clientName: "Mines du Sahara & Énergie",
    clientEmail: "direction@sahara-mines.ne",
    clientPhone: "+227 96 11 80 40",
    clientCity: "Agadez",
    issueDate: "2026-09-12",
    dueDate: "2026-09-27",
    status: "en_retard",
    subtotalHT: 2449153,
    taxRate: 18,
    taxAmount: 440847,
    totalTTC: 2890000,
    paidAmount: 0,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Mastercard Business",
    items: [
      { id: "it-37", description: "Téléphonie IP et standard d'entreprise Agadez", quantity: 1, unitPrice: 2449153, totalHT: 2449153 },
    ],
  },
  {
    id: "inv-0034",
    number: "FAC-2026-0034",
    clientName: "Sahel Telecom & Fibre",
    clientEmail: "finance@saheltelecom.ne",
    clientPhone: "+227 90 44 11 22",
    clientCity: "Niamey (Plateau)",
    issueDate: "2026-09-05",
    dueDate: "2026-09-20",
    status: "en_retard",
    subtotalHT: 1228814,
    taxRate: 18,
    taxAmount: 221186,
    totalTTC: 1450000,
    paidAmount: 0,
    paymentMethod: "Carte de Crédit",
    paymentDetail: "Carte Crédit Entreprise",
    items: [
      { id: "it-34", description: "Audit sécurité passerelles radio et relais", quantity: 1, unitPrice: 1228814, totalHT: 1228814 },
    ],
  },
  {
    id: "inv-0031",
    number: "FAC-2026-0031",
    clientName: "Grand Hôtel du Niger",
    clientEmail: "comptabilite@grandhotel.ne",
    clientPhone: "+227 91 30 00 11",
    clientCity: "Niamey (Fleuve)",
    issueDate: "2026-09-02",
    dueDate: "2026-09-17",
    status: "en_retard",
    subtotalHT: 788136,
    taxRate: 18,
    taxAmount: 141864,
    totalTTC: 930000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money",
    items: [
      { id: "it-31", description: "Rénovation câblage baie de brassage", quantity: 1, unitPrice: 788136, totalHT: 788136 },
    ],
  },
  {
    id: "inv-0027",
    number: "FAC-2026-0027",
    clientName: "Nita Tech Solutions",
    clientEmail: "facturation@nitatech.ne",
    clientPhone: "+227 91 88 43 00",
    clientCity: "Niamey (Yantala)",
    issueDate: "2026-08-28",
    dueDate: "2026-09-12",
    status: "en_retard",
    subtotalHT: 949153,
    taxRate: 18,
    taxAmount: 170847,
    totalTTC: 1120000,
    paidAmount: 0,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Visa Business UEMOA",
    items: [
      { id: "it-27", description: "Formation équipes sécurité réseau (Session 2)", quantity: 2, unitPrice: 474576, totalHT: 949153 },
    ],
  },
  {
    id: "inv-0022",
    number: "FAC-2026-0022",
    clientName: "Pharmacie du Grand Marché",
    clientEmail: "pharma.gm@gmail.com",
    clientPhone: "+227 92 33 60 15",
    clientCity: "Niamey (Grand Marché)",
    issueDate: "2026-08-20",
    dueDate: "2026-09-04",
    status: "en_retard",
    subtotalHT: 322034,
    taxRate: 18,
    taxAmount: 57966,
    totalTTC: 380000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Moov Money",
    items: [
      { id: "it-22", description: "Mise à jour logiciel ordonnancier certifié", quantity: 1, unitPrice: 322034, totalHT: 322034 },
    ],
  },
  {
    id: "inv-0009",
    number: "FAC-2026-0009",
    clientName: "CARE INTERNATIONAL",
    clientEmail: "procurement.niger@care.org",
    clientPhone: "+227 97 04 29 12",
    clientCity: "Diffa / Mainé Soroa",
    issueDate: "2026-08-10",
    dueDate: "2026-08-25",
    status: "en_retard",
    subtotalHT: 635593,
    taxRate: 18,
    taxAmount: 114407,
    totalTTC: 750000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money Diffa",
    items: [
      { id: "it-9", description: "Assistance télécom par satellite zone reculée", quantity: 1, unitPrice: 635593, totalHT: 635593 },
    ],
  },
  {
    id: "inv-0008",
    number: "FAC-2026-0008",
    clientName: "Grand Hôtel du Niger",
    clientEmail: "comptabilite@grandhotel.ne",
    clientPhone: "+227 91 30 00 11",
    clientCity: "Niamey (Fleuve)",
    issueDate: "2026-08-05",
    dueDate: "2026-08-20",
    status: "en_retard",
    subtotalHT: 1355932,
    taxRate: 18,
    taxAmount: 244068,
    totalTTC: 1600000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Moov Money Niger",
    items: [
      { id: "it-8", description: "Rénovation sonorisation salles de conférences", quantity: 1, unitPrice: 1355932, totalHT: 1355932 },
    ],
  },
  {
    id: "inv-0007",
    number: "FAC-2026-0007",
    clientName: "Zamani Distribution SARL",
    clientEmail: "compta@zamani-distrib.ne",
    clientPhone: "+227 97 50 11 34",
    clientCity: "Zinder",
    issueDate: "2026-07-28",
    dueDate: "2026-08-12",
    status: "en_retard",
    subtotalHT: 1949153,
    taxRate: 18,
    taxAmount: 350847,
    totalTTC: 2300000,
    paidAmount: 0,
    paymentMethod: "Carte de Crédit",
    paymentDetail: "Carte Crédit Entreprise",
    items: [
      { id: "it-7b", description: "Fourniture armoires de stockage réfrigérées", quantity: 2, unitPrice: 974576, totalHT: 1949153 },
    ],
  },
  {
    id: "inv-0006",
    number: "FAC-2026-0006",
    clientName: "Sahel Telecom & Fibre",
    clientEmail: "finance@saheltelecom.ne",
    clientPhone: "+227 90 44 11 22",
    clientCity: "Niamey (Plateau)",
    issueDate: "2026-07-10",
    dueDate: "2026-07-25",
    status: "en_retard",
    subtotalHT: 2881356,
    taxRate: 18,
    taxAmount: 518644,
    totalTTC: 3400000,
    paidAmount: 0,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Visa Corporate",
    items: [
      { id: "it-6b", description: "Sous-traitance génie civil tranchées optiques", quantity: 1, unitPrice: 2881356, totalHT: 2881356 },
    ],
  },
  {
    id: "inv-0005",
    number: "FAC-2026-0005",
    clientName: "Zeyna Agro Industrie SARL",
    clientEmail: "direction@zeyna-agro.ne",
    clientPhone: "+227 90 12 77 99",
    clientCity: "Maradi",
    issueDate: "2026-06-25",
    dueDate: "2026-07-10",
    status: "en_retard",
    subtotalHT: 754237,
    taxRate: 18,
    taxAmount: 135763,
    totalTTC: 890000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money Maradi",
    items: [
      { id: "it-5b", description: "Maintenance balances de calibrage oignons", quantity: 1, unitPrice: 754237, totalHT: 754237 },
    ],
  },

  // ── 12 FACTURES BROUILLONS (Pages 1 & 2) ──
  {
    id: "inv-0044",
    number: "FAC-2026-0044",
    clientName: "Pharmacie du Grand Marché",
    clientEmail: "pharma.gm@gmail.com",
    clientPhone: "+227 92 33 60 15",
    clientCity: "Niamey (Grand Marché)",
    issueDate: "2026-10-11",
    dueDate: "2026-10-26",
    status: "brouillon",
    subtotalHT: 250000,
    taxRate: 18,
    taxAmount: 45000,
    totalTTC: 295000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Amanata / MyNita",
    items: [
      { id: "it-6", description: "Installation terminal de vente & formation", quantity: 1, unitPrice: 250000, totalHT: 250000 },
    ],
  },
  {
    id: "inv-0029",
    number: "FAC-2026-0029",
    clientName: "Grand Hôtel du Niger",
    clientEmail: "comptabilite@grandhotel.ne",
    clientPhone: "+227 91 30 00 11",
    clientCity: "Niamey (Fleuve)",
    issueDate: "2026-10-22",
    dueDate: "2026-11-06",
    status: "brouillon",
    subtotalHT: 381356,
    taxRate: 18,
    taxAmount: 68644,
    totalTTC: 450000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money",
    items: [
      { id: "it-29", description: "Configuration portail captif visiteurs", quantity: 1, unitPrice: 381356, totalHT: 381356 },
    ],
  },
  {
    id: "inv-0026",
    number: "FAC-2026-0026",
    clientName: "Sahel Telecom & Fibre",
    clientEmail: "finance@saheltelecom.ne",
    clientPhone: "+227 90 44 11 22",
    clientCity: "Niamey (Plateau)",
    issueDate: "2026-10-23",
    dueDate: "2026-11-07",
    status: "brouillon",
    subtotalHT: 1525424,
    taxRate: 18,
    taxAmount: 274576,
    totalTTC: 1800000,
    paidAmount: 0,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Visa Business",
    items: [
      { id: "it-26", description: "Extension couverture radio Wimax", quantity: 1, unitPrice: 1525424, totalHT: 1525424 },
    ],
  },
  {
    id: "inv-0025",
    number: "FAC-2026-0025",
    clientName: "CARE INTERNATIONAL",
    clientEmail: "procurement.niger@care.org",
    clientPhone: "+227 97 04 29 12",
    clientCity: "Diffa / Mainé Soroa",
    issueDate: "2026-10-24",
    dueDate: "2026-11-08",
    status: "brouillon",
    subtotalHT: 440678,
    taxRate: 18,
    taxAmount: 79322,
    totalTTC: 520000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money Diffa",
    items: [
      { id: "it-25", description: "Fourniture tablettes de collecte de données terrain", quantity: 4, unitPrice: 110169, totalHT: 440678 },
    ],
  },
  {
    id: "inv-0024",
    number: "FAC-2026-0024",
    clientName: "Ciments du Sahel SARL",
    clientEmail: "achats@ciments-sahel.ne",
    clientPhone: "+227 98 12 34 56",
    clientCity: "Tahoua",
    issueDate: "2026-10-24",
    dueDate: "2026-11-08",
    status: "brouillon",
    subtotalHT: 2500000,
    taxRate: 18,
    taxAmount: 450000,
    totalTTC: 2950000,
    paidAmount: 0,
    paymentMethod: "Carte de Crédit",
    paymentDetail: "Carte Crédit Affaires",
    items: [
      { id: "it-24", description: "Maintenance annuelle pont-bascule numérique", quantity: 1, unitPrice: 2500000, totalHT: 2500000 },
    ],
  },
  {
    id: "inv-0023",
    number: "FAC-2026-0023",
    clientName: "Société Sahélienne de BTP",
    clientEmail: "contact@sahel-btp.ne",
    clientPhone: "+227 96 41 22 10",
    clientCity: "Niamey (Plateau)",
    issueDate: "2026-10-25",
    dueDate: "2026-11-09",
    status: "brouillon",
    subtotalHT: 262712,
    taxRate: 18,
    taxAmount: 47288,
    totalTTC: 310000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money (+227 96 41 22 10)",
    items: [
      { id: "it-23", description: "Fournitures consommables imprimantes plans", quantity: 1, unitPrice: 262712, totalHT: 262712 },
    ],
  },
  {
    id: "inv-0021",
    number: "FAC-2026-0021",
    clientName: "Zamani Distribution SARL",
    clientEmail: "compta@zamani-distrib.ne",
    clientPhone: "+227 97 50 11 34",
    clientCity: "Zinder",
    issueDate: "2026-10-25",
    dueDate: "2026-11-09",
    status: "brouillon",
    subtotalHT: 754237,
    taxRate: 18,
    taxAmount: 135763,
    totalTTC: 890000,
    paidAmount: 0,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Visa Entreprise",
    items: [
      { id: "it-21", description: "Installation routeur VPN inter-agences Zinder-Maradi", quantity: 1, unitPrice: 754237, totalHT: 754237 },
    ],
  },
  {
    id: "inv-0004",
    number: "FAC-2026-0004",
    clientName: "Mines du Sahara & Énergie",
    clientEmail: "direction@sahara-mines.ne",
    clientPhone: "+227 96 11 80 40",
    clientCity: "Agadez",
    issueDate: "2026-10-25",
    dueDate: "2026-11-09",
    status: "brouillon",
    subtotalHT: 1652542,
    taxRate: 18,
    taxAmount: 297458,
    totalTTC: 1950000,
    paidAmount: 0,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Mastercard Business",
    items: [
      { id: "it-4b", description: "Étude faisabilité réseau secours Agadez", quantity: 1, unitPrice: 1652542, totalHT: 1652542 },
    ],
  },
  {
    id: "inv-0003",
    number: "FAC-2026-0003",
    clientName: "Pharmacie du Grand Marché",
    clientEmail: "pharma.gm@gmail.com",
    clientPhone: "+227 92 33 60 15",
    clientCity: "Niamey (Grand Marché)",
    issueDate: "2026-10-25",
    dueDate: "2026-11-09",
    status: "brouillon",
    subtotalHT: 355932,
    taxRate: 18,
    taxAmount: 64068,
    totalTTC: 420000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Amanata / MyNita",
    items: [
      { id: "it-3b", description: "Renouvellement annuel antivirus caisses", quantity: 1, unitPrice: 355932, totalHT: 355932 },
    ],
  },
  {
    id: "inv-0002",
    number: "FAC-2026-0002",
    clientName: "Nita Tech Solutions",
    clientEmail: "facturation@nitatech.ne",
    clientPhone: "+227 91 88 43 00",
    clientCity: "Niamey (Yantala)",
    issueDate: "2026-10-26",
    dueDate: "2026-11-10",
    status: "brouillon",
    subtotalHT: 1398305,
    taxRate: 18,
    taxAmount: 251695,
    totalTTC: 1650000,
    paidAmount: 0,
    paymentMethod: "Carte Bancaire",
    paymentDetail: "Visa Corporate",
    items: [
      { id: "it-2b", description: "Prestation audit DevOps et conteneurs", quantity: 1, unitPrice: 1398305, totalHT: 1398305 },
    ],
  },
  {
    id: "inv-0001",
    number: "FAC-2026-0001",
    clientName: "Ciments du Sahel SARL",
    clientEmail: "achats@ciments-sahel.ne",
    clientPhone: "+227 98 12 34 56",
    clientCity: "Tahoua",
    issueDate: "2026-10-26",
    dueDate: "2026-11-10",
    status: "brouillon",
    subtotalHT: 2627119,
    taxRate: 18,
    taxAmount: 472881,
    totalTTC: 3100000,
    paidAmount: 0,
    paymentMethod: "Carte de Crédit",
    paymentDetail: "Carte Crédit Entreprise",
    items: [
      { id: "it-1b", description: "Fourniture armoires de distribution électrique", quantity: 1, unitPrice: 2627119, totalHT: 2627119 },
    ],
  },
  {
    id: "inv-0000",
    number: "FAC-2026-0000",
    clientName: "Société Sahélienne de BTP",
    clientEmail: "contact@sahel-btp.ne",
    clientPhone: "+227 96 41 22 10",
    clientCity: "Niamey (Plateau)",
    issueDate: "2026-10-26",
    dueDate: "2026-11-10",
    status: "brouillon",
    subtotalHT: 1016949,
    taxRate: 18,
    taxAmount: 183051,
    totalTTC: 1200000,
    paidAmount: 0,
    paymentMethod: "Mobile Money",
    paymentDetail: "Airtel Money (+227 96 41 22 10)",
    items: [
      { id: "it-0", description: "Système de pointage biométrique personnel chantier", quantity: 1, unitPrice: 1016949, totalHT: 1016949 },
    ],
  },
];

export interface TeamMember {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: "Chef d'entreprise" | "Administrateur" | "Comptable" | "Facturier / Commercial" | "Lecteur";
  status: "Actif" | "Invité" | "Suspendu";
  avatarBg: string;
  avatarText: string;
  lastActive: string;
  isOwner?: boolean;
  accessCode?: string; // Code d'accès unique pour se connecter à la plateforme
  permissions: {
    canCreateInvoice: boolean;
    canDeleteInvoice: boolean;
    canValidatePayment: boolean;
    canEditSettings: boolean;
    canManageTeam: boolean;
    canViewReports: boolean;
    canExport: boolean;
  };
}

export interface TeamActivityLog {
  id: string;
  memberId: string;
  memberName: string;
  memberRole: string;
  action: string;
  detail: string;
  time: string;
  type: "payment" | "invoice" | "security" | "settings";
}

export const DEFAULT_TEAM_MEMBERS: TeamMember[] = [
  {
    id: "mem-1",
    name: "Administrateur Principal",
    email: "contact@amomd-facture.com",
    phone: "",
    role: "Chef d'entreprise",
    status: "Actif",
    avatarBg: "bg-[#111522]",
    avatarText: "AD",
    lastActive: "En ligne maintenant",
    isOwner: true,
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

export const DEFAULT_TEAM_ACTIVITIES: TeamActivityLog[] = [
  {
    id: "act-1",
    memberId: "mem-2",
    memberName: "Fatima Moussa",
    memberRole: "Comptable",
    action: "Validation d'encaissement",
    detail: "A validé le paiement Mobile Money Airtel de 160 362 FCFA (FACTURE N°1/EMO/2026).",
    time: "Il y a 12 min",
    type: "payment",
  },
  {
    id: "act-2",
    memberId: "mem-3",
    memberName: "Ibrahim Salifou",
    memberRole: "Facturier / Commercial",
    action: "Émission de facture",
    detail: "A émis la facture FAC-2026-0048 (1 475 000 FCFA) pour Société Sahélienne de BTP.",
    time: "Il y a 45 min",
    type: "invoice",
  },
  {
    id: "act-3",
    memberId: "mem-1",
    memberName: "Amadou Diallo",
    memberRole: "Chef d'entreprise",
    action: "Modification des paramètres",
    detail: "A mis à jour le compte bancaire et l'adresse officielle de SAHÉLIENNE TECH.",
    time: "Hier à 17:30",
    type: "settings",
  },
  {
    id: "act-4",
    memberId: "mem-2",
    memberName: "Fatima Moussa",
    memberRole: "Comptable",
    action: "Export comptable",
    detail: "A téléchargé le récapitulatif fiscal mensuel (TVA 18% & encaissements).",
    time: "Hier à 14:10",
    type: "invoice",
  },
];

export interface RegionSettings {
  country: string;
  currency: string;
  language: string;
  city: string;
  region: string;
  dateFormat: string;
  timeFormat: string;
  timezone: string;
  fiscalYearStart: string;
  firstDayOfWeek: string;
  numberSeparator: string;
  vatRates: {
    standard: number;
    intermediate?: number;
    reduced?: number;
  };
  defaultVatRate: number;
}

export const DEFAULT_REGION_SETTINGS: RegionSettings = {
  country: "Niger",
  currency: "FCFA (XOF)",
  language: "Français",
  city: "Niamey",
  region: "Région de Niamey / Sahel",
  dateFormat: "DD/MM/YYYY",
  timeFormat: "24h",
  timezone: "GMT+1 (Africa/Niamey)",
  fiscalYearStart: "01-01",
  firstDayOfWeek: "Lundi",
  numberSeparator: "espace",
  vatRates: {
    standard: 19,
    intermediate: 10,
    reduced: 5,
  },
  defaultVatRate: 19,
};



