import React, { useMemo, useState } from "react";
import { Text, useInput } from "ink";
import { getRunLog, type RunTarget } from "../../../data/azurePipelines";
import { PIPELINE_DETAIL_SCROLL_COLUMNS } from "../../constants";
import { usePipelineResource } from "../../hooks/usePipelineResource";
import { isChord } from "../../hooks/keyboard/keys";
import { glyph, palette } from "../../theme";
import { ClickableBox } from "../ui/ClickableBox";
import { usePipelineTextSearch } from "./usePipelineTextSearch";

/** Strip terminal controls from untrusted build output before rendering it. */
export const safeLogLines = (text: string): string[] =>
  // eslint-disable-next-line no-control-regex -- Untrusted logs must not emit terminal control characters.
  text.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").replace(/[\x00-\x08\x0b-\x1f\x7f-\x9f]/g, "").split("\n");

export const PipelineLog: React.FC<{
  target: RunTarget;
  logId: number;
  name?: string;
  active: boolean;
  height: number;
  poll: boolean;
  onBack: () => void;
  onFocus: () => void;
  onLockChange: (locked: boolean) => void;
}> = ({ target, logId, name, active, height, poll, onBack, onFocus, onLockChange }) => {
  const { data, loading, error, reload } = usePipelineResource(() => getRunLog(target, logId), () => poll);
  const [offset, setOffset] = useState(0);
  const [left, setLeft] = useState(0);
  const lines = useMemo(() => data ? safeLogLines(data) : [], [data]);
  const search = usePipelineTextSearch({ active, lines, offset, setOffset, horizontalOffset: left, setHorizontalOffset: setLeft, onLockChange });
  const showSearch = search.editing || !!search.query;
  const capacity = Math.max(1, height - 6 - (error ? 1 : 0) - Number(showSearch));
  const top = Math.min(offset, Math.max(0, lines.length - capacity));
  const numberWidth = String(lines.length).length;
  const maxLeft = useMemo(() => lines.reduce((max, line) => Math.max(max, Array.from(line).length - 1), 0), [lines]);
  useInput((input, key) => {
    if (isChord(input, key)) return;
    if (key.escape) onBack();
    else if (input === "/") search.open();
    else if (input === "n") search.jump(1);
    else if (input === "N") search.jump(-1);
    else if (key.rightArrow || input === "l") setLeft((n) => Math.min(maxLeft, n + PIPELINE_DETAIL_SCROLL_COLUMNS));
    else if (key.leftArrow || input === "h") setLeft((n) => Math.max(0, n - PIPELINE_DETAIL_SCROLL_COLUMNS));
    else if (input === "R") reload();
    else if (key.downArrow || input === "j") setOffset((n) => Math.min(n + 1, Math.max(0, lines.length - capacity)));
    else if (key.upArrow || input === "k") setOffset((n) => Math.max(0, Math.min(n, Math.max(0, lines.length - capacity)) - 1));
    else if (key.pageDown) setOffset((n) => Math.min(n + capacity, Math.max(0, lines.length - capacity)));
    else if (key.pageUp) setOffset((n) => Math.max(0, Math.min(n, Math.max(0, lines.length - capacity)) - capacity));
    else if (input === "g") setOffset(0);
    else if (input === "G") setOffset(Math.max(0, lines.length - capacity));
  }, { isActive: active && !search.editing });
  return (
    <ClickableBox onClick={onFocus} flexGrow={1} marginLeft={1} borderStyle="round" borderColor={active ? palette.accent : palette.border} flexDirection="column" overflow="hidden">
      <Text color={palette.accent} bold wrap="truncate-end">{name ? `${name} — ` : ""}Log {logId}{loading ? "  loading…" : ""}</Text>
      {error && <Text color={palette.danger} wrap="truncate-end">{error}</Text>}
      {showSearch && <Text color={search.editing ? palette.accent : palette.muted} wrap="truncate-end">
        Search: {search.query}{search.editing ? "▌" : ""}{search.query.trim() ? ` · ${search.matches.length ? `${search.matchIndex + 1}/${search.matches.length}` : "no matches"}` : ""}
      </Text>}
      <Text color={palette.muted} wrap="truncate-end">
        {lines.length ? `Lines ${top + 1}–${Math.min(top + capacity, lines.length)} of ${lines.length}` :
          loading ? "Loading log…" : error ? "Log unavailable." : "No log lines."}
        {poll ? " · live" : ""}
        {left ? ` · offset ${left}` : ""}
      </Text>
      {lines.slice(top, top + capacity).map((line, i) => <Text key={top + i} wrap="truncate-end">
        <Text color={palette.muted}>{String(top + i + 1).padStart(numberWidth)} {glyph.vert} </Text>
        <Text color={search.matches.includes(top + i) ? palette.warn : palette.text}>{Array.from(line).slice(left).join("") || " "}</Text>
      </Text>)}
      <Text color={palette.muted} wrap="truncate-end">{search.editing ? "Enter apply · Esc cancel" : "/ search · n/N matches · ↑/↓ j/k scroll · ←/→ h/l horizontal · g/G ends · R reload · Esc back"}</Text>
    </ClickableBox>
  );
};
