import type { TimelineRecord } from "../../../data/azurePipelines";
import { matchesPipelineFilter } from "./pipelineFilter";
import { runBadge } from "./pipelineRunDisplay";

export type TimelineRow = { record: TimelineRecord; depth: number; hasChildren: boolean };

/** Includes orphaned or cyclic records rather than silently dropping them. */
export const timelineRows = (records: TimelineRecord[], collapsed: ReadonlySet<string>): TimelineRow[] => {
  const byParent = new Map<string, TimelineRecord[]>();
  const ids = new Set(records.map((record) => record.id));
  for (const record of records) {
    const parent = record.parentId && ids.has(record.parentId) ? record.parentId : "";
    const children = byParent.get(parent) ?? [];
    children.push(record);
    byParent.set(parent, children);
  }
  for (const children of byParent.values()) {
    const groups = new Map<string, number>();
    for (const record of children) {
      const key = record.identifier ?? record.id;
      if (!groups.has(key)) groups.set(key, groups.size);
    }
    children.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) ||
      groups.get(a.identifier ?? a.id)! - groups.get(b.identifier ?? b.id)! || (b.attempt ?? 1) - (a.attempt ?? 1));
  }
  const seen = new Set<string>();
  const result: TimelineRow[] = [];
  const visit = (record: TimelineRecord, depth: number): void => {
    if (seen.has(record.id)) return;
    seen.add(record.id);
    const children = byParent.get(record.id) ?? [];
    result.push({ record, depth, hasChildren: children.length > 0 });
    if (!collapsed.has(record.id)) children.forEach((child) => visit(child, depth + 1));
    else children.forEach(markHidden);
  };

  const markHidden = (record: TimelineRecord): void => {
    if (seen.has(record.id)) return;
    seen.add(record.id);
    (byParent.get(record.id) ?? []).forEach(markHidden);
  };
  (byParent.get("") ?? []).forEach((record) => visit(record, 0));
  records.forEach((record) => visit(record, 0));
  return result;
};

export const matchesTimelineRecord = (record: TimelineRecord, filter: string): boolean =>
  matchesPipelineFilter(`${record.name} ${record.type} ${record.state ?? ""} ${record.result ?? ""} ${runBadge(record).label} ${record.attempt !== undefined ? `attempt ${record.attempt}` : ""} ${record.isPreviousAttempt ? "previous" : "latest"} ${(record.issues ?? []).map((issue) => `${issue.type ?? ""} ${issue.message ?? ""}`).join(" ")}`, filter);

export const filteredTimelineRows = (records: TimelineRecord[], collapsed: ReadonlySet<string>, filter: string): TimelineRow[] => {
  if (!filter.trim()) return timelineRows(records, collapsed);
  const rows = timelineRows(records, new Set());
  const ancestors: number[] = [];
  const included = new Set<number>();
  rows.forEach((row, index) => {
    ancestors.length = row.depth;
    if (matchesTimelineRecord(row.record, filter)) {
      ancestors.forEach((ancestor) => included.add(ancestor));
      included.add(index);
    }
    ancestors[row.depth] = index;
  });
  return rows.filter((_, index) => included.has(index));
};

export const timelineSelection = (rows: TimelineRow[], selectedId: string | null, filter: string, editing: boolean) => {
  const selectedIndex = rows.findIndex((row) => row.record.id === selectedId &&
    (!editing || matchesTimelineRecord(row.record, filter)));
  const firstMatch = filter.trim() ? rows.findIndex((row) => matchesTimelineRecord(row.record, filter)) : 0;
  const index = selectedIndex >= 0 ? selectedIndex : Math.max(0, firstMatch);
  return { index, selected: rows[index] };
};
