import React from "react";
import { Box, Text, useInput, type Key } from "ink";
import { isChord } from "../../hooks/keyboard/keys";
import { glyph, palette } from "../../theme";
import { ClickableBox } from "../ui/ClickableBox";

export type ListCell = { text: string; width?: number; color?: string };
export type ListRow = { key: string; color?: string } & (
  | { label: string; cells?: never }
  | { cells: ListCell[]; label?: never }
);

const rowColor = (row: ListRow, selected: boolean) =>
  selected ? palette.accent : row.color ?? palette.text;

const listWindow = (height: number, reserved: number, selected: number, count: number) => {
  const capacity = Math.max(1, height - 6 - reserved);
  const showMarkers = count > capacity && capacity >= 3;
  const visibleRows = capacity - (showMarkers ? 2 : 0);
  const start = Math.max(0, Math.min(selected - Math.floor(visibleRows / 2), count - visibleRows));
  return { showMarkers, visibleRows, start, end: Math.min(count, start + visibleRows) };
};

const ListCells: React.FC<{ cells: ListCell[]; selected?: boolean; header?: boolean }> = ({ cells, selected = false, header = false }) => (
  <>
    <Text color={selected ? palette.accent : palette.muted}>{selected ? glyph.pointer : " "} </Text>
    {cells.map((cell, index) => (
      <Box key={index} width={cell.width} flexGrow={cell.width === undefined ? 1 : 0} flexShrink={cell.width === undefined ? 1 : 0}
        minWidth={0} marginRight={cell.width === undefined && index < cells.length - 1 ? 1 : 0}>
        <Text wrap="truncate-end" bold={header || (selected && !cell.color)}
          color={cell.color ?? (header ? palette.muted : selected ? palette.accent : palette.text)}>{cell.text}</Text>
      </Box>
    ))}
  </>
);

export const PipelineListPane: React.FC<{
  title: string;
  rows: ListRow[];
  selected: number;
  height: number;
  active: boolean;
  loading: boolean;
  error: string | null;
  hint: string;
  header?: ListCell[];
  details?: { text: string; color?: string }[];
  filterLabel?: string;
  filterActive?: boolean;
  emptyMessage?: string;
  inputEnabled?: boolean;
  onSelect: (index: number) => void;
  onClickRow?: (index: number) => void;
  onOpen: () => void;
  onKey: (input: string, key: Key) => void;
  onFocus: () => void;
}> = ({ title, rows, selected, height, active, loading, error, hint, header, details = [], filterLabel, filterActive = false, emptyMessage, inputEnabled = true, onSelect, onClickRow, onOpen, onKey, onFocus }) => {
  const reserved = Number(!!error) + Number(filterLabel !== undefined) + Number(header !== undefined) + details.length;
  const { showMarkers, visibleRows, start, end } = listWindow(height, reserved, selected, rows.length);
  useInput((input, key) => {
    if (isChord(input, key)) return;
    if (key.downArrow || input === "j") { onSelect(Math.min(rows.length - 1, selected + 1)); return; }
    if (key.upArrow || input === "k") { onSelect(Math.max(0, selected - 1)); return; }
    if (key.pageDown) { onSelect(Math.min(rows.length - 1, selected + visibleRows)); return; }
    if (key.pageUp) { onSelect(Math.max(0, selected - visibleRows)); return; }
    if (key.return) { onOpen(); return; }
    onKey(input, key);
  }, { isActive: active && inputEnabled });
  return (
    <Box flexGrow={1} marginLeft={1} borderStyle="round" borderColor={active ? palette.accent : palette.border} flexDirection="column" overflow="hidden">
      <Text bold color={palette.accent} wrap="truncate-end">{title}{loading ? "  loading…" : ""}</Text>
      {filterLabel !== undefined && <Text color={filterActive ? palette.accent : palette.muted} wrap="truncate-start">{filterLabel}</Text>}
      {error && <Text color={palette.danger} wrap="truncate-end">{error}</Text>}
      {header && <Box><ListCells cells={header} header /></Box>}
      {!loading && rows.length === 0 && !error && <Text color={palette.muted}>{emptyMessage ?? "No items found."}</Text>}
      {showMarkers && start > 0 && <Text color={palette.muted}>  {glyph.up} {start} more</Text>}
      {rows.slice(start, end).map((row, offset) => (
        <ClickableBox key={row.key} onClick={() => { if (!inputEnabled) return; onFocus(); (onClickRow ?? onSelect)(start + offset); }}>
          {row.cells ? <ListCells cells={row.cells} selected={selected === start + offset} /> :
            <Text color={rowColor(row, selected === start + offset)} wrap="truncate-end">
              {selected === start + offset ? glyph.pointer : " "} {row.label}
            </Text>}
        </ClickableBox>
      ))}
      {showMarkers && end < rows.length && <Text color={palette.muted}>  {glyph.down} {rows.length - end} more</Text>}
      {details.map((detail, index) => <Text key={index} color={detail.color ?? palette.muted} wrap="truncate-end">{detail.text}</Text>)}
      <Text color={palette.muted} wrap="truncate-end">{hint}</Text>
    </Box>
  );
};
