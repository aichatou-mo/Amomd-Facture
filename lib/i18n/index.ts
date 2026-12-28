import type { Language, Translations } from "./types";
import { fr } from "./locales/fr";
import { en } from "./locales/en";
import { ar } from "./locales/ar";
import { es } from "./locales/es";
import { pt } from "./locales/pt";
import { de } from "./locales/de";
import { ha } from "./locales/ha";
import { zh } from "./locales/zh";

export const translations: Record<Language, Translations> = {
  fr,
  en,
  ar,
  es,
  pt,
  de,
  ha,
  zh,
};