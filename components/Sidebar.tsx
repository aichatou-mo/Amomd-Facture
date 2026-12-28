"use client";

import React from "react";
import {
  IconDashboard,
  IconInvoices,
  IconClients,
  IconSettings,
  IconHelp,
  IconLogout,
  IconClose,
  IconWhatsApp,
} from "./Icons";
import { useTranslation, localizeDigits } from "@/lib/i18n";

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  onOpenNewInvoice?: () => void;
  invoicesCount?: number;
  clientsCount?: number;
  userName?: string;
  userEmail?: string;
  onLogout?: () => void;
}

interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: string;
  badge?: string;
}

export default function Sidebar({
  currentTab,
  setCurrentTab,
  mobileOpen,
  setMobileOpen,
  invoicesCount = 0,
  clientsCount = 0,
  userName = "Utilisateur",
  userEmail = "",
  onLogout,
}: SidebarProps) {
  const { t, lang } = useTranslation();

  const helpLabels = (() => {
    switch (lang) {
      case "en":
        return {
          subtitle: "How can we help you today?",
          whatsapp: "Chat on WhatsApp",
          call: "Call support",
          email: "Send an email",
          faq: "Visit Help Center & FAQ",
          close: "Close",
          closeAria: "Close",
          guideAlert:
            "AMOMD FACTURE Quick Guide:\n\n1. Create: Click '+ New invoice' then choose Standard, Credit Note or Proforma.\n2. VAT: Customize the tax rate with instant OHADA calculations.\n3. Export: Official A4 PDF download or direct WhatsApp share.\n4. Support: Available 7/7 at +227 77 06 38 37.",
        };
      case "ha":
        return {
          subtitle: "Me za mu iya taimaka maka da shi?",
          whatsapp: "Yi hira a WhatsApp",
          call: "Kira tallafi",
          email: "Aika imel",
          faq: "Ziyarci Cibiyar Taimako & FAQ",
          close: "Rufe",
          closeAria: "Rufe",
          guideAlert:
            "Jagoran gaggawa na AMOMD FACTURE:\n\n1. Ƙirƙira: Danna '+ Sabuwar faktora' sannan ka zaɓi nau'i.\n2. TVA: Zaka iya canja adadin haraji kai tsaye.\n3. Fitarwa: Sauke PDF ko aika ta WhatsApp.\n4. Tallafi: Akwai mu 7/7 a +227 77 06 38 37.",
        };
      case "ar":
        return {
          subtitle: "كيف يمكننا مساعدتك اليوم؟",
          whatsapp: "تحدث عبر واتساب",
          call: "الاتصال بالدعم",
          email: "إرسال بريد إلكتروني",
          faq: "زيارة مركز المساعدة والأسئلة الشائعة",
          close: "إغلاق",
          closeAria: "إغلاق",
          guideAlert:
            "دليل AMOMD FACTURE السريع:\n\n1. الإنشاء: انقر على '+ فاتورة جديدة' ثم اختر النوع.\n2. الضريبة: نسبة قابلة للتخصيص مع حساب فوري.\n3. التصدير: تحميل PDF رسمي A4 أو مشاركة عبر واتساب.\n4. الدعم: متاح طوال الأسبوع على +227 77 06 38 37.",
        };
      case "es":
        return {
          subtitle: "¿Cómo podemos ayudarte?",
          whatsapp: "Chatear por WhatsApp",
          call: "Llamar a soporte",
          email: "Enviar un correo",
          faq: "Visitar el centro de ayuda y FAQ",
          close: "Cerrar",
          closeAria: "Cerrar",
          guideAlert:
            "Guía rápida AMOMD FACTURE:\n\n1. Crear: Haz clic en '+ Nueva factura' y elige el tipo.\n2. IVA: Tasa personalizable con cálculo instantáneo.\n3. Exportar: PDF oficial A4 o compartir por WhatsApp.\n4. Soporte: 7/7 en +227 77 06 38 37.",
        };
      case "pt":
        return {
          subtitle: "Como podemos ajudar?",
          whatsapp: "Conversar no WhatsApp",
          call: "Ligar para o suporte",
          email: "Enviar um email",
          faq: "Visitar centro de ajuda e FAQ",
          close: "Fechar",
          closeAria: "Fechar",
          guideAlert:
            "Guia rápido AMOMD FACTURE:\n\n1. Criar: Clique em '+ Nova fatura' e escolha o tipo.\n2. IVA: Taxa personalizável com cálculo instantâneo.\n3. Exportar: PDF oficial A4 ou partilhar via WhatsApp.\n4. Suporte: 7/7 no +227 77 06 38 37.",
        };
      case "de":
        return {
          subtitle: "Wie können wir Ihnen helfen?",
          whatsapp: "Auf WhatsApp chatten",
          call: "Support anrufen",
          email: "E-Mail senden",
          faq: "Hilfezentrum & FAQ besuchen",
          close: "Schließen",
          closeAria: "Schließen",
          guideAlert:
            "AMOMD FACTURE Kurzanleitung:\n\n1. Erstellen: Klicken Sie auf '+ Neue Rechnung'.\n2. MwSt.: Anpassbarer Steuersatz mit Sofortberechnung.\n3. Export: Offizielles A4-PDF oder WhatsApp-Versand.\n4. Support: 7 Tage/Woche unter +227 77 06 38 37.",
        };
      case "zh":
        return {
          subtitle: "我们可以为您提供什么帮助？",
          whatsapp: "通过 WhatsApp 联系",
          call: "致电客服支持",
          email: "发送电子邮件",
          faq: "访问帮助中心与常见问题",
          close: "关闭",
          closeAria: "关闭",
          guideAlert:
            "AMOMD FACTURE 快速指南：\n\n1. 创建：点击“+ 新建发票”并选择类型。\n2. 税率：可自定义增值税率并实时计算。\n3. 导出：下载官方 A4 PDF 或通过 WhatsApp 分享。\n4. 支持：全周服务 +227 77 06 38 37。",
        };
      default:
        return {
          subtitle: "Que pouvons-nous faire pour vous ?",
          whatsapp: "Discuter sur WhatsApp",
          call: "Appeler le support",
          email: "Envoyer un email",
          faq: "Visiter le site d'aide & FAQ",
          close: "Fermer",
          closeAria: "Fermer",
          guideAlert:
            "Guide rapide AMOMD FACTURE :\n\n1. Création : Cliquez sur '+ Nouvelle facture' puis choisissez Doit, Avoir ou Proforma.\n2. TVA : Taux personnalisable sur chaque ligne et calcul OHADA instantané.\n3. Téléchargement : Export PDF officiel A4 ou partage direct sur WhatsApp.\n4. Support : Joignable 7j/7 au +227 77 06 38 37.",
        };
    }
  })();

  const mainNav: NavItem[] = [
    { id: "dashboard", label: t.dashboard || "Tableau de bord", icon: IconDashboard },
    { id: "invoices", label: t.invoices || "Factures", icon: IconInvoices, count: String(invoicesCount) },
    { id: "clients", label: t.clients || "Clients", icon: IconClients, count: String(clientsCount) },
  ];

  const configNav: NavItem[] = [
    { id: "settings", label: t.settings || "Paramètres", icon: IconSettings },
    { id: "help", label: t.help || "Aide & Support", icon: IconHelp },
  ];

  const [showHelpModal, setShowHelpModal] = React.useState<boolean>(false);

  const initials = userName
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("") || "IZ";

  const sidebarContent = (
    <div className="flex flex-col h-[100dvh] max-h-[100dvh] bg-[#111522] text-[#c4c7d1] select-none shadow-2xl lg:shadow-none border-r border-white/10">
      {/* Brand Header */}
      <div className="p-4 sm:p-5 pb-3.5 flex items-center justify-between border-b border-white/10 shrink-0 gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-white p-0.5 flex items-center justify-center shadow-[0_4px_15px_rgba(255,220,69,0.28)] active:scale-95 transition-transform shrink-0 overflow-hidden">
            <img
              src="/logo-amomd-icon.png"
              alt="Logo AMOMD Facture"
              className="w-full h-full object-contain"
            />
          </div>
          <span className="font-extrabold text-base sm:text-lg tracking-tight text-white truncate">
            AMOMD <span className="text-[#ffdc45]">FACTURE</span>
          </span>
        </div>

        {mobileOpen && (
          <button
            onClick={() => setMobileOpen(false)}
            className="lg:hidden p-2 rounded-xl text-[#b9bdc9] hover:text-white hover:bg-white/10 active:scale-90 transition-all border border-white/10 cursor-pointer"
            aria-label="Fermer le menu"
          >
            <IconClose className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Navigation Links */}
      <div className="flex-1 overflow-y-auto px-3.5 py-4 space-y-6 no-scrollbar">
        <div>
          <p className="px-3 text-[10.5px] font-extrabold uppercase tracking-wider text-[#ffdc45] flex items-center gap-1.5 mb-2.5">
            <span className="w-1.5 h-1.5 rounded-full bg-[#ffdc45]" />
            <span>{t.dailyManagement || "Gestion quotidienne"}</span>
          </p>
          <div className="space-y-1.5">
            {mainNav.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setCurrentTab(item.id);
                    setMobileOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3.5 py-3 rounded-2xl text-xs sm:text-sm font-semibold transition-all duration-150 active:scale-[0.98] cursor-pointer ${isActive
                    ? "bg-[#ffdc45] text-[#111522] shadow-[0_8px_22px_rgba(255,220,69,0.28)] font-extrabold"
                    : "text-[#c4c7d1] hover:bg-white/[0.08] hover:text-white"
                    }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon
                      className={`w-4 h-4 transition-colors ${isActive ? "text-[#111522]" : "text-[#858b9a]"
                        }`}
                    />
                    <span>{item.label}</span>
                  </div>
                  {item.count !== undefined && Number(item.count) > 0 && (
                    <span
                      className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-full ${isActive
                        ? "bg-[#111522] text-[#ffdc45]"
                        : "bg-white/10 text-[#d0d3dc]"
                        }`}
                    >
                      {localizeDigits(item.count, lang)}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="px-3 text-[10.5px] font-extrabold uppercase tracking-wider text-[#a0a5b5] flex items-center gap-1.5 mb-2.5">
            <span className="w-1.5 h-1.5 rounded-full bg-white/30" />
            <span>{t.configuration || "Configuration"}</span>
          </p>
          <div className="space-y-1.5">
            {configNav.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (item.id === "help") {
                      setShowHelpModal(true);
                    } else {
                      setCurrentTab(item.id);
                    }
                    setMobileOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-2xl text-xs sm:text-sm font-semibold transition-all duration-150 active:scale-[0.98] cursor-pointer ${isActive
                    ? "bg-[#ffdc45] text-[#111522] shadow-[0_8px_22px_rgba(255,220,69,0.28)] font-extrabold"
                    : "text-[#c4c7d1] hover:bg-white/[0.08] hover:text-white"
                    }`}
                >
                  <Icon
                    className={`w-4 h-4 transition-colors ${isActive ? "text-[#111522]" : "text-[#858b9a]"
                      }`}
                  />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* User Footer Profile & Logout */}
      <div className="p-3.5 sm:p-4 border-t border-white/10 bg-[#0c111d] shrink-0">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="relative shrink-0">
              <div className="w-9 h-9 rounded-full bg-[#ffdc45] text-[#111522] font-black text-xs flex items-center justify-center shadow-sm">
                {initials}
              </div>
              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-[#25D366] border-2 border-[#0c111d] rounded-full" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-bold text-white truncate leading-tight">{userName}</p>
              {userEmail && (
                <p className="text-[11px] text-[#858b9a] truncate font-mono mt-0.5">{userEmail}</p>
              )}
            </div>
          </div>
          {onLogout && (
            <button
              type="button"
              onClick={onLogout}
              title={t.logout || "Se déconnecter"}
              className="p-2.5 text-[#858b9a] hover:text-[#ffdc45] hover:bg-white/10 rounded-xl active:scale-90 transition-all shrink-0 cursor-pointer border border-white/5"
            >
              <IconLogout className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex flex-col w-60 xl:w-64 fixed top-0 bottom-0 left-0 h-screen max-h-screen border-r border-white/10 z-30">
        {sidebarContent}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-[#0c111d]/70 backdrop-blur-sm transition-opacity duration-300"
            onClick={() => setMobileOpen(false)}
          />
          <div className="fixed inset-y-0 left-0 w-72 max-w-[86vw] shadow-2xl z-50 animate-drawer-in rounded-r-3xl overflow-hidden">
            {sidebarContent}
          </div>
        </div>
      )}

      {showHelpModal && (
        <div
          className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-[#0c111d]/75 backdrop-blur-sm animate-fade-in"
          onClick={() => setShowHelpModal(false)}
        >
          <div
            className="bg-[#f8f7f3] rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-[#e8e7e2] space-y-6 animate-scale-up text-left relative"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Bouton fermer en haut à droite */}
            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="absolute top-4 right-4 p-2 rounded-xl text-[#697080] hover:text-[#111522] hover:bg-[#e9e7df] transition active:scale-95 cursor-pointer"
              aria-label={helpLabels.closeAria}
            >
              <IconClose className="w-5 h-5" />
            </button>

            {/* En-tête avec avatar support centré */}
            <div className="text-center pt-2">
              <div className="w-16 h-16 rounded-full bg-[#111522] text-[#ffdc45] flex items-center justify-center mx-auto shadow-lg shadow-[#111522]/25 border-2 border-[#ffdc45]">
                <svg className="w-8 h-8" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 100-6 3 3 0 000 6z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 11a9 9 0 0118 0" />
                </svg>
              </div>
              <h2 className="font-serif text-xl sm:text-2xl font-medium text-[#111522] tracking-tight mt-3.5">
                {t.greetingHello || "Bonjour"}, {userName && userName !== "Utilisateur" ? userName : "AMOMD"}
              </h2>
              <p className="text-xs sm:text-sm text-[#697080] font-medium mt-1">
                {helpLabels.subtitle}
              </p>
            </div>

            {/* Liste des options de contact */}
            <div className="bg-white rounded-2xl border border-[#e8e7e2] shadow-xs divide-y divide-[#edece6] overflow-hidden">
              {/* 1. WhatsApp */}
              <a
                href="https://wa.me/22777063837?text=Bonjour%20Support%20AMOMD%20FACTURE"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between p-3.5 sm:p-4 hover:bg-[#f8f7f3] transition active:scale-[0.99] group cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#fff0a6] text-[#3b3210] flex items-center justify-center text-xl shrink-0 group-hover:bg-[#ffdc45] transition">
                    <IconWhatsApp className="w-5 h-5 fill-current" />
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm sm:text-base text-[#111522] font-mono tracking-tight">
                      +227 77 06 38 37
                    </div>
                    <div className="text-xs text-[#697080] font-medium mt-0.5">
                      {helpLabels.whatsapp}
                    </div>
                  </div>
                </div>
                <span className="text-[#697080] group-hover:text-[#111522] text-lg font-bold group-hover:translate-x-0.5 transition shrink-0 ml-2">
                  ›
                </span>
              </a>

              {/* 2. Appel Téléphonique */}
              <a
                href="tel:+22777063837"
                className="flex items-center justify-between p-3.5 sm:p-4 hover:bg-[#f8f7f3] transition active:scale-[0.99] group cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#dce6ff] text-[#273c75] flex items-center justify-center text-xl shrink-0 group-hover:bg-[#c6d1ff] transition">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm sm:text-base text-[#111522] font-mono tracking-tight">
                      +227 77 06 38 37
                    </div>
                    <div className="text-xs text-[#697080] font-medium mt-0.5">
                      {helpLabels.call}
                    </div>
                  </div>
                </div>
                <span className="text-[#697080] group-hover:text-[#111522] text-lg font-bold group-hover:translate-x-0.5 transition shrink-0 ml-2">
                  ›
                </span>
              </a>

              {/* 3. Email Direct */}
              <a
                href="mailto:moussaousmaneaicha@gmail.com?subject=Assistance%20AMOMD%20FACTURE"
                className="flex items-center justify-between p-3.5 sm:p-4 hover:bg-[#f8f7f3] transition active:scale-[0.99] group cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#fff0a6] text-[#3b3210] flex items-center justify-center text-xl shrink-0 group-hover:bg-[#ffdc45] transition">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-xs sm:text-sm text-[#111522] font-mono tracking-tight break-all">
                      moussaousmaneaicha@gmail.com
                    </div>
                    <div className="text-xs text-[#697080] font-medium mt-0.5">
                      {helpLabels.email}
                    </div>
                  </div>
                </div>
                <span className="text-[#697080] group-hover:text-[#111522] text-lg font-bold group-hover:translate-x-0.5 transition shrink-0 ml-2">
                  ›
                </span>
              </a>

              {/* 4. Centre d'Aide & Documentation */}
              <a
                href="#guide"
                onClick={(e) => {
                  e.preventDefault();
                  alert(helpLabels.guideAlert);
                }}
                className="flex items-center justify-between p-3.5 sm:p-4 hover:bg-[#f8f7f3] transition active:scale-[0.99] group cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-11 h-11 rounded-2xl bg-[#f0d9ed] text-[#704266] flex items-center justify-center text-xl shrink-0 group-hover:bg-[#e6cbe1] transition">
                    <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                      <path strokeLinecap="round" strokeLinejoin="round" d="M21 12a9 9 0 01-9 9m9-9a9 9 0 00-9-9m9 9H3m9 9a9 9 0 01-9-9m9 9c1.657 0 3-4.03 3-9s-1.343-9-3-9m0 18c-1.657 0-3-4.03-3-9s1.343-9 3-9m-9 9a9 9 0 019-9" />
                    </svg>
                  </div>
                  <div className="min-w-0">
                    <div className="font-extrabold text-sm sm:text-base text-[#111522] tracking-tight">
                      www.amomdfacture.com/aide
                    </div>
                    <div className="text-xs text-[#697080] font-medium mt-0.5">
                      {helpLabels.faq}
                    </div>
                  </div>
                </div>
                <span className="text-[#697080] group-hover:text-[#111522] text-lg font-bold group-hover:translate-x-0.5 transition shrink-0 ml-2">
                  ›
                </span>
              </a>
            </div>

            {/* Bouton Fermer */}
            <button
              type="button"
              onClick={() => setShowHelpModal(false)}
              className="w-full py-3 rounded-full bg-[#111522] hover:bg-[#191f30] text-[#ffdc45] text-xs sm:text-sm font-extrabold transition active:scale-95 shadow-md cursor-pointer"
            >
              {helpLabels.close}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
