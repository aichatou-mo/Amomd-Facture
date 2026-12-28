import type { Language } from "./types";

const ARABIC_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];

export function localizeDigits(value: string | number, lang: Language): string {
  const str = String(value);
  if (lang !== "ar") return str;
  return str.replace(/[0-9]/g, (d) => ARABIC_DIGITS[Number(d)] || d);
}

export function formatNumberLang(amount: number, lang: Language): string {
  const rounded = Math.round(Number(amount) || 0);
  const formatted = rounded.toLocaleString("fr-FR");
  return localizeDigits(formatted, lang);
}

export function getCurrencyUnit(lang: Language): string {
  return lang === "ar" ? "فرنك" : "FCFA";
}

export function formatMoneyLang(amount: number, lang: Language): string {
  return `${formatNumberLang(amount, lang)} ${getCurrencyUnit(lang)}`;
}
