"use client";

import React, { useState, useRef, useEffect } from "react";
import { createPortal } from "react-dom";
import { Invoice, InvoiceStatus, CompanyProfile, Client } from "@/lib/mock-data";
import { formatFCFA, calculateTotals, generateSequentialInvoiceNumber } from "@/lib/money";
import { parseInvoiceWithAI, AIParsedInvoiceResult } from "@/lib/ai-invoice-parser";
import { runAmomdAgent, AgentKPI } from "@/lib/ai-agent";
import { downloadInvoicePdf } from "@/lib/invoice-pdf";
import { transcribeAudioBlobLocal } from "@/lib/local-whisper";
import {
  useTranslation,
  formatMoneyLang,
  localizeDigits,
  Language,
} from "@/lib/i18n";
import {
  IconClose,
  IconDownload,
  IconMicrophone,
  IconSearch,
  IconCheck,
  IconTrash,
} from "./Icons";

interface ChatMessage {
  id: string;
  sender: "user" | "bot";
  text: string;
  timestamp: string;
  generatedResult?: AIParsedInvoiceResult;
  createdClient?: Client;
  kpis?: AgentKPI[];
  matchedInvoices?: Invoice[];
  suggestions?: string[];
  imagePreviewUrl?: string;
  fileName?: string;
}

interface ConversationSession {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

interface AIAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeCompany: CompanyProfile;
  userDisplayName?: string;
  userKey?: string;
  clients?: Client[];
  invoices?: Invoice[];
  onSaveGeneratedInvoice: (invoice: Invoice, newClient?: Client) => void;
  onCreateClient?: (client: Client) => void;
  onUpdateInvoiceStatus?: (invoiceId: string, status: InvoiceStatus) => void;
  onOpenInEditor?: (invoice: Invoice, newClient?: Client) => void;
  onSelectInvoice?: (invoice: Invoice) => void;
  onShareWhatsApp?: (invoice: Invoice) => void;
}

const HISTORY_STORAGE_PREFIX = "izifacture_ai_conversations_";

const SPEECH_LANG_MAP: Record<Language, string> = {
  fr: "fr-FR",
  en: "en-US",
  ha: "ha-NG",
  ar: "ar-SA",
  es: "es-ES",
  pt: "pt-PT",
  de: "de-DE",
  zh: "zh-CN",
};

const SUGGESTIONS_BY_LANG: Record<Language, string[]> = {
  fr: [
    "Fais-moi une analyse de mes factures",
    "Combien de factures en retard ?",
    "Crée un client Sahel Tech à Niamey",
    "Facture 500 000 remise 5% et avance 100 000",
  ],
  en: [
    "Invoice 1 500 000 discount 5% and advance 200 000",
    "Invoice 80 units at 100 000, discount 8%, shipping 160 000",
    "Proforma 500 000 without VAT",
  ],
  ha: [
    "Rasit 1 500 000 ragi 5% da kudin gaba 200 000",
    "Rasit 80 a 100 000, ragi 8%, sufuri 160 000",
    "Proforma 500 000 ba tare da haraji ba",
  ],
  ar: [
    "فاتورة ١٥٠٠٠٠٠ خصم ٥٪ ومقدم ٢٠٠٠٠٠",
    "فاتورة ٨٠ وحدة بسعر ١٠٠٠٠٠ خصم ٨٪ نقل ١٦٠٠٠٠",
    "فاتورة أولية ٥٠٠٠٠٠ بدون ضريبة",
  ],
  es: [
    "Factura 1 500 000 descuento 5% y anticipo 200 000",
    "Factura 80 unidades a 100 000, descuento 8%, transporte 160 000",
    "Proforma 500 000 sin IVA",
  ],
  pt: [
    "Fatura 1 500 000 desconto 5% e adiantamento 200 000",
    "Fatura 80 unidades a 100 000, desconto 8%, transporte 160 000",
    "Proforma 500 000 sem IVA",
  ],
  de: [
    "Rechnung 1 500 000 Rabatt 5% und Anzahlung 200 000",
    "Rechnung 80 Einheiten zu 100 000, Rabatt 8%, Transport 160 000",
    "Proforma 500 000 ohne MwSt",
  ],
  zh: [
    "发票 1 500 000 折扣 5% 预付款 200 000",
    "发票 80 个 单价 100 000 折扣 8% 运费 160 000",
    "形式发票 500 000 无税",
  ],
};

function loadHistory(userKey: string): ConversationSession[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(`${HISTORY_STORAGE_PREFIX}${userKey}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ConversationSession[]) : [];
  } catch {
    return [];
  }
}

function saveHistory(userKey: string, sessions: ConversationSession[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${HISTORY_STORAGE_PREFIX}${userKey}`,
      JSON.stringify(sessions.slice(0, 30))
    );
  } catch {
    // Ignore storage quota errors
  }
}

function getGreetingPrefix(): string {
  const h = new Date().getHours();
  if (h >= 18 || h < 5) return "Bonsoir";
  return "Bonjour";
}

function formatHistoryDate(iso: string): string {
  try {
    const d = new Date(iso);
    const now = new Date();
    const isToday =
      d.getDate() === now.getDate() &&
      d.getMonth() === now.getMonth() &&
      d.getFullYear() === now.getFullYear();
    if (isToday) {
      return `Aujourd'hui · ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
    }
    return d.toLocaleDateString("fr-FR", { day: "2-digit", month: "short" });
  } catch {
    return "";
  }
}

export default function AIAssistantModal({
  isOpen,
  onClose,
  activeCompany,
  userDisplayName = "Utilisateur",
  userKey = "default",
  clients = [],
  invoices = [],
  onSaveGeneratedInvoice,
  onCreateClient,
  onUpdateInvoiceStatus,
  onOpenInEditor,
  onSelectInvoice,
}: AIAssistantModalProps) {
  const { t, lang, isRTL } = useTranslation();
  const [mounted, setMounted] = useState(false);
  const [sessions, setSessions] = useState<ConversationSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string>(() => `conv-${Date.now()}`);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [historySearchQuery, setHistorySearchQuery] = useState("");

  const [inputText, setInputText] = useState("");
  const [interimText, setInterimText] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [transcribeProgress, setTranscribeProgress] = useState<number | null>(null);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);

  // Menu "+" (importer un document ou dupliquer une facture existante)
  const [showAttachMenu, setShowAttachMenu] = useState(false);
  const [showSimilarPicker, setShowSimilarPicker] = useState(false);
  const [invoiceSearchQuery, setInvoiceSearchQuery] = useState("");
  const [selectedBaseInvoice, setSelectedBaseInvoice] = useState<Invoice | null>(null);
  const [targetClientName, setTargetClientName] = useState("");

  const [savedInvoiceIds, setSavedInvoiceIds] = useState<Set<string>>(new Set());
  const [copiedInvoiceId, setCopiedInvoiceId] = useState<string | null>(null);
  const [lastCreatedClient, setLastCreatedClient] = useState<Client | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Références dictée vocale hybride (Web Speech API temps réel + repli automatique Micro/Whisper universel)
  const recognitionRef = useRef<any>(null);
  const isListeningRef = useRef(false);
  const baseTextRef = useRef("");
  const finalizedVoiceRef = useRef("");
  const speechApiBlockedRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const analyserRafRef = useRef<number | null>(null);
  const analyserCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Charger l'historique persisté pour cet utilisateur
  useEffect(() => {
    if (!mounted) return;
    const stored = loadHistory(userKey);
    setSessions(stored);
  }, [mounted, userKey, isOpen]);

  // Synchroniser automatiquement la conversation courante dans l'historique dès qu'un message existe
  useEffect(() => {
    if (!mounted || messages.length === 0) return;
    const firstUserMsg = messages.find((m) => m.sender === "user");
    const rawTitle = firstUserMsg?.text || messages[0]?.text || "Nouvelle facture";
    const cleanTitle = rawTitle.replace(/\s+/g, " ").trim().slice(0, 48);

    setSessions((prev) => {
      const updatedSession: ConversationSession = {
        id: activeSessionId,
        title: cleanTitle,
        updatedAt: new Date().toISOString(),
        messages,
      };
      const others = prev.filter((s) => s.id !== activeSessionId);
      const next = [updatedSession, ...others];
      saveHistory(userKey, next);
      return next;
    });
  }, [messages, activeSessionId, mounted, userKey]);

  // Auto-ajustement hauteur du textarea
  const displayedInput = isListening
    ? [inputText, interimText].filter(Boolean).join(inputText && interimText ? " " : "")
    : inputText;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
    // Ramène automatiquement en bas du champ de saisie pour toujours voir la fin du message écrit/dicté
    el.scrollTop = el.scrollHeight;
  }, [displayedInput]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isGenerating]);

  const cleanupMediaCapture = () => {
    if (analyserRafRef.current !== null) {
      cancelAnimationFrame(analyserRafRef.current);
      analyserRafRef.current = null;
    }
    if (analyserCtxRef.current) {
      try {
        void analyserCtxRef.current.close();
      } catch {}
      analyserCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((tr) => tr.stop());
      mediaStreamRef.current = null;
    }
    setAudioLevel(0);
  };

  // Nettoyage de la reconnaissance vocale à la fermeture
  useEffect(() => {
    if (!isOpen) {
      if (isListeningRef.current) stopLiveDictation();
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        try {
          mediaRecorderRef.current.stop();
        } catch {}
      }
      cleanupMediaCapture();
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      isListeningRef.current = false;
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }
      cleanupMediaCapture();
    };
  }, []);

  if (!isOpen || !mounted) return null;

  // Dernière facture générée dans cette conversation (pour permettre les suivis : "ajoute une remise de 5%")
  const getLastGeneratedInvoice = (): Invoice | null => {
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].generatedResult?.invoice) {
        return messages[i].generatedResult!.invoice;
      }
    }
    return null;
  };

  // ── MOTEUR VOCAL UNIVERSEL (MediaRecorder + Whisper multilingue dans le navigateur) ──
  // Fonctionne sur 100 % des navigateurs (Opera, Edge, Brave, Chrome, Firefox, mobile) et dans les 8 langues (dont Haoussa & Arabe)
  const startUniversalMicRecording = async () => {
    setVoiceNotice(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setVoiceNotice(
        t.voiceUnsupportedNotice ||
          "La dictée vocale nécessite un navigateur moderne avec accès au microphone."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      // Analyse du volume en temps réel pour animer les barres vocales au rythme de la voix
      try {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        analyserCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        const tick = () => {
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / dataArray.length;
          setAudioLevel(Math.min(1, avg / 65));
          analyserRafRef.current = requestAnimationFrame(tick);
        };
        analyserRafRef.current = requestAnimationFrame(tick);
      } catch {}

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : MediaRecorder.isTypeSupported("audio/mp4")
        ? "audio/mp4"
        : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        setIsRecordingAudio(false);
        setIsListening(false);
        isListeningRef.current = false;
        cleanupMediaCapture();

        const chunks = audioChunksRef.current;
        audioChunksRef.current = [];
        if (chunks.length === 0) return;

        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        if (blob.size < 800) {
          setVoiceNotice(
            t.aiVoiceEmptyNotice || "Aucune parole détectée. Parlez plus près du micro et réessayez."
          );
          return;
        }

        setIsTranscribing(true);
        setTranscribeProgress(null);
        setVoiceNotice(null);

        try {
          const text = await transcribeAudioBlobLocal(blob, lang, (pct) => {
            setTranscribeProgress(pct);
          });
          if (text) {
            setInputText((prev) => [prev.trim(), text].filter(Boolean).join(" ").trim());
            setTimeout(() => textareaRef.current?.focus(), 60);
          } else {
            setVoiceNotice(
              t.aiVoiceEmptyNotice || "Aucune parole détectée. Parlez plus près du micro et réessayez."
            );
          }
        } catch {
          setVoiceNotice(
            t.voiceUnavailableNotice ||
              "Service vocal momentanément indisponible. Vérifiez votre connexion ou utilisez le micro du clavier."
          );
        } finally {
          setIsTranscribing(false);
          setTranscribeProgress(null);
        }
      };

      mediaRecorderRef.current = recorder;
      isListeningRef.current = true;
      setIsRecordingAudio(true);
      setIsListening(true);
      recorder.start(250);
    } catch {
      isListeningRef.current = false;
      setIsRecordingAudio(false);
      setIsListening(false);
      cleanupMediaCapture();
      setVoiceNotice(
        t.voiceMicDeniedNotice ||
          "Autorisez l'accès au microphone dans votre navigateur pour dicter."
      );
    }
  };

  // ── DICTÉE VOCALE HYBRIDE (Temps réel Web Speech API sur Chrome/Safari -> Bascule automatique sur Micro/Whisper sur Opera/Edge/Brave/Haoussa) ──
  const startLiveDictation = () => {
    setVoiceNotice(null);
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    // Si le navigateur n'a pas SpeechRecognition, ou s'il l'a bloqué (Opera/Edge/Brave),
    // ou en Haoussa (souvent non supporté par SpeechRecognition desktop), utiliser directement le micro universel Whisper !
    if (!SpeechRec || speechApiBlockedRef.current || lang === "ha") {
      void startUniversalMicRecording();
      return;
    }

    const chosenLocale = SPEECH_LANG_MAP[lang] || "fr-FR";

    try {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {}
      }

      baseTextRef.current = inputText.trim();
      finalizedVoiceRef.current = "";
      isListeningRef.current = true;

      const rec = new SpeechRec();
      rec.lang = chosenLocale;
      rec.continuous = true;
      rec.interimResults = true;
      rec.maxAlternatives = 1;

      rec.onstart = () => {
        setIsListening(true);
        setInterimText("");
      };

      rec.onresult = (event: any) => {
        let finalChunk = "";
        let interimChunk = "";

        for (let i = 0; i < event.results.length; i++) {
          const transcript = event.results[i][0]?.transcript || "";
          if (event.results[i].isFinal) {
            finalChunk += transcript + " ";
          } else {
            interimChunk += transcript;
          }
        }

        const mergedFinal = [baseTextRef.current, finalizedVoiceRef.current, finalChunk.trim()]
          .filter(Boolean)
          .join(" ")
          .replace(/\s+/g, " ")
          .trim();

        setInputText(mergedFinal);
        setInterimText(interimChunk.trim());
      };

      rec.onerror = (event: any) => {
        if (event.error === "no-speech" || event.error === "aborted") {
          return;
        }
        if (event.error === "not-allowed") {
          isListeningRef.current = false;
          setIsListening(false);
          setInterimText("");
          setVoiceNotice(
            t.voiceMicDeniedNotice ||
              "Autorisez l'accès au microphone dans votre navigateur pour dicter."
          );
          return;
        }
        // Si le navigateur (Opera / Edge / Brave / Firefox) bloque Google Speech API ("network" / "service-not-allowed" / "language-not-supported"),
        // basculer SILENCIEUSEMENT et IMMÉDIATEMENT sur notre vrai enregistrement Micro + Whisper !
        speechApiBlockedRef.current = true;
        isListeningRef.current = false;
        setInterimText("");
        try {
          rec.abort();
        } catch {}
        void startUniversalMicRecording();
      };

      rec.onend = () => {
        if (isListeningRef.current && !isRecordingAudio) {
          baseTextRef.current = [inputText, interimText].filter(Boolean).join(" ").trim();
          finalizedVoiceRef.current = "";
          setInterimText("");
          try {
            rec.start();
          } catch {
            isListeningRef.current = false;
            setIsListening(false);
          }
        } else if (!isRecordingAudio) {
          setIsListening(false);
          setInterimText("");
        }
      };

      recognitionRef.current = rec;
      rec.start();
    } catch {
      speechApiBlockedRef.current = true;
      void startUniversalMicRecording();
    }
  };

  const stopLiveDictation = () => {
    isListeningRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      try {
        mediaRecorderRef.current.stop();
      } catch {}
      return;
    }
    const combined = [inputText, interimText].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
    if (combined) {
      setInputText(combined);
    }
    setInterimText("");
    setIsListening(false);
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
    }
    setTimeout(() => textareaRef.current?.focus(), 60);
  };

  const toggleLiveDictation = () => {
    if (isListening) {
      stopLiveDictation();
    } else {
      startLiveDictation();
    }
  };

  // ── GESTION DES CONVERSATIONS & HISTORIQUE ──
  const handleNewChat = () => {
    if (isListening) stopLiveDictation();
    setActiveSessionId(`conv-${Date.now()}`);
    setMessages([]);
    setInputText("");
    setInterimText("");
    setVoiceNotice(null);
    setShowHistoryDrawer(false);
    setShowAttachMenu(false);
    setShowSimilarPicker(false);
    setSelectedBaseInvoice(null);
    setTargetClientName("");
  };

  const handleOpenSession = (session: ConversationSession) => {
    if (isListening) stopLiveDictation();
    setActiveSessionId(session.id);
    setMessages(session.messages);
    setShowHistoryDrawer(false);
    setVoiceNotice(null);
  };

  const handleDeleteSession = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    setSessions((prev) => {
      const next = prev.filter((s) => s.id !== sessionId);
      saveHistory(userKey, next);
      return next;
    });
    if (activeSessionId === sessionId) {
      setActiveSessionId(`conv-${Date.now()}`);
      setMessages([]);
    }
  };

  // ── ENVOI D'UNE DEMANDE (CRÉATION OU MISE À JOUR EN CONTINUITÉ) ──
  const handleSendPrompt = (explicitPrompt?: string) => {
    const liveCombined = [inputText, interimText].filter(Boolean).join(" ").trim();
    if (isListening) {
      isListeningRef.current = false;
      setIsListening(false);
      setInterimText("");
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
    }

    const textToSend = (explicitPrompt ?? liveCombined).trim();
    if (!textToSend || isGenerating) return;

    const previousInv = getLastGeneratedInvoice();

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      sender: "user",
      text: textToSend,
      timestamp: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText("");
    setInterimText("");
    setVoiceNotice(null);
    setShowAttachMenu(false);
    setIsGenerating(true);

    setTimeout(() => {
      const agentRes = runAmomdAgent({
        prompt: textToSend,
        company: activeCompany,
        clients,
        invoices,
        previousInvoice: previousInv,
        lastCreatedClient,
        userDisplayName,
      });

      if (agentRes.action === "client_created" && agentRes.createdClient) {
        setLastCreatedClient(agentRes.createdClient);
        onCreateClient?.(agentRes.createdClient);
      }

      if (agentRes.action === "status_updated" && agentRes.updatedInvoice) {
        onUpdateInvoiceStatus?.(agentRes.updatedInvoice.id, agentRes.updatedInvoice.status);
      }

      // Si une facture déjà enregistrée vient d'être modifiée par l'agent, on la resynchronise
      if (
        agentRes.action === "invoice_modified" &&
        agentRes.generatedResult?.invoice &&
        savedInvoiceIds.has(agentRes.generatedResult.invoice.id)
      ) {
        onSaveGeneratedInvoice(
          agentRes.generatedResult.invoice,
          agentRes.generatedResult.newClientRecord
        );
      }

      const botMsg: ChatMessage = {
        id: `bot-${Date.now()}`,
        sender: "bot",
        text: agentRes.text,
        timestamp: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
        generatedResult: agentRes.generatedResult,
        createdClient: agentRes.createdClient,
        kpis: agentRes.kpis,
        matchedInvoices: agentRes.matchedInvoices,
        suggestions: agentRes.suggestions,
      };
      setMessages((prev) => [...prev, botMsg]);
      setIsGenerating(false);
    }, 280);
  };

  // ── IMPORTATION DOCUMENT / PHOTO ──
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isImage = file.type.startsWith("image/");
    const reader = new FileReader();

    reader.onload = (event) => {
      const dataUrl = event.target?.result as string;
      const cleanFileName = file.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
      const userMsg: ChatMessage = {
        id: `usr-file-${Date.now()}`,
        sender: "user",
        text: `Document importé : ${file.name}`,
        timestamp: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
        imagePreviewUrl: isImage ? dataUrl : undefined,
        fileName: file.name,
      };
      setMessages((prev) => [...prev, userMsg]);
      setShowAttachMenu(false);
      setIsGenerating(true);

      setTimeout(() => {
        const parsed = parseInvoiceWithAI(cleanFileName, activeCompany, clients, null, invoices);
        const botMsg: ChatMessage = {
          id: `bot-${Date.now()}`,
          sender: "bot",
          text: parsed.summaryText,
          timestamp: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
          generatedResult: parsed,
        };
        setMessages((prev) => [...prev, botMsg]);
        setIsGenerating(false);
      }, 360);
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  // ── DUPLIQUER UNE FACTURE SIMILAIRE ──
  const handleCreateSimilarInvoice = (baseInv: Invoice, clientName: string) => {
    const cleanClient = clientName.trim() || baseInv.clientName;
    const isNew = !clients.some(
      (c) => c.name.trim().toLowerCase() === cleanClient.toLowerCase()
    );
    const rand = Math.floor(1000 + Math.random() * 9000);
    const newNumber = generateSequentialInvoiceNumber(
      invoices,
      baseInv.invoiceType || "doit"
    );

    const clonedItems = (baseInv.items || []).map((it, idx) => ({
      ...it,
      id: `item-clone-${Date.now()}-${idx}`,
    }));
    const existingCascade =
      baseInv.cascadeDiscounts && baseInv.cascadeDiscounts.length > 0
        ? baseInv.cascadeDiscounts.map((s) => s.rate)
        : [
            ...(baseInv.discountPercent ? [baseInv.discountPercent] : []),
            ...(baseInv.secondDiscountPercent ? [baseInv.secondDiscountPercent] : []),
          ];

    const totals = calculateTotals(
      clonedItems,
      existingCascade[0] || 0,
      baseInv.taxRate ?? 19,
      baseInv.escomptePercent || 0,
      baseInv.advanceAmount || 0,
      baseInv.precompteRate || 0,
      baseInv.consignationAmount || 0,
      existingCascade[1] || 0,
      existingCascade.slice(2),
      baseInv.transportAmount || 0
    );

    const similarInvoice: Invoice = {
      ...baseInv,
      id: `inv-sim-${Date.now()}-${rand}`,
      number: newNumber,
      clientName: cleanClient,
      issueDate: new Date().toISOString().split("T")[0],
      dueDate: new Date(Date.now() + 15 * 86400000).toISOString().split("T")[0],
      status: "envoyee",
      subtotalHT: totals.rawSubtotalHT,
      discountPercent: totals.discountPercent || undefined,
      discountAmount: totals.discountAmount,
      secondDiscountPercent: totals.secondDiscountPercent,
      secondDiscountAmount: totals.secondDiscountAmount,
      netCommercial1: totals.netCommercial1,
      cascadeDiscounts: totals.cascadeDiscounts.length > 0 ? totals.cascadeDiscounts : undefined,
      netCommercial: totals.netCommercial,
      transportAmount: totals.transportAmount > 0 ? totals.transportAmount : undefined,
      escomptePercent: totals.escomptePercent || undefined,
      escompteAmount: totals.escompteAmount,
      netFinancier: totals.netFinancier,
      advanceAmount: totals.advanceAmount,
      taxableHT: totals.subtotalHT,
      taxRate: totals.taxRate,
      taxAmount: totals.taxAmount,
      totalTTC: totals.totalTTC,
      precompteRate: totals.precompteRate || undefined,
      precompteAmount: totals.precompteAmount,
      consignationAmount: totals.consignationAmount,
      netToPay: totals.netToPay,
      paidAmount: 0,
      items: clonedItems,
    };

    const parsedResult: AIParsedInvoiceResult = {
      invoice: similarInvoice,
      confidence: 1,
      extractedClient: cleanClient,
      isNewClient: isNew,
      extractedAmount: totals.netToPay,
      extractedObject: similarInvoice.object || "",
      extractedType: similarInvoice.invoiceType || "doit",
      discountPercent: totals.discountPercent,
      secondDiscountPercent: totals.secondDiscountPercent,
      cascadeDiscounts: totals.cascadeDiscounts,
      transportAmount: totals.transportAmount,
      escomptePercent: totals.escomptePercent,
      advanceAmount: totals.advanceAmount,
      taxRate: totals.taxRate,
      precompteRate: totals.precompteRate,
      consignationAmount: totals.consignationAmount,
      summaryText: `Facture similaire ${newNumber} préparée pour ${cleanClient} à partir de ${baseInv.number}.`,
    };

    setMessages((prev) => [
      ...prev,
      {
        id: `usr-sim-${Date.now()}`,
        sender: "user",
        text: `Dupliquer ${baseInv.number} pour ${cleanClient}`,
        timestamp: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
      },
      {
        id: `bot-sim-${Date.now()}`,
        sender: "bot",
        text: parsedResult.summaryText,
        timestamp: new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" }),
        generatedResult: parsedResult,
      },
    ]);

    setShowSimilarPicker(false);
    setSelectedBaseInvoice(null);
    setTargetClientName("");
  };

  const handleCopyInvoice = (inv: Invoice) => {
    const lines = [
      `FACTURE ${inv.number} — ${inv.clientName}`,
      `Brut HT : ${formatFCFA(inv.subtotalHT)}`,
      ...(inv.cascadeDiscounts || []).map(
        (s, i) => `Remise ${i + 1} (${s.rate}%) : -${formatFCFA(s.amount)} -> Net commercial : ${formatFCFA(s.netAfter)}`
      ),
      inv.transportAmount ? `Transport : +${formatFCFA(inv.transportAmount)}` : "",
      inv.escompteAmount ? `Escompte (${inv.escomptePercent}%) : -${formatFCFA(inv.escompteAmount)}` : "",
      inv.advanceAmount ? `Avance : -${formatFCFA(inv.advanceAmount)}` : "",
      `Montant HT : ${formatFCFA(inv.taxableHT ?? inv.subtotalHT)}`,
      `TVA (${inv.taxRate}%) : +${formatFCFA(inv.taxAmount)}`,
      `Montant TTC : ${formatFCFA(inv.totalTTC)}`,
      inv.precompteAmount ? `Précompte (${inv.precompteRate}%) : -${formatFCFA(inv.precompteAmount)}` : "",
      inv.consignationAmount ? `Consignation : +${formatFCFA(inv.consignationAmount)}` : "",
      `NET À PAYER : ${formatFCFA(inv.netToPay ?? inv.totalTTC)}`,
    ].filter(Boolean);
    navigator.clipboard.writeText(lines.join("\n"));
    setCopiedInvoiceId(inv.id);
    setTimeout(() => setCopiedInvoiceId(null), 2000);
  };

  const handleManualSave = (invoice: Invoice, newClient?: Client) => {
    onSaveGeneratedInvoice(invoice, newClient);
    setSavedInvoiceIds((prev) => new Set(prev).add(invoice.id));
  };

  const filteredInvoices = invoices.filter((inv) => {
    if (!invoiceSearchQuery.trim()) return true;
    const q = invoiceSearchQuery.toLowerCase();
    return (
      inv.number.toLowerCase().includes(q) ||
      inv.clientName.toLowerCase().includes(q) ||
      (inv.object && inv.object.toLowerCase().includes(q))
    );
  });

  const filteredSessions = sessions.filter((sess) => {
    const q = historySearchQuery.trim().toLowerCase();
    if (!q) return true;
    if (sess.title.toLowerCase().includes(q)) return true;
    return sess.messages.some(
      (m) =>
        m.text.toLowerCase().includes(q) ||
        (m.generatedResult?.invoice?.number || "").toLowerCase().includes(q) ||
        (m.generatedResult?.invoice?.clientName || "").toLowerCase().includes(q)
    );
  });

  const isWelcomeState = messages.length === 0;
  const canSend = Boolean(displayedInput.trim()) && !isGenerating && !isTranscribing;
  const currentSuggestions = SUGGESTIONS_BY_LANG[lang] || SUGGESTIONS_BY_LANG.fr;
  const greetingText = (() => {
    const h = new Date().getHours();
    return h >= 18 || h < 5 ? (t.greetingEvening || "Bonsoir") : (t.greetingHello || "Bonjour");
  })();

  return createPortal(
    <div dir={isRTL ? "rtl" : "ltr"} className="fixed inset-0 z-[99999] flex items-center justify-center p-0 sm:p-4 no-print">
      {/* Voile d'arrière-plan */}
      <div
        className="fixed inset-0 bg-black/75 backdrop-blur-sm animate-dialog-backdrop"
        onClick={() => {
          if (isListening) stopLiveDictation();
          onClose();
        }}
      />

      {/* Conteneur principal style Claude mobile (sombre, sobre, haute précision) */}
      <div className="relative z-10 w-full h-[100dvh] sm:h-[88vh] sm:max-w-[780px] bg-[#171717] text-[#F4F3EF] sm:rounded-3xl sm:border sm:border-white/10 shadow-[0_30px_90px_rgba(0,0,0,0.65)] overflow-hidden flex flex-col animate-dialog-card">
        {/* Input file caché */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*,.pdf"
          onChange={handleFileUpload}
          className="hidden"
        />

        {/* Barre supérieure minimaliste (exactement comme Claude : bouton Historique à gauche, actions à droite) */}
        <header className="px-4 py-3.5 flex items-center justify-between shrink-0 z-20">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setShowHistoryDrawer((v) => !v)}
              aria-label="Historique des conversations"
              title="Historique des conversations"
              className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[#E6E5E0] flex items-center justify-center transition active:scale-95 cursor-pointer"
            >
              <svg
                className="w-4 h-4"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
              >
                <line x1="4" y1="8" x2="20" y2="8" />
                <line x1="4" y1="15" x2="14" y2="15" />
              </svg>
            </button>

            {!isWelcomeState && (
              <span className="text-xs font-medium text-[#A3A29E] truncate max-w-[170px] sm:max-w-xs">
                AMOMD IA
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Bouton "+" toujours accessible pour démarrer immédiatement une nouvelle session */}
            <button
              type="button"
              onClick={handleNewChat}
              aria-label={t.aiNewChat || "Nouvelle session"}
              title={t.aiNewChat || "Nouvelle session"}
              className="h-10 px-3.5 rounded-full bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-xs font-extrabold flex items-center gap-1.5 shadow-[0_6px_18px_rgba(255,220,69,0.25)] transition active:scale-95 cursor-pointer"
            >
              <span className="text-base leading-none font-bold">+</span>
              <span className="hidden sm:inline">{t.aiNewChat || "Nouvelle session"}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (isListening) stopLiveDictation();
                onClose();
              }}
              aria-label={t.closeBtn || "Fermer"}
              title={t.closeBtn || "Fermer"}
              className="w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[#E6E5E0] flex items-center justify-center transition active:scale-95 cursor-pointer"
            >
              <IconClose className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Tiroir latéral d'Historique des conversations */}
        {showHistoryDrawer && (
          <div className="absolute inset-0 z-30 flex">
            <div
              className="fixed inset-0 bg-black/55 backdrop-blur-[1px]"
              onClick={() => setShowHistoryDrawer(false)}
            />
            <aside className="relative z-10 w-[82%] max-w-[300px] h-full bg-[#1E1E1E] border-r border-white/10 flex flex-col animate-drawer-in">
              <div className="p-4 border-b border-white/10 flex items-center justify-between">
                <span className="text-sm font-semibold text-white">{t.aiHistoryTitle || "Historique"}</span>
                <button
                  type="button"
                  onClick={() => setShowHistoryDrawer(false)}
                  className="w-8 h-8 rounded-full hover:bg-white/10 text-[#A3A29E] hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <IconClose className="w-4 h-4" />
                </button>
              </div>

              <div className="p-3 space-y-2.5 border-b border-white/10">
                <button
                  type="button"
                  onClick={handleNewChat}
                  className="w-full py-2.5 px-3.5 rounded-xl bg-[#ffdc45] text-[#111522] hover:bg-[#ffe879] text-xs font-bold flex items-center justify-center gap-1.5 transition active:scale-[0.98] cursor-pointer"
                >
                  <span className="text-sm leading-none">+</span>
                  <span>{t.aiNewChat || "Nouvelle conversation"}</span>
                </button>

                {/* Champ de recherche instantanée dans les sessions */}
                <div className="relative">
                  <IconSearch className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#85847F]" />
                  <input
                    type="text"
                    value={historySearchQuery}
                    onChange={(e) => setHistorySearchQuery(e.target.value)}
                    placeholder={t.aiSearchHistoryPlaceholder || "Rechercher une session..."}
                    className="w-full pl-8 pr-7 py-2 rounded-xl bg-[#141414] border border-white/10 text-xs text-white placeholder-[#787772] focus:outline-none focus:border-[#ffdc45]/50 transition"
                  />
                  {historySearchQuery && (
                    <button
                      type="button"
                      onClick={() => setHistorySearchQuery("")}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#85847F] hover:text-white text-xs cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
              </div>

              <div className="flex-1 overflow-y-auto px-2 py-2 pb-4 space-y-1">
                {filteredSessions.length === 0 ? (
                  <p className="text-xs text-[#85847F] text-center py-8 px-4">
                    {historySearchQuery.trim()
                      ? (t.noResultsFound || "Aucun résultat.")
                      : (t.aiNoHistory || "Aucune conversation enregistrée pour le moment.")}
                  </p>
                ) : (
                  filteredSessions.map((sess) => {
                    const isActive = sess.id === activeSessionId;
                    return (
                      <div
                        key={sess.id}
                        onClick={() => handleOpenSession(sess)}
                        className={`group px-3 py-2.5 rounded-xl flex items-center justify-between gap-2 cursor-pointer transition ${
                          isActive
                            ? "bg-white/12 text-white"
                            : "text-[#C8C7C2] hover:bg-white/[0.06] hover:text-white"
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium truncate">{sess.title}</p>
                          <p className="text-[10px] text-[#85847F] mt-0.5">
                            {formatHistoryDate(sess.updatedAt)} · {sess.messages.length} msg
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => handleDeleteSession(e, sess.id)}
                          aria-label="Supprimer la conversation"
                          className="p-1.5 rounded-lg text-[#85847F] hover:text-rose-400 hover:bg-rose-500/10 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer shrink-0"
                        >
                          <IconTrash className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </aside>
          </div>
        )}

        {/* Panneau mobile-first : Dupliquer une facture existante */}
        {showSimilarPicker && (
          <div className="fixed inset-0 z-40 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-[1px]"
              onClick={() => {
                setShowSimilarPicker(false);
                setSelectedBaseInvoice(null);
              }}
            />
            <div className="relative z-10 w-full sm:max-w-md max-h-[82dvh] rounded-t-3xl sm:rounded-3xl bg-[#222327] border-t sm:border border-white/10 p-4 sm:p-5 space-y-3.5 overflow-y-auto shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-white">
                  {t.aiDuplicateInvoice || "Dupliquer une facture existante"}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setShowSimilarPicker(false);
                    setSelectedBaseInvoice(null);
                  }}
                  aria-label="Fermer"
                  className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-[#D4D3CE] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
                >
                  <IconClose className="w-4 h-4" />
                </button>
              </div>

              {!selectedBaseInvoice ? (
                <div className="space-y-3">
                  <div className="relative">
                    <IconSearch className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#85847F]" />
                    <input
                      type="text"
                      value={invoiceSearchQuery}
                      onChange={(e) => setInvoiceSearchQuery(e.target.value)}
                      placeholder="Rechercher par numéro ou client..."
                      className="w-full pl-9 pr-3 py-2.5 min-h-[44px] bg-[#171717] border border-white/10 rounded-xl text-base sm:text-xs text-white placeholder-[#787772] focus:outline-none focus:border-[#ffdc45]/50"
                    />
                  </div>
                  <div className="max-h-[48dvh] overflow-y-auto space-y-2 pr-0.5">
                    {filteredInvoices.length === 0 ? (
                      <p className="text-xs text-[#85847F] text-center py-6">
                        Aucune facture disponible.
                      </p>
                    ) : (
                      filteredInvoices.map((inv) => (
                        <button
                          key={inv.id}
                          type="button"
                          onClick={() => {
                            setSelectedBaseInvoice(inv);
                            setTargetClientName(inv.clientName);
                          }}
                          className="w-full p-3 rounded-xl bg-[#171717] hover:bg-white/[0.08] border border-white/10 flex items-center justify-between gap-2 text-left text-xs transition active:scale-[0.99] cursor-pointer"
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-mono font-semibold text-[#ffdc45] truncate">{inv.number}</p>
                            <p className="text-[11.5px] text-[#D4D3CE] truncate">{inv.clientName}</p>
                          </div>
                          <span className="font-mono font-semibold text-white shrink-0 whitespace-nowrap">
                            {formatFCFA(inv.netToPay ?? inv.totalTTC)}
                          </span>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-[#A3A29E]">
                    Modèle : <strong className="text-[#ffdc45] font-mono">{selectedBaseInvoice.number}</strong>
                  </p>
                  <input
                    type="text"
                    value={targetClientName}
                    onChange={(e) => setTargetClientName(e.target.value)}
                    placeholder="Nom du client destinataire"
                    className="w-full px-3.5 py-2.5 min-h-[44px] bg-[#171717] border border-white/15 rounded-xl text-base sm:text-xs text-white focus:outline-none focus:border-[#ffdc45]/60"
                  />
                  <div className="flex flex-col-reverse sm:flex-row justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedBaseInvoice(null)}
                      className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-[#D4D3CE] cursor-pointer"
                    >
                      Retour
                    </button>
                    <button
                      type="button"
                      disabled={!targetClientName.trim()}
                      onClick={() =>
                        handleCreateSimilarInvoice(selectedBaseInvoice, targetClientName)
                      }
                      className="w-full sm:w-auto min-h-[42px] px-4 py-2 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] disabled:opacity-40 text-xs font-bold cursor-pointer"
                    >
                      Générer la facture
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Zone centrale : Écran d'accueil AMOMD IA OU fil de conversation */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4">
          {isWelcomeState ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-2 space-y-6">
              {/* Logo officiel AMOMD Facture avec animation flottante & halo doré subtil */}
              <div className="relative flex items-center justify-center">
                <div className="absolute -inset-2 rounded-3xl bg-[#ffdc45]/15 blur-xl animate-pulse pointer-events-none" />
                <div className="relative px-4 py-2.5 rounded-2xl bg-white border border-white/25 flex items-center justify-center animate-amomd-logo">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src="/logo-amomd.png"
                    alt="AMOMD Facture"
                    className="h-9 sm:h-11 w-auto object-contain"
                  />
                </div>
              </div>

              <div className="space-y-2 max-w-sm">
                <h2 className="font-serif text-[26px] sm:text-[32px] font-normal text-[#F4F3EF] leading-[1.2] tracking-tight">
                  {greetingText}, {userDisplayName}
                </h2>
                <p className="text-xs sm:text-sm text-[#8F8E89]">
                  {t.aiSubtitle || "Dictez ou écrivez votre facture avec remises, escompte, transport et avances."}
                </p>
              </div>

              {/* Suggestions multilingues */}
              <div className="w-full max-w-md flex flex-wrap items-center justify-center gap-2 pt-2">
                {currentSuggestions.map((suggestion) => (
                  <button
                    key={suggestion}
                    type="button"
                    onClick={() => handleSendPrompt(suggestion)}
                    className="px-3.5 py-2 rounded-2xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[11.5px] text-[#CFCFC9] hover:text-white transition active:scale-[0.98] text-left cursor-pointer"
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="max-w-2xl mx-auto space-y-5 pb-4">
              {messages.map((m) => {
                const inv = m.generatedResult?.invoice;
                const isSaved = inv ? savedInvoiceIds.has(inv.id) : false;

                return (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      m.sender === "user" ? "items-end" : "items-start"
                    } animate-fade-in`}
                  >
                    {m.sender === "user" ? (
                      <div className="max-w-[88%] sm:max-w-[78%] px-4 py-2.5 rounded-3xl rounded-br-md bg-[#2A2B2F] text-[#F4F3EF] text-sm leading-relaxed border border-white/[0.06]">
                        {m.imagePreviewUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={m.imagePreviewUrl}
                            alt={m.fileName || "Document"}
                            className="max-h-40 rounded-xl mb-2 object-contain"
                          />
                        )}
                        <p className="whitespace-pre-wrap break-words">{m.text}</p>
                      </div>
                    ) : (
                      <div className="w-full space-y-3">
                        <div className="flex items-start gap-3">
                          <div className="w-7 h-7 mt-0.5 rounded-full bg-white p-0.5 flex items-center justify-center shrink-0 overflow-hidden shadow-sm">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src="/logo-amomd-icon.png"
                              alt="AMOMD Facture"
                              className="w-full h-full object-contain"
                            />
                          </div>

                          <div className="flex-1 min-w-0 space-y-3">
                            {/* Carte structurée de la facture OHADA complète (zéro élément omis) */}
                            {inv ? (
                              <div className="rounded-2xl bg-[#202124] border border-white/10 overflow-hidden">
                                <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
                                  <div className="min-w-0">
                                    <p className="text-xs font-mono font-bold text-[#ffdc45]">
                                      {localizeDigits(inv.number, lang)}
                                    </p>
                                    <p className="text-sm font-semibold text-white truncate">
                                      {inv.clientName}
                                    </p>
                                  </div>
                                  <span className="px-2.5 py-0.5 rounded-full bg-white/[0.08] text-[10.5px] font-medium text-[#D4D3CE] shrink-0">
                                    {inv.invoiceType === "avoir"
                                      ? (t.creditNoteBadge || "Avoir")
                                      : inv.invoiceType === "proforma"
                                      ? (t.proformaBadge || "Proforma")
                                      : (t.invoices || "Facture")}
                                  </span>
                                </div>

                                <div className="px-4 py-3 space-y-1.5 text-xs">
                                  <div className="flex justify-between text-[#B5B4AF]">
                                    <span>{t.subtotalHT || "Brut HT"}</span>
                                    <span className="font-mono font-semibold text-white">
                                      {formatMoneyLang(inv.subtotalHT, lang)}
                                    </span>
                                  </div>

                                  {(inv.cascadeDiscounts || []).map((step, idx) => (
                                    <React.Fragment key={idx}>
                                      <div className="flex justify-between text-rose-300">
                                        <span>
                                          {(inv.cascadeDiscounts?.length || 0) === 1
                                            ? `${t.commercialDiscount || "Remise"} (${localizeDigits(step.rate, lang)}%)`
                                            : `${localizeDigits(idx + 1, lang)} · ${t.commercialDiscount || "Remise"} (${localizeDigits(step.rate, lang)}%)`}
                                        </span>
                                        <span className="font-mono">- {formatMoneyLang(step.amount, lang)}</span>
                                      </div>
                                      <div className="flex justify-between text-[#E6E5E0] font-semibold">
                                        <span>{t.netCommercial || "Net commercial"}</span>
                                        <span className="font-mono">{formatMoneyLang(step.netAfter, lang)}</span>
                                      </div>
                                    </React.Fragment>
                                  ))}

                                  {inv.transportAmount && inv.transportAmount > 0 ? (
                                    <div className="flex justify-between text-emerald-300">
                                      <span>{t.transportLabel || "Transport"}</span>
                                      <span className="font-mono">+ {formatMoneyLang(inv.transportAmount, lang)}</span>
                                    </div>
                                  ) : null}

                                  {inv.escompteAmount && inv.escompteAmount > 0 ? (
                                    <>
                                      <div className="flex justify-between text-rose-300">
                                        <span>{t.financialDiscount || "Escompte"} ({localizeDigits(inv.escomptePercent || 0, lang)}%)</span>
                                        <span className="font-mono">- {formatMoneyLang(inv.escompteAmount, lang)}</span>
                                      </div>
                                      <div className="flex justify-between text-[#E6E5E0] font-semibold">
                                        <span>{t.netFinancier || "Net financier"}</span>
                                        <span className="font-mono">{formatMoneyLang(inv.netFinancier || 0, lang)}</span>
                                      </div>
                                    </>
                                  ) : null}

                                  {inv.advanceAmount && inv.advanceAmount > 0 ? (
                                    <div className="flex justify-between text-amber-300">
                                      <span>{t.advanceDeducted || "Avance"}</span>
                                      <span className="font-mono">- {formatMoneyLang(inv.advanceAmount, lang)}</span>
                                    </div>
                                  ) : null}

                                  <div className="flex justify-between text-[#E6E5E0] font-semibold pt-1 border-t border-white/10">
                                    <span>{t.taxableHT || "Montant HT"}</span>
                                    <span className="font-mono">
                                      {formatMoneyLang(inv.taxableHT ?? inv.subtotalHT, lang)}
                                    </span>
                                  </div>

                                  <div className="flex justify-between text-[#B5B4AF]">
                                    <span>{t.vatRate || "TVA"} ({localizeDigits(inv.taxRate, lang)}%)</span>
                                    <span className="font-mono">+ {formatMoneyLang(inv.taxAmount, lang)}</span>
                                  </div>

                                  <div className="flex justify-between text-white font-semibold pt-1 border-t border-white/10">
                                    <span>{t.totalTTC || "Montant TTC"}</span>
                                    <span className="font-mono">{formatMoneyLang(inv.totalTTC, lang)}</span>
                                  </div>

                                  {inv.precompteAmount && inv.precompteAmount > 0 ? (
                                    <div className="flex justify-between text-rose-300">
                                      <span>{t.precompteISB || "Précompte"} ({localizeDigits(inv.precompteRate || 0, lang)}%)</span>
                                      <span className="font-mono">- {formatMoneyLang(inv.precompteAmount, lang)}</span>
                                    </div>
                                  ) : null}

                                  {inv.consignationAmount && inv.consignationAmount > 0 ? (
                                    <div className="flex justify-between text-emerald-300">
                                      <span>{t.consignationLabel || "Consignation"}</span>
                                      <span className="font-mono">+ {formatMoneyLang(inv.consignationAmount, lang)}</span>
                                    </div>
                                  ) : null}

                                  <div className="flex justify-between items-center pt-2 mt-1 border-t border-white/15 text-sm font-bold text-white">
                                    <span>{t.netToPay || "Net à payer"}</span>
                                    <span className="font-mono text-[#ffdc45]">
                                      {formatMoneyLang(inv.netToPay ?? inv.totalTTC, lang)}
                                    </span>
                                  </div>
                                </div>

                                {/* Actions de la facture générée */}
                                <div className="px-3 py-2.5 bg-white/[0.03] border-t border-white/10 flex flex-wrap items-center gap-2">
                                  <button
                                    type="button"
                                    disabled={isSaved}
                                    onClick={() =>
                                      handleManualSave(inv, m.generatedResult?.newClientRecord)
                                    }
                                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition active:scale-95 cursor-pointer ${
                                      isSaved
                                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                        : "bg-white text-[#171717] hover:bg-[#E6E5E0]"
                                    }`}
                                  >
                                    <IconCheck className="w-3.5 h-3.5" />
                                    <span>{isSaved ? (t.aiSavedBtn || "Enregistrée") : (t.aiSaveBtn || "Enregistrer")}</span>
                                  </button>

                                  {onOpenInEditor && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        onClose();
                                        onOpenInEditor(inv, m.generatedResult?.newClientRecord);
                                      }}
                                      className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-[#E6E5E0] transition active:scale-95 cursor-pointer"
                                    >
                                      {t.modify || "Modifier"}
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() =>
                                      void downloadInvoicePdf(inv, {
                                        ...activeCompany,
                                        invoiceTemplateId:
                                          inv.templateId || activeCompany.invoiceTemplateId || "tpl-1",
                                      })
                                    }
                                    className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-[#E6E5E0] flex items-center gap-1 transition active:scale-95 cursor-pointer"
                                  >
                                    <IconDownload className="w-3.5 h-3.5" />
                                    <span>PDF</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleCopyInvoice(inv)}
                                    className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] text-xs font-medium text-[#E6E5E0] transition active:scale-95 cursor-pointer"
                                  >
                                    {copiedInvoiceId === inv.id ? `${t.aiCopiedBtn || "Copié"} ✓` : (t.aiCopyBtn || "Copier")}
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-3">
                                <p className="text-sm text-[#E6E5E0] whitespace-pre-wrap leading-relaxed break-words">
                                  {m.text}
                                </p>

                                {m.createdClient && (
                                  <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="text-xs font-bold text-emerald-300 truncate">
                                        {m.createdClient.name}
                                      </p>
                                      <p className="text-[11px] text-emerald-200/80 truncate">
                                        {[m.createdClient.city, m.createdClient.phone].filter(Boolean).join(" · ") || "Ajouté à l'annuaire"}
                                      </p>
                                    </div>
                                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-bold shrink-0">
                                      Créé ✓
                                    </span>
                                  </div>
                                )}

                                {m.kpis && m.kpis.length > 0 && (
                                  <div className="grid grid-cols-2 gap-2">
                                    {m.kpis.map((kpi, idx) => (
                                      <div
                                        key={idx}
                                        className={`p-3 rounded-2xl border ${
                                          kpi.tone === "success"
                                            ? "bg-emerald-500/10 border-emerald-500/25"
                                            : kpi.tone === "danger"
                                            ? "bg-rose-500/10 border-rose-500/25"
                                            : kpi.tone === "warning"
                                            ? "bg-amber-500/10 border-amber-500/25"
                                            : "bg-[#202124] border-white/10"
                                        }`}
                                      >
                                        <p className="text-[10.5px] font-medium text-[#B5B4AF] truncate">
                                          {kpi.label}
                                        </p>
                                        <p
                                          className={`text-sm font-mono font-bold mt-0.5 break-words ${
                                            kpi.tone === "success"
                                              ? "text-emerald-300"
                                              : kpi.tone === "danger"
                                              ? "text-rose-300"
                                              : kpi.tone === "warning"
                                              ? "text-amber-300"
                                              : "text-white"
                                          }`}
                                        >
                                          {kpi.value}
                                        </p>
                                        {kpi.sub && (
                                          <p className="text-[10px] text-[#9C9B96] mt-0.5 truncate">
                                            {kpi.sub}
                                          </p>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {m.matchedInvoices && m.matchedInvoices.length > 0 && (
                                  <div className="space-y-1.5">
                                    {m.matchedInvoices.map((mi) => (
                                      <div
                                        key={mi.id}
                                        className="p-2.5 rounded-xl bg-[#202124] border border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs"
                                      >
                                        <div className="min-w-0 flex-1">
                                          <p className="font-mono font-bold text-[#ffdc45] truncate">
                                            {mi.number}
                                          </p>
                                          <p className="text-[11px] text-[#D4D3CE] truncate">
                                            {mi.clientName}
                                          </p>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                          <span className="font-mono font-semibold text-white whitespace-nowrap">
                                            {formatFCFA(mi.netToPay ?? mi.totalTTC)}
                                          </span>
                                          {onOpenInEditor && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                onClose();
                                                onOpenInEditor(mi);
                                              }}
                                              className="px-2.5 py-1 rounded-lg bg-[#ffdc45] hover:bg-[#ffe879] text-[11px] font-bold text-[#111522] cursor-pointer"
                                            >
                                              Modifier
                                            </button>
                                          )}
                                          {onSelectInvoice && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                onClose();
                                                onSelectInvoice(mi);
                                              }}
                                              className="px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[11px] font-semibold text-white cursor-pointer"
                                            >
                                              Voir
                                            </button>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                )}

                                {m.suggestions && m.suggestions.length > 0 && (
                                  <div className="flex flex-wrap gap-1.5 pt-1">
                                    {m.suggestions.map((sug) => (
                                      <button
                                        key={sug}
                                        type="button"
                                        onClick={() => handleSendPrompt(sug)}
                                        className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] text-[#D4D3CE] hover:text-white transition active:scale-95 cursor-pointer"
                                      >
                                        {sug}
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}

              {isGenerating && (
                <div className="flex items-center gap-2.5 text-xs text-[#9C9B96] pl-9">
                  <span className="w-2 h-2 rounded-full bg-[#ffdc45] animate-pulse" />
                  <span>{t.aiComputing || "Calcul de la facture en cours..."}</span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Barre d'entrée en bas (exactement comme la barre pilule sombre de Claude avec + / Texte live / Micro / Envoi) */}
        <div className="px-3.5 sm:px-6 pb-4 pt-2 shrink-0 bg-[#171717]">
          <div className="max-w-2xl mx-auto space-y-2">
            {voiceNotice && (
              <div className="px-3.5 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-[11.5px] text-[#D4D3CE] flex items-center justify-between gap-2">
                <span>{voiceNotice}</span>
                <button
                  type="button"
                  onClick={() => setVoiceNotice(null)}
                  className="text-[#8F8E89] hover:text-white text-xs cursor-pointer"
                >
                  ✕
                </button>
              </div>
            )}

            {isListening && (
              <div className="px-3.5 py-2 rounded-2xl bg-[#ffdc45]/15 border border-[#ffdc45]/35 text-[11px] text-[#ffe879] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  {/* Barres audio animées en temps réel au rythme de la voix */}
                  <div className="flex items-end gap-0.5 h-4 shrink-0">
                    {[0.45, 0.9, 0.65, 1, 0.55].map((mult, idx) => {
                      const barH = Math.max(4, Math.round((isRecordingAudio ? Math.max(0.25, audioLevel) : 0.6) * mult * 16));
                      return (
                        <span
                          key={idx}
                          style={{ height: `${barH}px` }}
                          className="w-1 rounded-full bg-[#ffdc45] transition-all duration-100"
                        />
                      );
                    })}
                  </div>
                  <span className="truncate">
                    {isRecordingAudio
                      ? (t.aiRecordingLive || "Enregistrement vocal actif — parlez puis cliquez pour transcrire...")
                      : (t.aiListeningNotice || "Dictée en direct — parlez, votre texte s'écrit ci-dessous...")}
                  </span>
                </div>
                {isRecordingAudio && (
                  <button
                    type="button"
                    onClick={stopLiveDictation}
                    className="px-2.5 py-1 rounded-xl bg-[#ffdc45] text-[#111522] text-[11px] font-extrabold shrink-0 active:scale-95 transition cursor-pointer"
                  >
                    {t.aiStopAndTranscribe || "Terminer"}
                  </button>
                )}
              </div>
            )}

            {isTranscribing && (
              <div className="px-3.5 py-2 rounded-2xl bg-white/[0.06] border border-[#ffdc45]/30 text-[11.5px] text-[#ffe879] flex items-center gap-2.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#ffdc45] animate-ping shrink-0" />
                <span>
                  {transcribeProgress !== null && transcribeProgress < 100
                    ? `${t.aiLoadingVoiceEngine || "Préparation du moteur vocal..."} (${localizeDigits(transcribeProgress, lang)}%)`
                    : (t.aiTranscribing || "Transcription de votre voix en cours...")}
                </span>
              </div>
            )}

            {/* Menu mobile-first "+" */}
            {showAttachMenu && (
              <div className="p-2 rounded-2xl bg-[#242529] border border-white/10 shadow-xl grid grid-cols-1 sm:grid-cols-2 gap-1.5 animate-fade-in">
                <button
                  type="button"
                  onClick={() => {
                    setShowAttachMenu(false);
                    setShowSimilarPicker(true);
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.06] text-xs font-semibold text-[#E6E5E0] text-left flex items-center gap-2 transition active:scale-[0.98] cursor-pointer"
                >
                  <span className="truncate">{t.aiDuplicateInvoice || "Dupliquer une facture existante"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.06] text-xs font-semibold text-[#E6E5E0] text-left flex items-center gap-2 transition active:scale-[0.98] cursor-pointer"
                >
                  <span className="truncate">{t.aiImportDoc || "Importer une photo ou un document"}</span>
                </button>
              </div>
            )}

            {/* Pilule de saisie style Claude */}
            <div
              className={`flex items-end gap-2 px-2.5 py-2 rounded-[28px] bg-[#242529] border transition-colors ${
                isListening
                  ? "border-[#ffdc45]/70 ring-2 ring-[#ffdc45]/25"
                  : "border-white/10 focus-within:border-white/25"
              }`}
            >
              {/* Bouton "+" à gauche */}
              <button
                type="button"
                onClick={() => setShowAttachMenu((v) => !v)}
                aria-label="Ajouter ou dupliquer une facture"
                title="Dupliquer ou importer"
                className="w-9 h-9 rounded-full hover:bg-white/10 text-[#B5B4AF] hover:text-white flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer"
              >
                <span className="text-xl leading-none font-light">+</span>
              </button>

              {/* Champ texte multi-lignes où la voix se transcrit en temps réel */}
              <textarea
                ref={textareaRef}
                rows={1}
                value={displayedInput}
                onChange={(e) => {
                  if (isListening) {
                    baseTextRef.current = e.target.value;
                    finalizedVoiceRef.current = "";
                    setInterimText("");
                  }
                  setInputText(e.target.value);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    handleSendPrompt();
                  }
                }}
                placeholder={t.aiPlaceholder || "Demandez à AMOMD IA..."}
                className="flex-1 bg-transparent text-[#F4F3EF] placeholder-[#85847F] text-base sm:text-sm py-2 px-1 resize-none focus:outline-none max-h-32 leading-relaxed"
              />

              {/* Bouton Micro — Dictée vocale hybride (Web Speech API + Micro Whisper universel) */}
              <button
                type="button"
                disabled={isTranscribing}
                onClick={toggleLiveDictation}
                aria-label={isListening ? (t.aiStopAndTranscribe || "Arrêter") : "Microphone"}
                title={isListening ? (t.aiStopAndTranscribe || "Arrêter") : "Microphone"}
                className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer disabled:opacity-40 ${
                  isListening
                    ? "bg-[#ffdc45] text-[#111522] shadow-md shadow-[#ffdc45]/30"
                    : "hover:bg-white/10 text-[#B5B4AF] hover:text-white"
                }`}
              >
                {isListening ? (
                  <span className="w-3 h-3 rounded-sm bg-[#111522]" />
                ) : (
                  <IconMicrophone className="w-4 h-4" />
                )}
              </button>

              {/* Bouton circulaire blanc Envoi / Waveform (exactement comme Claude) */}
              <button
                type="button"
                onClick={() => {
                  if (canSend) {
                    handleSendPrompt();
                  } else {
                    toggleLiveDictation();
                  }
                }}
                aria-label={canSend ? "Envoyer" : "Parler"}
                title={canSend ? "Envoyer" : "Dictée en direct"}
                className="w-9 h-9 rounded-full bg-[#F4F3EF] hover:bg-white text-[#171717] flex items-center justify-center shrink-0 transition active:scale-95 cursor-pointer"
              >
                {canSend ? (
                  <svg
                    className="w-4 h-4"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <line x1="12" y1="19" x2="12" y2="5" />
                    <polyline points="5 12 12 5 19 12" />
                  </svg>
                ) : (
                  <svg
                    className={`w-4 h-4 ${isListening ? "animate-pulse" : ""}`}
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2.2}
                    strokeLinecap="round"
                  >
                    <line x1="4" y1="10" x2="4" y2="14" />
                    <line x1="8" y1="7" x2="8" y2="17" />
                    <line x1="12" y1="4" x2="12" y2="20" />
                    <line x1="16" y1="7" x2="16" y2="17" />
                    <line x1="20" y1="10" x2="20" y2="14" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
