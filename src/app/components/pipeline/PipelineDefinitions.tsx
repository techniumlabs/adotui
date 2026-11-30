import React, { useState, type Dispatch, type SetStateAction } from "react";
import { useInput } from "ink";
import type { PipelineDefinition, ProjectTarget } from "../../../data/azurePipelines";
import { listYamlPipelines } from "../../../data/azurePipelines";
import { usePipelineResource } from "../../hooks/usePipelineResource";
import { useTerminalSize } from "../../hooks/useTerminalSize";
import { isChord } from "../../hooks/keyboard/keys";
import { PIPELINE_ID_MIN_COLUMNS } from "../../constants";
import { glyph, palette } from "../../theme";
import { PipelineListPane } from "./PipelineListPane";
import { pipelineTreeRows, type PipelineTreeRow } from "./pipelineTree";

export type PipelineDefinitionsState = { filter: string; selectedKey: string | null; collapsed: Set<string> };

export const PipelineDefinitions: React.FC<{
  target: ProjectTarget;
  active: boolean;
  height: number;
  view: PipelineDefinitionsState;
  setView: Dispatch<SetStateAction<PipelineDefinitionsState>>;
  onOpen: (pipeline: PipelineDefinition) => void;
  onQueue: (pipeline: PipelineDefinition) => void;
  onFocus: () => void;
  onLockChange: (locked: boolean) => void;
}> = ({ target, active, height, view, setView, onOpen, onQueue, onFocus, onLockChange }) => {
  const { data, loading, error, reload } = usePipelineResource(() => listYamlPipelines(target));
  const [filtering, setFiltering] = useState(false);
  const [restore, setRestore] = useState(view);
  const { columns } = useTerminalSize();
  const showId = columns >= PIPELINE_ID_MIN_COLUMNS;
  const rows = pipelineTreeRows(data ?? [], view.filter, view.collapsed);
  const selectedIndex = rows.findIndex((row) => row.key === view.selectedKey);
  const firstPipeline = rows.findIndex((row) => row.kind === "pipeline");
  const index = selectedIndex >= 0 ? selectedIndex : Math.max(0, firstPipeline);
  const selected = rows[index];

  const toggleFolder = (row: PipelineTreeRow): void => {
    if (row.kind !== "folder") return;
    setView((current) => {
      const collapsed = new Set(current.collapsed);
      if (collapsed.has(row.path)) collapsed.delete(row.path);
      else collapsed.add(row.path);
      return { ...current, collapsed, selectedKey: row.key };
    });
  };
  const openFilter = (): void => {
    setRestore(view);
    setView((current) => ({ ...current, collapsed: new Set(), selectedKey: selected?.kind === "folder" ? null : current.selectedKey }));
    setFiltering(true);
    onLockChange(true);
  };
  useInput((input, key) => {
    if (isChord(input, key)) return;
    if (key.escape) { setView(restore); setFiltering(false); onLockChange(false); }
    else if (key.return) {
      setView((current) => ({ ...current, filter: current.filter.trim(), selectedKey: selected?.key ?? current.selectedKey }));
      setFiltering(false);
      onLockChange(false);
    } else if (key.backspace || key.delete) setView((current) => ({ ...current, filter: current.filter.slice(0, -1) }));
    else if (!key.ctrl && !key.meta && input) setView((current) => ({ ...current, filter: current.filter + input }));
  }, { isActive: active && filtering });

  return <PipelineListPane
    title={`YAML pipelines — ${target.project}`}
    filterLabel={`Filter: ${view.filter}${filtering ? "▌" : ""}`}
    filterActive={filtering}
    header={[{ text: "PIPELINE / FOLDER" }, ...(showId ? [{ text: "ID", width: 12 }] : [])]}
    rows={rows.map((row) => ({
      key: row.key,
      cells: [
        { text: `${"  ".repeat(Math.min(row.depth, 8))}${row.kind === "folder"
          ? `${view.collapsed.has(row.path) ? glyph.arrow : glyph.down} ${row.name}/ (${row.count})`
          : `${glyph.dot} ${row.pipeline.name}`}`, color: row.kind === "folder" ? palette.info : undefined },
        ...(showId ? [{ text: row.kind === "pipeline" ? `#${row.pipeline.id}` : "", width: 12, color: palette.muted }] : []),
      ],
    }))}
    selected={index}
    height={height} active={active} inputEnabled={!filtering} loading={loading} error={error}
    emptyMessage={view.filter.trim() ? "No matching pipelines." : "No pipelines found."}
    hint={filtering ? "Enter apply · Esc cancel" : "Enter open · / search · n run · R reload"}
    onSelect={(next) => setView((current) => ({ ...current, selectedKey: rows[next]?.key ?? null }))}
    onClickRow={(next) => {
      const row = rows[next];
      if (!row) return;
      if (row.kind === "folder") toggleFolder(row);
      else setView((current) => ({ ...current, selectedKey: row.key }));
    }}
    onOpen={() => {
      if (selected?.kind === "pipeline") onOpen(selected.pipeline);
      else if (selected) toggleFolder(selected);
    }}
    onKey={(input, key) => {
      if (input === "/") openFilter();
      else if (input === "R") reload();
      else if (input === "n" && selected?.kind === "pipeline") onQueue(selected.pipeline);
      else if ((input === " " || key.leftArrow || key.rightArrow) && selected?.kind === "folder") {
        const collapsed = view.collapsed.has(selected.path);
        if (input === " " || (key.leftArrow && !collapsed) || (key.rightArrow && collapsed)) toggleFolder(selected);
      }
    }}
    onFocus={onFocus}
  />;
};
