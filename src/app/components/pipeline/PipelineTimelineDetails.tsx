import React, { useMemo, useState } from "react";
import { Text, useInput } from "ink";
import type { TimelineRecord } from "../../../data/azurePipelines";
import { PIPELINE_DETAIL_SCROLL_COLUMNS } from "../../constants";
import { isChord } from "../../hooks/keyboard/keys";
import { palette } from "../../theme";
import { ClickableBox } from "../ui/ClickableBox";
import { safeLogLines } from "./PipelineLog";
import { usePipelineTextSearch } from "./usePipelineTextSearch";
import { timelineRecordName } from "./timelineDisplay";

export const PipelineTimelineDetails: React.FC<{
  record: TimelineRecord;
  active: boolean;
  height: number;
  onBack: () => void;
  onFocus: () => void;
  onLockChange: (locked: boolean) => void;
}> = ({ record, active, height, onBack, onFocus, onLockChange }) => {
  const [top, setTop] = useState(0);
  const [left, setLeft] = useState(0);
  const lines = useMemo(() => [
    `Type: ${record.type}`,
    ...(record.attempt !== undefined ? [`Attempt: ${record.attempt}${record.isPreviousAttempt ? " (previous)" : " (latest)"}`] : []),
    `State: ${record.state ?? "—"}`,
    `Result: ${record.result ?? "—"}`,
    `Started: ${record.startTime ?? "—"}`,
    `Finished: ${record.finishTime ?? "—"}`,
    `Log: ${record.log ? record.log.id : "not available"}`,
    `Issues: ${record.issues?.length ?? 0}`,
    ...(record.issues ?? []).map((issue) => `${issue.type ?? "issue"}: ${issue.message ?? ""}`),
  ].flatMap(safeLogLines), [record]);
  const search = usePipelineTextSearch({ active, lines, offset: top, setOffset: setTop, horizontalOffset: left, setHorizontalOffset: setLeft, onLockChange });
  const showSearch = search.editing || !!search.query;
  const capacity = Math.max(1, height - 6 - Number(showSearch));
  const maxTop = Math.max(0, lines.length - capacity);
  const maxLeft = Math.max(0, ...lines.map((line) => Array.from(line).length - 1));
  useInput((input, key) => {
    if (isChord(input, key)) return;
    if (key.escape) onBack();
    else if (input === "/") search.open();
    else if (input === "n") search.jump(1);
    else if (input === "N") search.jump(-1);
    else if (key.downArrow || input === "j") setTop((value) => Math.min(maxTop, value + 1));
    else if (key.upArrow || input === "k") setTop((value) => Math.max(0, Math.min(value, maxTop) - 1));
    else if (key.pageDown) setTop((value) => Math.min(maxTop, value + capacity));
    else if (key.pageUp) setTop((value) => Math.max(0, Math.min(value, maxTop) - capacity));
    else if (input === "g") setTop(0);
    else if (input === "G") setTop(maxTop);
    else if (key.rightArrow || input === "l") setLeft((value) => Math.min(maxLeft, value + PIPELINE_DETAIL_SCROLL_COLUMNS));
    else if (key.leftArrow || input === "h") setLeft((value) => Math.max(0, value - PIPELINE_DETAIL_SCROLL_COLUMNS));
  }, { isActive: active && !search.editing });
  const visibleTop = Math.min(top, maxTop);
  return (
    <ClickableBox onClick={onFocus} flexGrow={1} marginLeft={1} borderStyle="round"
      borderColor={active ? palette.accent : palette.border} flexDirection="column" overflow="hidden">
      <Text color={palette.accent} bold wrap="truncate-end">{timelineRecordName(record)} — details</Text>
      {showSearch && <Text color={search.editing ? palette.accent : palette.muted} wrap="truncate-end">
        Search: {search.query}{search.editing ? "▌" : ""}{search.query.trim() ? ` · ${search.matches.length ? `${search.matchIndex + 1}/${search.matches.length}` : "no matches"}` : ""}
      </Text>}
      <Text color={palette.muted} wrap="truncate-end">Lines {visibleTop + 1}–{Math.min(visibleTop + capacity, lines.length)} of {lines.length}{left ? ` · offset ${left}` : ""}</Text>
      {lines.slice(visibleTop, visibleTop + capacity).map((line, index) =>
        <Text key={visibleTop + index} color={search.matches.includes(visibleTop + index) ? palette.warn : palette.text}
          wrap="truncate-end">{Array.from(line).slice(left).join("") || " "}</Text>)}
      <Text color={palette.muted} wrap="truncate-end">{search.editing ? "Enter apply · Esc cancel" : "/ search · n/N matches · ↑/↓ j/k scroll · ←/→ h/l horizontal · g/G ends · Esc back"}</Text>
    </ClickableBox>
  );
};
