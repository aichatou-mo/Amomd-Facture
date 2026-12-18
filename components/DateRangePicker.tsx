"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import { createPortal } from "react-dom";
import { Invoice } from "@/lib/mock-data";
import { useTranslation, localizeDigits } from "@/lib/i18n";

export interface DateRangePickerProps {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  onChange: (start: string, end: string) => void;
  onClear: () => void;
  invoices?: Invoice[];
  className?: string;
}

const MONTHS_FR = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
];

const DAYS_SHORT_FR = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

function padZero(num: number): string {
  return num < 10 ? `0${num}` : `${num}`;
}

function toISODate(y: number, m: number, d: number): string {
  return `${y}-${padZero(m + 1)}-${padZero(d)}`;
}

function formatShortFR(iso: string): string {
  if (!iso) return "";
  const parts = iso.slice(0, 10).split("-");
  if (parts.length !== 3) return iso;
  const [, m, d] = parts.map(Number);
  if (!m || !d) return iso;
  const mName = (MONTHS_FR[m - 1] || "").slice(0, 3).toLowerCase();
  return `${padZero(d)} ${mName}.`;
}

export default function DateRangePicker({
  startDate,
  endDate,
  onChange,
  onClear,
  invoices = [],
  className = "",
}: DateRangePickerProps) {
  const { t, lang } = useTranslation();
  const [isOpen, setIsOpen] = useState(false);
  const [mounted, setMounted] = useState(false);

  const [tempStart, setTempStart] = useState<string>(startDate || "");
  const [tempEnd, setTempEnd] = useState<string>(endDate || "");

  const initialDate = startDate ? new Date(startDate) : new Date();
  const [viewYear, setViewYear] = useState<number>(
    isNaN(initialDate.getFullYear()) ? new Date().getFullYear() : initialDate.getFullYear()
  );
  const [viewMonth, setViewMonth] = useState<number>(
    isNaN(initialDate.getMonth()) ? new Date().getMonth() : initialDate.getMonth()
  );

  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [popoverPos, setPopoverPos] = useState<{ top: number; right: number; isMobile: boolean }>({
    top: 0,
    right: 0,
    isMobile: false,
  });

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setTempStart(startDate || "");
    setTempEnd(endDate || "");
    if (startDate) {
      const d = new Date(startDate);
      if (!isNaN(d.getFullYear())) {
        setViewYear(d.getFullYear());
        setViewMonth(d.getMonth());
      }
    }
  }, [startDate, endDate]);

  const updatePosition = () => {
    if (!buttonRef.current) return;
    const rect = buttonRef.current.getBoundingClientRect();
    const isMobile = window.innerWidth < 640;
    const right = Math.max(12, window.innerWidth - rect.right);
    const top = Math.min(rect.bottom + 8, window.innerHeight - 440);
    setPopoverPos({ top: Math.max(12, top), right, isMobile });
  };

  const handleToggle = () => {
    if (!isOpen) {
      updatePosition();
      setTempStart(startDate || "");
      setTempEnd(endDate || "");
      setIsOpen(true);
    } else {
      setIsOpen(false);
    }
  };

  useEffect(() => {
    if (!isOpen) return;

    const handleOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        buttonRef.current &&
        !buttonRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleResize = () => {
      if (window.innerWidth < 640) return;
      updatePosition();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsOpen(false);
    };

    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("resize", handleResize);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  const invoiceDateSet = useMemo(() => {
    const set = new Set<string>();
    for (const inv of invoices) {
      if (inv.issueDate) set.add(inv.issueDate.slice(0, 10));
    }
    return set;
  }, [invoices]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // Clic simple sur un jour : 1er clic = date de départ, 2ème clic = date d'arrivée
  const handleDayClick = (dayStr: string) => {
    if (!tempStart || (tempStart && tempEnd)) {
      setTempStart(dayStr);
      setTempEnd("");
    } else if (dayStr < tempStart) {
      setTempEnd(tempStart);
      setTempStart(dayStr);
    } else {
      setTempEnd(dayStr);
    }
  };

  const handleStartInputChange = (val: string) => {
    setTempStart(val);
    if (val) {
      const d = new Date(val);
      if (!isNaN(d.getFullYear())) {
        setViewYear(d.getFullYear());
        setViewMonth(d.getMonth());
      }
      if (tempEnd && val > tempEnd) {
        setTempEnd(val);
      }
    }
  };

  const handleEndInputChange = (val: string) => {
    setTempEnd(val);
    if (val && tempStart && val < tempStart) {
      setTempStart(val);
    }
  };

  const handleApply = () => {
    if (!tempStart && !tempEnd) {
      onClear();
    } else {
      const finalStart = tempStart || tempEnd;
      const finalEnd = tempEnd || tempStart;
      onChange(finalStart, finalEnd);
    }
    setIsOpen(false);
  };

  const handleClearAndClose = () => {
    setTempStart("");
    setTempEnd("");
    onClear();
    setIsOpen(false);
  };

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const firstDayWeekIndex = (new Date(viewYear, viewMonth, 1).getDay() + 6) % 7;
  const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();
  const todayStr = toISODate(new Date().getFullYear(), new Date().getMonth(), new Date().getDate());

  const isFilterActive = Boolean(startDate || endDate);
  const isSingleDay = Boolean(startDate && endDate && startDate === endDate);

  const renderTriggerLabel = () => {
    if (!isFilterActive) {
      return (
        <>
          <span className="font-semibold sm:hidden">{t.datesShort || "Dates"}</span>
          <span className="font-semibold hidden sm:inline">
            {t.filterByDateLabel || "Filtrer par date"}
          </span>
        </>
      );
    }
    if (isSingleDay) {
      return <span className="font-mono font-semibold">{localizeDigits(formatShortFR(startDate), lang)}</span>;
    }
    if (startDate && endDate) {
      return (
        <span className="font-mono font-semibold">
          {localizeDigits(formatShortFR(startDate), lang)} – {localizeDigits(formatShortFR(endDate), lang)}
        </span>
      );
    }
    return (
      <span className="font-mono font-semibold">
        {startDate
          ? `≥ ${localizeDigits(formatShortFR(startDate), lang)}`
          : `≤ ${localizeDigits(formatShortFR(endDate), lang)}`}
      </span>
    );
  };

  return (
    <div className={`relative inline-block shrink-0 ${className}`}>
      {/* Bouton déclencheur sobre et compact */}
      <div
        className={`inline-flex items-center rounded-xl border transition-all duration-150 ${
          isFilterActive
            ? "bg-[#181B2C] border-[#181B2C] text-white shadow-sm"
            : "bg-white border-slate-200 text-slate-700 hover:border-slate-300 hover:bg-slate-50"
        }`}
      >
        <button
          ref={buttonRef}
          type="button"
          onClick={handleToggle}
          className="flex items-center gap-1.5 px-3 py-2 text-xs select-none cursor-pointer active:scale-[0.98] transition whitespace-nowrap"
          title="Filtrer par date"
        >
          <svg
            className="w-3.5 h-3.5 shrink-0 opacity-80"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
          {renderTriggerLabel()}
        </button>

        {isFilterActive && (
          <>
            <div className="h-4 w-px bg-white/20 shrink-0" />
            <button
              type="button"
              onClick={handleClearAndClose}
              className="px-2 py-2 text-xs text-slate-300 hover:text-white transition cursor-pointer"
              aria-label="Effacer le filtre de date"
              title="Effacer"
            >
              ✕
            </button>
          </>
        )}
      </div>

      {/* Calendrier simple : Date de départ & Date d'arrivée */}
      {mounted &&
        isOpen &&
        createPortal(
          <div
            className={
              popoverPos.isMobile
                ? "fixed inset-0 z-[99999] bg-slate-950/35 backdrop-blur-[2px] flex items-center justify-center p-4 animate-dialog-backdrop"
                : "fixed z-[99999] animate-dialog-card"
            }
            style={
              popoverPos.isMobile
                ? undefined
                : {
                    top: `${popoverPos.top}px`,
                    right: `${popoverPos.right}px`,
                  }
            }
          >
            <div
              ref={popoverRef}
              className="bg-white rounded-2xl border border-slate-200/90 shadow-[0_20px_50px_rgba(15,23,42,0.16)] w-full max-w-[336px] overflow-hidden text-slate-900 animate-dialog-card"
            >
              {/* En-tête épuré */}
              <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                <span className="text-sm font-bold text-[#181B2C]">
                  {t.periodTitle || "Période"}
                </span>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Fermer"
                  className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center transition cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {/* Date de départ et Date d'arrivée */}
              <div className="px-4 pt-3 pb-2 grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                    {t.startDateLabel || "Date de départ"}
                  </label>
                  <input
                    type="date"
                    value={tempStart}
                    onChange={(e) => handleStartInputChange(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold text-[#181B2C] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#181B2C] transition"
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-semibold text-slate-500 mb-1">
                    {t.endDateLabel || "Date d'arrivée"}
                  </label>
                  <input
                    type="date"
                    value={tempEnd}
                    min={tempStart || undefined}
                    onChange={(e) => handleEndInputChange(e.target.value)}
                    className="w-full px-2.5 py-1.5 text-xs font-mono font-semibold text-[#181B2C] bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:border-[#181B2C] transition"
                  />
                </div>
              </div>

              {/* Navigation du mois */}
              <div className="px-4 py-2 flex items-center justify-between">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  aria-label="Mois précédent"
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-700 flex items-center justify-center font-bold transition active:scale-95 cursor-pointer"
                >
                  ‹
                </button>
                <span className="text-xs font-bold text-[#181B2C]">
                  {MONTHS_FR[viewMonth]} {localizeDigits(viewYear, lang)}
                </span>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  aria-label="Mois suivant"
                  className="w-8 h-8 rounded-lg hover:bg-slate-100 text-slate-700 flex items-center justify-center font-bold transition active:scale-95 cursor-pointer"
                >
                  ›
                </button>
              </div>

              {/* Grille du calendrier */}
              <div className="px-3.5 pb-3 space-y-1">
                <div className="grid grid-cols-7 text-center">
                  {DAYS_SHORT_FR.map((d) => (
                    <span
                      key={d}
                      className="text-[10px] font-semibold text-slate-400 uppercase py-1"
                    >
                      {d}
                    </span>
                  ))}
                </div>

                <div className="grid grid-cols-7 gap-y-0.5">
                  {Array.from({ length: firstDayWeekIndex }).map((_, idx) => (
                    <div
                      key={`prev-${idx}`}
                      className="h-8 flex items-center justify-center text-xs text-slate-300 select-none"
                    >
                      {daysInPrevMonth - firstDayWeekIndex + idx + 1}
                    </div>
                  ))}

                  {Array.from({ length: daysInMonth }).map((_, idx) => {
                    const day = idx + 1;
                    const dateStr = toISODate(viewYear, viewMonth, day);
                    const isToday = dateStr === todayStr;
                    const hasInvoice = invoiceDateSet.has(dateStr);
                    const isStart = tempStart === dateStr;
                    const isEnd = tempEnd === dateStr;
                    const isSelected = isStart || isEnd;
                    const isInRange = Boolean(
                      tempStart && tempEnd && dateStr > tempStart && dateStr < tempEnd
                    );

                    return (
                      <button
                        key={dateStr}
                        type="button"
                        onClick={() => handleDayClick(dateStr)}
                        className={`h-8 w-full text-xs font-medium flex flex-col items-center justify-center relative transition-colors cursor-pointer ${
                          isSelected
                            ? "bg-[#181B2C] text-white font-bold rounded-lg"
                            : isInRange
                            ? "bg-slate-100 text-[#181B2C] font-semibold"
                            : isToday
                            ? "ring-1 ring-inset ring-slate-300 text-[#181B2C] font-bold rounded-lg hover:bg-slate-100"
                            : "text-slate-700 rounded-lg hover:bg-slate-100"
                        }`}
                      >
                        <span className="leading-none">{localizeDigits(day, lang)}</span>
                        {hasInvoice && (
                          <span
                            className={`w-1 h-1 rounded-full mt-0.5 ${
                              isSelected ? "bg-emerald-400" : "bg-emerald-500"
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Actions simples : Effacer & Appliquer */}
              <div className="px-4 py-3 border-t border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearAndClose}
                  className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-xs font-semibold transition active:scale-[0.98] cursor-pointer"
                >
                  {t.clearBtn || "Effacer"}
                </button>
                <button
                  type="button"
                  onClick={handleApply}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#181B2C] hover:bg-[#0F1220] text-white text-xs font-semibold transition active:scale-[0.98] cursor-pointer"
                >
                  {t.applyBtn || "Appliquer"}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
