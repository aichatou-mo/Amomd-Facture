"use client";

import React, { createContext, useContext, useState, useEffect, ReactNode } from "react";
import { SUPPORTED_LANGUAGES } from "./i18n/types";
import type { Language, Translations } from "./i18n/types";
import { translations } from "./i18n/index";

export type { Language, Translations } from "./i18n/types";
export {
  localizeDigits,
  formatNumberLang,
  getCurrencyUnit,
  formatMoneyLang,
} from "./i18n/format";
export { translations } from "./i18n/index";

interface LanguageContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  t: Translations;
  isRTL: boolean;
}

const LanguageContext = createContext<LanguageContextType>({
  lang: "fr",
  setLang: () => {},
  t: translations.fr,
  isRTL: false,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>("fr");

  useEffect(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("izifacture_lang") as Language;
      if (saved && SUPPORTED_LANGUAGES.includes(saved)) {
        setLangState(saved);
        document.documentElement.lang = saved;
        document.documentElement.dir = saved === "ar" ? "rtl" : "ltr";
      }
    }
  }, []);

  const setLang = (newLang: Language) => {
    setLangState(newLang);
    if (typeof window !== "undefined") {
      localStorage.setItem("izifacture_lang", newLang);
      document.documentElement.lang = newLang;
      document.documentElement.dir = newLang === "ar" ? "rtl" : "ltr";
    }
  };

  const isRTL = lang === "ar";

  return (
    <LanguageContext.Provider value={{ lang, setLang, t: translations[lang] || translations.fr, isRTL }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useTranslation() {
  return useContext(LanguageContext);
}