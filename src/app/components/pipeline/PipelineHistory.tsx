import React, { useRef, useState, type Dispatch, type SetStateAction } from "react";
import { cancelPipelineRun, listPipelineHistory, type PipelineHistoryRun, type PipelineTarget } from "../../../data/azurePipelines";
import { PIPELINE_HISTORY_LIMIT, PIPELINE_ID_MIN_COLUMNS, PIPELINE_RUN_DATE_MIN_COLUMNS } from "../../constants";
import { usePipelineResource } from "../../hooks/usePipelineResource";
import { useTerminalSize } from "../../hooks/useTerminalSize";
import { palette } from "../../theme";
import { PipelineListPane } from "./PipelineListPane";
import { runBadge, runCreated } from "./pipelineRunDisplay";
import { matchesPipelineFilter } from "./pipelineFilter";
import { usePipelineFilter } from "./usePipelineFilter";

export const historyLimitWarning = (count: number): string =>
  count >= PIPELINE_HISTORY_LIMIT ? "Azure limit reached (10,000). " : "";

export const PipelineHistory: React.FC<{
  target: PipelineTarget;
  name: string;
  active: boolean;
  height: number;
  onBack: () => void;
  onOpen: (run: PipelineHistoryRun) => void;
  onFocus: () => void;
  onLockChange: (locked: boolean) => void;
  filter: string;
  setFilter: Dispatch<SetStateAction<string>>;
}> = ({ target, name, active, height, onBack, onOpen, onFocus, onLockChange, filter, setFilter }) => {
  const { data, loading, error, reload } = usePipelineResource(
    () => listPipelineHistory(target),
    (runs) => runs.some((run) => run.state !== "completed"),
  );
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [pending, setPending] = useState<PipelineHistoryRun | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const { columns } = useTerminalSize();
  const showId = columns >= PIPELINE_ID_MIN_COLUMNS;
  const showDate = columns >= PIPELINE_RUN_DATE_MIN_COLUMNS;
  const rows = (data ?? []).filter((run) => matchesPipelineFilter(
    `${run.id} #${run.id} ${run.name} ${run.state} ${run.result ?? ""} ${runBadge(run).label} ${run.createdDate ?? ""} ${runCreated(run.createdDate)}`, filter,
  ));
  const index = Math.max(0, rows.findIndex((run) => run.id === selectedId));
  const selected = rows[index];
  const search = usePipelineFilter({
    active, value: filter, setValue: setFilter, onLockChange,
    onApply: () => { if (selected) setSelectedId(selected.id); },
  });
  const cancel = (run: PipelineHistoryRun) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setActionError(null);
    void cancelPipelineRun({ ...target, runId: run.id }).then(() => reload()).catch((cause: unknown) => {
      setActionError(cause instanceof Error ? cause.message : String(cause));
    }).finally(() => { busyRef.current = false; setBusy(false); setPending(null); onLockChange(false); });
  };
  const hint = pending
    ? `Cancel ${pending.name} #${pending.id}? y/n${busy ? " (working…)" : ""}`
    : search.editing ? "Enter apply · Esc cancel"
      : `${historyLimitWarning(data?.length ?? 0)}Enter details · / search · c cancel · R reload · Esc back`;
  return <PipelineListPane
    title={`${name} — runs (${rows.length})`}
    header={[...(showId ? [{ text: "ID", width: 12 }] : []), { text: "RUN" }, { text: "STATUS", width: 13 },
      ...(showDate ? [{ text: "CREATED (UTC)", width: 18 }] : [])]}
    rows={rows.map((run) => {
      const badge = runBadge(run);
      return { key: String(run.id), cells: [
        ...(showId ? [{ text: `#${run.id}`, width: 12, color: palette.muted }] : []),
        { text: run.name },
        { text: `${badge.symbol} ${badge.label}`, width: 13, color: badge.color },
        ...(showDate ? [{ text: runCreated(run.createdDate), width: 18, color: palette.muted }] : []),
      ] };
    })}
    selected={index}
    height={height} active={active} loading={loading} error={actionError ?? error} hint={hint}
    filterLabel={search.editing || filter ? `Filter: ${filter}${search.editing ? "▌" : ""}` : undefined}
    filterActive={search.editing} inputEnabled={!search.editing}
    emptyMessage={filter.trim() ? "No matching runs." : "No runs found."}
    onSelect={(value) => { if (!pending) setSelectedId(rows[value]?.id ?? null); }}
    onOpen={() => { if (!pending && selected) onOpen(selected); }}
    onKey={(input, key) => {
      if (pending) {
        if (busyRef.current) return;
        if (input === "y" || input === "Y") cancel(pending);
        else if (input === "n" || key.escape) { setPending(null); onLockChange(false); }
        return;
      }
      if (key.escape) onBack();
      else if (input === "/") search.open();
      else if (input === "R") reload();
      else if (input === "c" && selected) {
        if (selected.state === "completed" || selected.state === "canceling") setActionError("Only active runs can be cancelled.");
        else {
          setActionError(null);
          setPending(selected);
          onLockChange(true);
        }
      }
    }}
    onFocus={onFocus}
  />;
};
