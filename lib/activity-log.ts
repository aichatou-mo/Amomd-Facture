import type { TeamActivityLog } from "./mock-data";

const ACTIVITY_STORAGE_PREFIX = "izifacture_team_activity_";
export const ACTIVITY_EVENT_NAME = "amomd-team-activity-updated";

function storageKey(companyId: string): string {
  return `${ACTIVITY_STORAGE_PREFIX}${companyId || "default"}`;
}

export function readTeamActivities(companyId: string): TeamActivityLog[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(storageKey(companyId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as TeamActivityLog[]) : [];
  } catch {
    return [];
  }
}

export function recordTeamActivity(
  companyId: string,
  entry: Omit<TeamActivityLog, "id" | "time"> & { time?: string }
): TeamActivityLog[] {
  const newLog: TeamActivityLog = {
    id: `act-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
    memberId: entry.memberId,
    memberName: entry.memberName || "Titulaire du compte",
    memberRole: entry.memberRole || "Chef d'entreprise",
    action: entry.action,
    detail: entry.detail,
    type: entry.type,
    time:
      entry.time ||
      new Date().toLocaleString("fr-FR", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
  };

  if (typeof window === "undefined") return [newLog];

  try {
    const current = readTeamActivities(companyId);
    const next = [newLog, ...current].slice(0, 60);
    window.localStorage.setItem(storageKey(companyId), JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(ACTIVITY_EVENT_NAME, { detail: { companyId } }));
    return next;
  } catch {
    return [newLog];
  }
}
