"use client";

import React, { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  CompanyProfile,
  Invoice,
  TeamActivityLog,
  TeamMember,
} from "@/lib/mock-data";
import { formatFCFA } from "@/lib/money";
import { recordTeamActivity } from "@/lib/activity-log";
import { getSettingsExtraLabels } from "@/lib/settings-i18n";
import { getTeamMatrixLabels } from "@/lib/team-matrix-i18n";
import { useTranslation } from "@/lib/i18n";

interface TeamAccessSectionProps {
  activeCompany: CompanyProfile;
  companyDisplayName: string;
  invoices: Invoice[];
  teamMembers: TeamMember[];
  activityLogs: TeamActivityLog[];
  activityFilter: "all" | TeamActivityLog["type"];
  setActivityFilter: (filter: "all" | TeamActivityLog["type"]) => void;
  copiedCode: string | null;
  activeCollaboratorSession: TeamMember | null;
  onEndCollaboratorSession: () => void;
  onOpenTestCodeModal: () => void;
  onOpenInviteModal: () => void;
  onCopyAccessCode: (code: string, memberName: string) => void;
  onToggleMemberStatus: (memberId: string) => void;
  onTogglePermission: (
    memberId: string,
    permKey: keyof NonNullable<TeamMember["permissions"]>
  ) => void;
  onRequestDeleteMember: (member: TeamMember) => void;
  generateAccessCode: (prefix?: string) => string;
}

type RoleGroupId = "admins" | "accountants" | "sales" | "auditors";

interface RoleGroupConfig {
  id: RoleGroupId;
  label: string;
  badgeBg: string;
  badgeText: string;
  roles: TeamMember["role"][];
}

const ROLE_GROUPS: RoleGroupConfig[] = [
  {
    id: "admins",
    label: "Administrateurs",
    badgeBg: "bg-[#ffdc45]",
    badgeText: "text-[#111522]",
    roles: ["Chef d'entreprise", "Administrateur"],
  },
  {
    id: "accountants",
    label: "Comptables",
    badgeBg: "bg-[#3b82f6]",
    badgeText: "text-white",
    roles: ["Comptable"],
  },
  {
    id: "sales",
    label: "Commerciaux",
    badgeBg: "bg-[#10b981]",
    badgeText: "text-white",
    roles: ["Facturier / Commercial"],
  },
  {
    id: "auditors",
    label: "Auditeurs / Lecture seule",
    badgeBg: "bg-[#808392]",
    badgeText: "text-white",
    roles: ["Lecteur"],
  },
];

function GroupIcon({ id }: { id: RoleGroupId }) {
  if (id === "admins") {
    return (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      </svg>
    );
  }
  if (id === "accountants") {
    return (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
        <rect x="4" y="2" width="16" height="20" rx="2" />
        <path d="M8 6h8M8 10h2M14 10h2M8 14h2M14 14h2M8 18h2M14 18h2" />
      </svg>
    );
  }
  if (id === "sales") {
    return (
      <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
        <path d="M3 21h18M4 18h16M6 18V9M10 18V9M14 18V9M18 18V9M12 3l9 6H3l9-6z" />
      </svg>
    );
  }
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

export default function TeamAccessSection({
  activeCompany,
  companyDisplayName,
  invoices,
  teamMembers,
  activityLogs,
  activityFilter,
  setActivityFilter,
  copiedCode,
  activeCollaboratorSession,
  onEndCollaboratorSession,
  onOpenTestCodeModal,
  onOpenInviteModal,
  onCopyAccessCode,
  onToggleMemberStatus,
  onTogglePermission,
  onRequestDeleteMember,
  generateAccessCode,
}: TeamAccessSectionProps) {
  const { t, lang } = useTranslation();
  const S = getSettingsExtraLabels(lang);
  const M = getTeamMatrixLabels(lang);

  const roleGroups: RoleGroupConfig[] = useMemo(
    () => [
      { ...ROLE_GROUPS[0], label: M.groupAdmins },
      { ...ROLE_GROUPS[1], label: M.groupAccountants },
      { ...ROLE_GROUPS[2], label: M.groupSales },
      { ...ROLE_GROUPS[3], label: M.groupAuditors },
    ],
    [M]
  );

  const permissionColumns = useMemo(
    () => [
      { key: "canCreateInvoice" as const, label: M.colCreateInvoice, shortLabel: M.shortCreate, title: M.titleCreate },
      { key: "canDeleteInvoice" as const, label: M.colDeleteInvoice, shortLabel: M.shortDelete, title: M.titleDelete },
      { key: "canViewReports" as const, label: M.colViewReports, shortLabel: M.shortReports, title: M.titleReports },
      { key: "canEditSettings" as const, label: M.colSettings, shortLabel: M.shortSettings, title: M.titleSettings },
      { key: "canManageTeam" as const, label: M.colManageTeam, shortLabel: M.shortTeam, title: M.titleTeam },
      { key: "canValidatePayment" as const, label: M.colAccountKeeper, shortLabel: M.shortKeeper, title: M.titleKeeper },
    ],
    [M]
  );

  const [collapsedGroups, setCollapsedGroups] = useState<Record<RoleGroupId, boolean>>({
    admins: false,
    accountants: false,
    sales: false,
    auditors: false,
  });

  const [menuState, setMenuState] = useState<{
    member: TeamMember;
    top: number;
    left: number;
  } | null>(null);

  const stats = useMemo(() => {
    const total = teamMembers.length;
    const admins = teamMembers.filter(
      (m) => m.isOwner || m.role === "Chef d'entreprise" || m.role === "Administrateur"
    ).length;
    const accountKeepers = teamMembers.filter(
      (m) => m.isOwner || m.permissions?.canValidatePayment || m.role === "Comptable"
    ).length;
    const active = teamMembers.filter((m) => m.status === "Actif").length;
    return { total, admins, accountKeepers, active };
  }, [teamMembers]);

  const getLastActionLabel = (member: TeamMember): string => {
    const memberLog = activityLogs.find(
      (l) => l.memberId === member.id || l.memberName.toLowerCase() === member.name.toLowerCase()
    );
    if (memberLog) {
      return `${memberLog.action} · ${memberLog.detail}`.slice(0, 42);
    }
    const createdInv = invoices.find(
      (inv) =>
        inv.createdByName &&
        inv.createdByName.toLowerCase() === member.name.toLowerCase()
    );
    if (createdInv) {
      return `${createdInv.number} ${M.invoiceCreatedSuffix}`;
    }
    return member.lastActive || M.noRecentAction;
  };

  const toggleGroup = (id: RoleGroupId) => {
    setCollapsedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const openMemberMenu = (
    e: React.MouseEvent<HTMLButtonElement>,
    member: TeamMember
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const menuWidth = 230;
    const estimatedHeight = member.isOwner ? 130 : 220;
    const spaceBelow = window.innerHeight - rect.bottom;
    const top =
      spaceBelow < estimatedHeight
        ? Math.max(12, rect.top - estimatedHeight - 6)
        : rect.bottom + 6;
    const left = Math.min(
      window.innerWidth - menuWidth - 12,
      Math.max(12, rect.right - menuWidth)
    );
    setMenuState({ member, top, left });
  };

  const visibleLogs =
    activityFilter === "all"
      ? activityLogs
      : activityLogs.filter((l) => l.type === activityFilter);

  const groupedMembers = roleGroups.map((group) => ({
    ...group,
    members: teamMembers.filter((m) => group.roles.includes(m.role)),
  }));

  const hasCollaborators = teamMembers.some((m) => !m.isOwner);

  return (
    <div className="space-y-5 animate-fade-in">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#111522]">
            {t.teamAccessTitle || "Équipe & Accès"}
          </h2>
          <p className="text-xs sm:text-sm text-[#697080] mt-0.5 break-words">
            {S.teamAuthorizedFor(companyDisplayName)}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
          <button
            type="button"
            onClick={onOpenTestCodeModal}
            className="w-full sm:w-auto min-h-[42px] flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-[#f2f0e8] border border-[#e8e7e2] text-[#111522] text-xs font-bold transition active:scale-95 shadow-2xs cursor-pointer"
            title={S.testCodeTitle}
          >
            <span>{S.testCodeBtn}</span>
          </button>
          <button
            type="button"
            onClick={onOpenInviteModal}
            className="w-full sm:w-auto min-h-[42px] flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-xs font-extrabold transition active:scale-95 shadow-sm cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.3} strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <line x1="19" y1="8" x2="19" y2="14" />
              <line x1="22" y1="11" x2="16" y2="11" />
            </svg>
            <span>{t.inviteMemberBtn || "Inviter un membre"}</span>
          </button>
        </div>
      </div>

      {/* Bannière de session active de test collaborateur */}
      {activeCollaboratorSession && (
        <div className="p-3.5 rounded-2xl bg-[#111522] text-white border border-[#ffdc45]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg animate-fade-in">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-[#ffdc45] animate-ping shrink-0" />
            <div className="text-xs min-w-0">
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
            onClick={onEndCollaboratorSession}
            className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition active:scale-95 cursor-pointer self-start sm:self-auto shrink-0 border border-white/15"
          >
            {S.endSessionBtn}
          </button>
        </div>
      )}

      {/* 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white rounded-2xl border border-[#e8e7e2] p-4 shadow-[0_2px_12px_-4px_rgba(17,21,34,0.04)] flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#fff6cc] text-[#b38600] flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
              <circle cx="9" cy="7" r="4" />
              <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
              <path d="M16 3.13a4 4 0 0 1 0 7.75" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="font-mono text-2xl font-bold text-[#111522] leading-none">{stats.total}</p>
            <p className="text-xs text-[#697080] mt-1 truncate">{M.kpiTotalMembers}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#e8e7e2] p-4 shadow-[0_2px_12px_-4px_rgba(17,21,34,0.04)] flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#ffedd5] text-[#c2410c] flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="font-mono text-2xl font-bold text-[#111522] leading-none">{stats.admins}</p>
            <p className="text-xs text-[#697080] mt-1 truncate">{M.kpiAdmins}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#e8e7e2] p-4 shadow-[0_2px_12px_-4px_rgba(17,21,34,0.04)] flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#dbeafe] text-[#1d4ed8] flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
              <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
              <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="font-mono text-2xl font-bold text-[#111522] leading-none">{stats.accountKeepers}</p>
            <p className="text-xs text-[#697080] mt-1 truncate">{M.kpiAccountKeepers}</p>
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-[#e8e7e2] p-4 shadow-[0_2px_12px_-4px_rgba(17,21,34,0.04)] flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#d9f0df] text-[#285b35] flex items-center justify-center shrink-0">
            <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.1} strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="m9 12 2 2 4-4" />
            </svg>
          </div>
          <div className="min-w-0">
            <p className="font-mono text-2xl font-bold text-[#111522] leading-none">{stats.active}</p>
            <p className="text-xs text-[#697080] mt-1 truncate">{M.kpiActiveAccess}</p>
          </div>
        </div>
      </div>

      {/* Role-Grouped Permissions Matrix Card */}
      <div className="bg-white rounded-2xl border border-[#e8e7e2] shadow-[0_4px_20px_-4px_rgba(17,21,34,0.04)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse">
            <thead>
              <tr className="border-b border-[#edece6] bg-[#faf9f6] text-[10px] font-bold uppercase tracking-wider text-[#697080]">
                <th className="py-3.5 px-5 text-left w-[240px]">{M.colMember}</th>
                {permissionColumns.map((col) => (
                  <th
                    key={col.key}
                    className="py-3.5 px-2 text-center w-[92px] leading-tight"
                    title={col.title}
                  >
                    {col.label}
                  </th>
                ))}
                <th className="py-3.5 px-4 text-left w-[190px]">{M.colLastAction}</th>
                <th className="py-3.5 px-4 w-[52px]" />
              </tr>
            </thead>

            <tbody>
              {groupedMembers.map((group) => {
                if (group.members.length === 0) return null;
                const isCollapsed = collapsedGroups[group.id];
                return (
                  <React.Fragment key={group.id}>
                    {/* Collapsible Group Header Row */}
                    <tr
                      onClick={() => toggleGroup(group.id)}
                      className="bg-[#f8f7f3] hover:bg-[#f2f0e8] border-b border-[#edece6] cursor-pointer transition select-none"
                    >
                      <td colSpan={permissionColumns.length + 3} className="py-2.5 px-5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-3">
                            <span
                              className={`w-7 h-7 rounded-lg ${group.badgeBg} ${group.badgeText} flex items-center justify-center shrink-0 shadow-2xs`}
                            >
                              <GroupIcon id={group.id} />
                            </span>
                            <span className="text-sm font-bold text-[#111522]">
                              {group.label}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-xs text-[#697080] font-medium">
                            <span>{M.memberCount(group.members.length)}</span>
                            <svg
                              className={`w-4 h-4 text-[#5f6571] transition-transform duration-200 ${
                                isCollapsed ? "-rotate-90" : ""
                              }`}
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth={2.2}
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <polyline points="6 9 12 15 18 9" />
                            </svg>
                          </div>
                        </div>
                      </td>
                    </tr>

                    {/* Member Rows */}
                    {!isCollapsed &&
                      group.members.map((member) => {
                        const isSuspended = member.status === "Suspendu";
                        return (
                          <tr
                            key={member.id}
                            className={`border-b border-[#edece6] last:border-b-0 hover:bg-[#faf9f6] transition ${
                              isSuspended ? "opacity-65" : ""
                            }`}
                          >
                            {/* Avatar + Name + Email */}
                            <td className="py-3.5 px-5">
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-10 h-10 rounded-full ${member.avatarBg} text-white font-bold text-xs flex items-center justify-center font-mono shrink-0 shadow-2xs`}
                                >
                                  {member.avatarText}
                                </div>
                                <div className="min-w-0">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="text-sm font-semibold text-[#111522] truncate">
                                      {member.name}
                                    </span>
                                    {member.isOwner && (
                                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-[#111522] text-[#ffdc45]">
                                        {S.ownerBadge}
                                      </span>
                                    )}
                                    {isSuspended && (
                                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-rose-100 text-rose-700 border border-rose-200">
                                        {M.suspendedBadge}
                                      </span>
                                    )}
                                  </div>
                                  <p className="text-[11px] text-[#697080] truncate">
                                    {member.email}
                                  </p>
                                </div>
                              </div>
                            </td>

                            {/* 6 Interactive Permission Pills */}
                            {permissionColumns.map((col) => {
                              const isAllowed =
                                member.isOwner || Boolean(member.permissions?.[col.key]);
                              return (
                                <td key={col.key} className="py-3.5 px-2 text-center">
                                  <button
                                    type="button"
                                    disabled={member.isOwner}
                                    onClick={() => {
                                      onTogglePermission(member.id, col.key);
                                      recordTeamActivity(activeCompany.id, {
                                        memberId: "owner",
                                        memberName:
                                          activeCompany.signatory || "Titulaire du compte",
                                        memberRole: "Chef d'entreprise",
                                        action: isAllowed
                                          ? M.permRevokedAction
                                          : M.permGrantedAction,
                                        detail: `${col.shortLabel} → ${member.name}`,
                                        type: "security",
                                      });
                                    }}
                                    title={
                                      member.isOwner
                                        ? M.ownerFullAccessTooltip
                                        : `${col.title} (${isAllowed ? M.clickToRevokeTooltip : M.clickToGrantTooltip})`
                                    }
                                    className={`w-7 h-7 mx-auto rounded-full inline-flex items-center justify-center transition ${
                                      isAllowed
                                        ? "bg-[#d9f0df] text-[#1f6b3a]"
                                        : "bg-[#f2f0e8] text-[#808392]"
                                    } ${
                                      member.isOwner
                                        ? "cursor-default"
                                        : "hover:scale-110 active:scale-95 cursor-pointer"
                                    }`}
                                  >
                                    {isAllowed ? (
                                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                                        <polyline points="20 6 9 17 4 12" />
                                      </svg>
                                    ) : (
                                      <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.8} strokeLinecap="round">
                                        <line x1="6" y1="12" x2="18" y2="12" />
                                      </svg>
                                    )}
                                  </button>
                                </td>
                              );
                            })}

                            {/* Last Action */}
                            <td className="py-3.5 px-4">
                              <div className="flex items-center gap-1.5 text-xs text-[#5f6571] min-w-0">
                                <svg className="w-3.5 h-3.5 text-[#808392] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                                  <circle cx="12" cy="12" r="9" />
                                  <polyline points="12 7 12 12 15 14" />
                                </svg>
                                <span className="truncate">{getLastActionLabel(member)}</span>
                              </div>
                            </td>

                            {/* Context Menu Trigger */}
                            <td className="py-3.5 px-4 text-right">
                              <button
                                type="button"
                                onClick={(e) => openMemberMenu(e, member)}
                                className="w-8 h-8 rounded-lg bg-[#f2f0e8] hover:bg-[#e8e7e2] text-[#5f6571] hover:text-[#111522] inline-flex items-center justify-center transition active:scale-95 cursor-pointer"
                                title={M.memberActionsTooltip}
                              >
                                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                                  <circle cx="12" cy="5" r="1.75" />
                                  <circle cx="12" cy="12" r="1.75" />
                                  <circle cx="12" cy="19" r="1.75" />
                                </svg>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Empty collaborators notice */}
        {!hasCollaborators && (
          <div className="px-5 py-4 border-t border-[#edece6] bg-[#faf9f6] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-[#111522]">{S.noMembersYet}</p>
              <p className="text-[11px] text-[#697080]">{S.noMembersHint}</p>
            </div>
            <button
              type="button"
              onClick={onOpenInviteModal}
              className="px-3.5 py-2 rounded-xl bg-[#ffdc45] hover:bg-[#ffe879] text-[#111522] text-xs font-bold transition active:scale-95 cursor-pointer self-start sm:self-auto shrink-0"
            >
              + {t.inviteMemberBtn || "Inviter un membre"}
            </button>
          </div>
        )}
      </div>

      {/* Footer Legend */}
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-[#697080] px-1">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-4 rounded-full bg-[#d9f0df] text-[#1f6b3a] inline-flex items-center justify-center">
            <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>
          {M.legendGranted}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-4 h-4 rounded-full bg-[#f2f0e8] text-[#808392] inline-flex items-center justify-center">
            <svg className="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round">
              <line x1="6" y1="12" x2="18" y2="12" />
            </svg>
          </span>
          {M.legendDenied}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg className="w-3.5 h-3.5 text-[#5f6571]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
            <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
          </svg>
          {M.legendKeeper}
        </span>
      </div>

      {/* Audit Cards: Qui a créé quelle facture + Journal d'activité */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 pt-1">
        {/* Qui a créé quelle facture */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#e8e7e2] shadow-[0_4px_20px_-4px_rgba(17,21,34,0.04)] overflow-hidden">
          <div className="pb-3 mb-3 border-b border-[#edece6]">
            <h3 className="text-sm sm:text-base font-bold text-[#111522]">
              {S.whoCreatedTitle}
            </h3>
            <p className="text-xs text-[#697080] mt-0.5">
              {S.whoCreatedSubtitle(invoices.length)}
            </p>
          </div>
          {invoices.length === 0 ? (
            <p className="text-xs text-[#808392] text-center py-6">
              {S.noInvoicesYet}
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
              {invoices.slice(0, 20).map((inv) => (
                <div
                  key={inv.id}
                  className="p-3 rounded-xl bg-[#f8f7f3] border border-[#e8e7e2] flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#111522]">{inv.number}</span>
                      <span className="text-[#5f6571] truncate">{inv.clientName}</span>
                    </div>
                    <p className="text-[11px] text-[#697080] mt-0.5">
                      {S.byLabel}{" "}
                      <strong className="text-[#111522]">
                        {inv.createdByName || activeCompany.signatory || "Titulaire du compte"}
                      </strong>
                      {inv.createdByRole ? ` · ${inv.createdByRole}` : ""}
                    </p>
                  </div>
                  <span className="font-mono font-bold text-[#111522] shrink-0 whitespace-nowrap">
                    {formatFCFA(inv.netToPay ?? inv.totalTTC ?? 0)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Journal d'activité */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-[#e8e7e2] shadow-[0_4px_20px_-4px_rgba(17,21,34,0.04)] overflow-hidden">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 mb-3 border-b border-[#edece6]">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[#111522] flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                <span>{S.activityTitle}</span>
              </h3>
              <p className="text-xs text-[#697080] mt-0.5">{S.activitySubtitle}</p>
            </div>
            <div className="flex flex-wrap gap-1">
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
                  className={`px-2 py-1 rounded-full text-[10px] font-bold transition active:scale-95 cursor-pointer ${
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

          {visibleLogs.length === 0 ? (
            <p className="text-xs text-[#808392] text-center py-6">
              {S.noActivityForFilter}
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
              {visibleLogs.map((log) => (
                <div
                  key={log.id}
                  className="p-3 rounded-xl bg-[#f8f7f3] border border-[#e8e7e2] flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-[#111522]">{log.memberName}</span>
                      <span className="text-[#808392]">·</span>
                      <span className="font-semibold text-[#111522]">{log.action}</span>
                    </div>
                    <p className="text-[11px] text-[#5f6571] truncate mt-0.5">{log.detail}</p>
                  </div>
                  <span className="font-mono text-[10px] text-[#808392] shrink-0 whitespace-nowrap">
                    {log.time}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Floating Portal Context Menu for Member Actions */}
      {menuState &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[99990]"
              onClick={() => setMenuState(null)}
            />
            <div
              style={{ top: menuState.top, left: menuState.left }}
              className="fixed z-[99991] w-[230px] bg-white rounded-2xl border border-[#e8e7e2] shadow-2xl p-1.5 animate-scale-up text-xs"
            >
              <div className="px-2.5 py-2 border-b border-[#edece6] mb-1">
                <p className="font-bold text-[#111522] truncate">{menuState.member.name}</p>
                <p className="font-mono text-[10px] text-[#697080] truncate mt-0.5">
                  {menuState.member.accessCode ||
                    generateAccessCode(activeCompany.shortName || activeCompany.name || "COLLAB")}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const code =
                    menuState.member.accessCode ||
                    generateAccessCode(activeCompany.shortName || activeCompany.name || "COLLAB");
                  onCopyAccessCode(code, menuState.member.name);
                  setMenuState(null);
                }}
                className="w-full px-2.5 py-2 rounded-xl hover:bg-[#f2f0e8] text-[#111522] font-semibold flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <span>
                  {copiedCode === menuState.member.accessCode ? S.copiedBtn : M.copyAccessCodeMenu}
                </span>
                <span className="font-mono text-[10px] text-[#808392]">CTRL+C</span>
              </button>

              <a
                href={`https://wa.me/?text=${encodeURIComponent(
                  `Bonjour ${menuState.member.name}, voici votre code d'accès unique pour vous connecter à la plateforme AMOMD FACTURE de ${activeCompany.name} :\nCode d'accès : ${menuState.member.accessCode || ""}\nAccédez à la plateforme ici : ${typeof window !== "undefined" ? window.location.origin : "https://amomd-facture.vercel.app"}`
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMenuState(null)}
                className="w-full px-2.5 py-2 rounded-xl hover:bg-[#f2f0e8] text-[#111522] font-semibold flex items-center justify-between gap-2 text-left"
              >
                <span>{M.shareWhatsAppMenu}</span>
                <span className="text-[10px] font-bold text-[#285b35] bg-[#d9f0df] px-1.5 py-0.5 rounded">
                  WA
                </span>
              </a>

              {!menuState.member.isOwner && (
                <>
                  <div className="my-1 border-t border-[#edece6]" />
                  <button
                    type="button"
                    onClick={() => {
                      onToggleMemberStatus(menuState.member.id);
                      setMenuState(null);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-[#f2f0e8] text-[#111522] font-semibold text-left cursor-pointer"
                  >
                    {menuState.member.status === "Actif"
                      ? M.suspendAccessMenu
                      : M.reactivateAccessMenu}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const target = menuState.member;
                      setMenuState(null);
                      onRequestDeleteMember(target);
                    }}
                    className="w-full px-2.5 py-2 rounded-xl hover:bg-rose-50 text-rose-700 font-semibold text-left cursor-pointer"
                  >
                    {S.removeMember}
                  </button>
                </>
              )}
            </div>
          </>,
          document.body
        )}
    </div>
  );
}
