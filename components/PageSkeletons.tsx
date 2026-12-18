"use client";

import React from "react";

function SkeletonBox({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`skeleton-shimmer rounded-xl bg-slate-200/75 ${className}`}
    />
  );
}

/**
 * 1. Skeleton du Tableau de Bord (KPIs + Factures récentes + Graphique CA)
 */
export function DashboardSkeleton() {
  return (
    <div className="space-y-6 animate-fade-in" aria-busy="true" aria-label="Chargement du tableau de bord">
      {/* En-tête + barre recherche & dates mobile */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBox className="h-8 w-52 sm:w-64 rounded-xl" />
          <SkeletonBox className="h-4 w-64 sm:w-80 rounded-lg" />
        </div>
        <div className="flex items-center gap-2 w-full md:w-auto">
          <SkeletonBox className="h-10 flex-1 md:hidden rounded-xl" />
          <SkeletonBox className="h-10 w-24 sm:w-40 rounded-xl shrink-0" />
        </div>
      </div>

      {/* 4 Cartes KPI */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="bg-white rounded-3xl border border-[#e8e7e2] p-4 sm:p-5 space-y-3 shadow-[0_6px_24px_-6px_rgba(17,21,34,0.04)]"
          >
            <div className="flex items-center justify-between gap-2">
              <SkeletonBox className="h-3.5 w-20 sm:w-28 rounded-md" />
              <SkeletonBox className="w-8 h-8 sm:w-9 sm:h-9 rounded-full shrink-0" />
            </div>
            <SkeletonBox className="h-7 sm:h-8 w-28 sm:w-36 rounded-lg" />
            <div className="flex items-center justify-between pt-1">
              <SkeletonBox className="h-5 w-12 rounded-full" />
              <SkeletonBox className="h-3.5 w-20 rounded-md" />
            </div>
          </div>
        ))}
      </div>

      {/* Section Factures Récentes */}
      <div className="bg-white rounded-3xl border border-[#e8e7e2] shadow-[0_12px_32px_rgba(17,21,34,0.05)] overflow-hidden">
        <div className="px-5 sm:px-7 py-5 border-b border-[#edece6] flex items-center justify-between gap-3">
          <div className="space-y-2">
            <SkeletonBox className="h-6 w-40 rounded-lg" />
            <SkeletonBox className="h-3.5 w-56 rounded-md" />
          </div>
          <SkeletonBox className="h-9 w-24 rounded-full shrink-0" />
        </div>
        <div className="divide-y divide-[#edece6] px-5 sm:px-7">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="py-4 flex items-center justify-between gap-3">
              <div className="space-y-2 min-w-0 flex-1">
                <SkeletonBox className="h-4 w-36 sm:w-48 rounded-md" />
                <SkeletonBox className="h-3 w-24 sm:w-32 rounded-md" />
              </div>
              <SkeletonBox className="hidden sm:block h-4 w-24 rounded-md" />
              <SkeletonBox className="h-6 w-20 rounded-full" />
              <SkeletonBox className="h-4 w-24 rounded-md shrink-0" />
            </div>
          ))}
        </div>
      </div>

      {/* Graphique d'évolution du CA */}
      <div className="bg-white rounded-3xl border border-[#e8e7e2] p-5 sm:p-7 space-y-5 shadow-[0_6px_24px_-6px_rgba(17,21,34,0.04)]">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-2">
            <SkeletonBox className="h-6 w-52 rounded-lg" />
            <SkeletonBox className="h-3.5 w-40 rounded-md" />
          </div>
          <SkeletonBox className="h-9 w-44 rounded-xl" />
        </div>
        <div className="h-48 sm:h-56 flex items-end gap-2 sm:gap-4 pt-4">
          {[38, 62, 48, 76, 55, 88, 68, 92].map((h, i) => (
            <div key={i} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
              <div
                className="skeleton-shimmer w-full rounded-t-xl bg-slate-200/75"
                style={{ height: `${h}%` }}
              />
              <SkeletonBox className="h-3 w-7 rounded-sm" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * 2. Skeleton de la page Factures
 */
export function InvoicesListSkeleton() {
  return (
    <div className="space-y-5 animate-fade-in" aria-busy="true" aria-label="Chargement des factures">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBox className="h-7 w-44 rounded-lg" />
          <SkeletonBox className="h-4 w-60 rounded-md" />
        </div>
        <SkeletonBox className="h-10 w-full sm:w-44 rounded-xl" />
      </div>

      {/* Barre recherche + filtre */}
      <div className="bg-white p-3 sm:p-4 rounded-2xl border border-[#e8e7e2] flex items-center gap-2.5">
        <SkeletonBox className="h-10 flex-1 rounded-xl" />
        <SkeletonBox className="h-10 w-10 rounded-xl shrink-0" />
      </div>

      {/* Liste des factures */}
      <div className="bg-white rounded-3xl border border-[#e8e7e2] divide-y divide-[#edece6] overflow-hidden">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="p-4 sm:px-6 flex items-center justify-between gap-3">
            <div className="space-y-2 flex-1 min-w-0">
              <div className="flex items-center gap-2">
                <SkeletonBox className="h-4 w-28 rounded-md" />
                <SkeletonBox className="h-5 w-16 rounded-full" />
              </div>
              <SkeletonBox className="h-3.5 w-40 sm:w-56 rounded-md" />
            </div>
            <div className="text-right space-y-2 shrink-0">
              <SkeletonBox className="h-4 w-24 rounded-md ml-auto" />
              <SkeletonBox className="h-3 w-16 rounded-md ml-auto" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * 3. Skeleton de la page Clients
 */
export function ClientsListSkeleton() {
  return (
    <div className="space-y-5 animate-fade-in" aria-busy="true" aria-label="Chargement des clients">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-2">
          <SkeletonBox className="h-7 w-44 rounded-lg" />
          <SkeletonBox className="h-4 w-64 rounded-md" />
        </div>
        <SkeletonBox className="h-10 w-full sm:w-44 rounded-xl" />
      </div>

      <SkeletonBox className="h-11 w-full rounded-2xl" />

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <div
            key={i}
            className="bg-white rounded-3xl border border-[#e8e7e2] p-5 space-y-4"
          >
            <div className="flex items-center gap-3">
              <SkeletonBox className="w-11 h-11 rounded-2xl shrink-0" />
              <div className="space-y-2 flex-1 min-w-0">
                <SkeletonBox className="h-4 w-36 rounded-md" />
                <SkeletonBox className="h-3 w-24 rounded-md" />
              </div>
            </div>
            <div className="space-y-2 pt-1">
              <SkeletonBox className="h-3.5 w-44 rounded-md" />
              <SkeletonBox className="h-3.5 w-32 rounded-md" />
            </div>
            <div className="pt-3 border-t border-[#edece6] flex items-center justify-between">
              <SkeletonBox className="h-5 w-24 rounded-md" />
              <SkeletonBox className="h-8 w-24 rounded-xl" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * 4. Skeleton de la page Paramètres
 */
export function SettingsSkeleton() {
  return (
    <div className="space-y-5 animate-fade-in" aria-busy="true" aria-label="Chargement des paramètres">
      <div className="space-y-2">
        <SkeletonBox className="h-7 w-44 rounded-lg" />
        <SkeletonBox className="h-4 w-72 rounded-md" />
      </div>

      <div className="flex items-center gap-2 overflow-x-hidden">
        {Array.from({ length: 4 }).map((_, i) => (
          <SkeletonBox key={i} className="h-10 w-32 sm:w-40 rounded-2xl shrink-0" />
        ))}
      </div>

      <div className="bg-white rounded-2xl border border-[#e8e7e2] p-5 sm:p-6 space-y-5">
        <div className="space-y-2 pb-3 border-b border-[#edece6]">
          <SkeletonBox className="h-5 w-48 rounded-md" />
          <SkeletonBox className="h-3.5 w-64 rounded-md" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <SkeletonBox className="h-3.5 w-28 rounded-md" />
              <SkeletonBox className="h-11 w-full rounded-xl" />
            </div>
          ))}
        </div>
        <div className="flex justify-end pt-2">
          <SkeletonBox className="h-11 w-full sm:w-48 rounded-xl" />
        </div>
      </div>
    </div>
  );
}

/**
 * 5. Skeleton de la page Création / Édition de facture
 */
export function CreateInvoiceSkeleton() {
  return (
    <div className="space-y-5 animate-fade-in" aria-busy="true" aria-label="Chargement de l'éditeur de facture">
      <div className="bg-white p-5 rounded-3xl border border-[#e8e7e2] flex items-center justify-between gap-4">
        <div className="space-y-2">
          <SkeletonBox className="h-3.5 w-36 rounded-md" />
          <SkeletonBox className="h-6 w-48 rounded-lg" />
        </div>
        <SkeletonBox className="h-9 w-24 rounded-xl" />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-6 space-y-5">
          <div className="bg-white p-5 rounded-3xl border border-[#e8e7e2] space-y-3">
            <SkeletonBox className="h-5 w-40 rounded-md" />
            <SkeletonBox className="h-12 w-full rounded-xl" />
          </div>
          <div className="bg-white p-5 rounded-3xl border border-[#e8e7e2] space-y-4">
            <SkeletonBox className="h-5 w-44 rounded-md" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <SkeletonBox key={i} className="h-11 w-full rounded-xl" />
              ))}
            </div>
          </div>
        </div>
        <div className="hidden xl:block xl:col-span-6">
          <div className="bg-white p-6 rounded-3xl border border-[#e8e7e2] space-y-5 min-h-[460px]">
            <div className="flex items-center justify-between pb-4 border-b border-[#edece6]">
              <SkeletonBox className="w-14 h-14 rounded-xl" />
              <div className="space-y-2">
                <SkeletonBox className="h-5 w-44 rounded-md" />
                <SkeletonBox className="h-3.5 w-32 rounded-md mx-auto" />
              </div>
              <SkeletonBox className="h-14 w-28 rounded-xl" />
            </div>
            <SkeletonBox className="h-16 w-full rounded-xl" />
            <SkeletonBox className="h-36 w-full rounded-xl" />
            <div className="flex justify-end">
              <SkeletonBox className="h-28 w-64 rounded-xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * 6. Skeleton de la page Détail Facture
 */
export function InvoiceDetailSkeleton() {
  return (
    <div className="max-w-4xl mx-auto space-y-4 animate-fade-in" aria-busy="true" aria-label="Chargement de la facture">
      <div className="flex items-center justify-between gap-3">
        <SkeletonBox className="h-10 w-28 rounded-xl" />
        <div className="flex items-center gap-2">
          <SkeletonBox className="h-10 w-28 rounded-xl" />
          <SkeletonBox className="h-10 w-10 rounded-xl" />
        </div>
      </div>
      <div className="bg-white p-5 sm:p-8 rounded-2xl border border-[#e8e7e2] space-y-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#edece6]">
          <SkeletonBox className="w-14 h-14 rounded-xl" />
          <div className="space-y-2 flex-1 max-w-xs mx-auto">
            <SkeletonBox className="h-5 w-full rounded-md" />
            <SkeletonBox className="h-3.5 w-3/4 mx-auto rounded-md" />
          </div>
          <SkeletonBox className="w-24 h-16 rounded-xl" />
        </div>
        <SkeletonBox className="h-20 w-full rounded-xl" />
        <SkeletonBox className="h-44 w-full rounded-xl" />
        <div className="flex justify-end">
          <SkeletonBox className="h-32 w-full sm:w-72 rounded-xl" />
        </div>
      </div>
    </div>
  );
}
