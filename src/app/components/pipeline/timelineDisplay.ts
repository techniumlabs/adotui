import type { TimelineRecord } from "../../../data/azurePipelines";
import { glyph, palette } from "../../theme";
import type { ListRow } from "./PipelineListPane";
import { runBadge } from "./pipelineRunDisplay";
import type { TimelineRow } from "./timelineTree";

export const timelineHint = (confirmation: string | null, editing: boolean, notice: string | null, rerunNotice: string | null): string =>
  confirmation ?? (editing ? "Enter apply · Esc cancel" : notice ?? rerunNotice ??
    "Enter log · / search · r rerun stage · i details · Space toggle · d ZIP · R reload · Esc back");

export const timelineRecordName = (record: TimelineRecord): string =>
  `${record.name}${record.attempt !== undefined ? ` [attempt ${record.attempt}${record.isPreviousAttempt ? ", previous" : ""}]` : ""}`;

export const timelineListRow = (row: TimelineRow, collapsed: ReadonlySet<string>, filtering: boolean, showType: boolean): ListRow => {
  const { record, depth, hasChildren } = row;
  const badge = runBadge(record);
  const marker = hasChildren ? (collapsed.has(record.id) && !filtering ? "+" : "-") : glyph.dot;
  return { key: record.id, cells: [
    { text: `${"  ".repeat(Math.min(depth, 8))}${marker} ${showType ? "" : `${record.type}: `}${timelineRecordName(record)}${record.log ? " [log]" : ""}${record.issues?.length ? ` [${record.issues.length} issues]` : ""}` },
    { text: `${badge.symbol} ${badge.label}`, width: 13, color: badge.color },
    ...(showType ? [{ text: record.type, width: 10, color: palette.muted }] : []),
  ] };
};

export const timelineDetails = (record: TimelineRecord | undefined): { text: string; color?: string }[] => record ? [
  ...(record.startTime || record.finishTime ? [{
    text: `Started: ${record.startTime ?? "—"}  Finished: ${record.finishTime ?? "—"}`,
  }] : []),
  ...(record.issues?.length ? [{
    text: `Issues (${record.issues.length}): ${record.issues.map((issue) => [issue.type, issue.message].filter(Boolean).join(": ")).join("; ")}`,
    color: palette.warn,
  }] : []),
] : [];
