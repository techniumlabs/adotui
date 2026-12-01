import React, { useState } from "react";
import { getPipelineRun, getRunTimeline, type PipelineHistoryRun, type RunTarget, type TimelineRecord } from "../../../data/azurePipelines";
import { PIPELINE_RUN_DATE_MIN_COLUMNS } from "../../constants";
import { usePipelineResource } from "../../hooks/usePipelineResource";
import { useTerminalSize } from "../../hooks/useTerminalSize";
import { PipelineListPane } from "./PipelineListPane";
import { PipelineLog } from "./PipelineLog";
import { PipelineTimelineDetails } from "./PipelineTimelineDetails";
import { runBadge } from "./pipelineRunDisplay";
import { filteredTimelineRows, timelineSelection } from "./timelineTree";
import { timelineDetails, timelineHint, timelineListRow, timelineRecordName } from "./timelineDisplay";
import { usePipelineFilter } from "./usePipelineFilter";
import { useStageRerun } from "./useStageRerun";

export const PipelineTimeline: React.FC<{
  target: RunTarget;
  run: PipelineHistoryRun;
  active: boolean;
  height: number;
  onBack: () => void;
  onDownload: () => void;
  onFocus: () => void;
  onLockChange: (locked: boolean) => void;
}> = ({ target, run, active, height, onBack, onDownload, onFocus, onLockChange }) => {
  const { data, loading, error, reload } = usePipelineResource(
    async () => {
      const [current, records] = await Promise.all([getPipelineRun(target), getRunTimeline(target)]);
      return { current, records };
    },
    (value) => value.current.state !== "completed" || rerun.awaitingUpdate(value.records),
  );
  const rerun = useStageRerun({ target, active, reload, onLockChange });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [log, setLog] = useState<{ id: number; name: string; isPreviousAttempt?: boolean } | null>(null);
  const [detailRecord, setDetailRecord] = useState<TimelineRecord | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const { columns } = useTerminalSize();
  const showType = columns >= PIPELINE_RUN_DATE_MIN_COLUMNS;
  const rows = filteredTimelineRows(data?.records ?? [], collapsed, filter);
  const search = usePipelineFilter({
    active: active && log === null && detailRecord === null, value: filter, setValue: setFilter, onLockChange,
    onApply: () => { if (selected) setSelectedId(selected.record.id); },
  });
  const { index, selected } = timelineSelection(rows, selectedId, filter, search.editing);
  const toggle = () => {
    if (filter.trim()) { setNotice("Clear the filter to expand or collapse records."); return; }
    if (!selected?.hasChildren) return;
    const next = new Set(collapsed);
    if (next.has(selected.record.id)) next.delete(selected.record.id);
    else next.add(selected.record.id);
    setCollapsed(next);
  };
  if (log !== null) {
    return <PipelineLog target={target} logId={log.id} name={log.name} active={active} height={height}
      poll={!log.isPreviousAttempt && data?.current.state !== "completed"} onBack={() => setLog(null)} onFocus={onFocus} onLockChange={onLockChange} />;
  }
  if (detailRecord) {
    return <PipelineTimelineDetails record={detailRecord} active={active} height={height}
      onBack={() => setDetailRecord(null)} onFocus={onFocus} onLockChange={onLockChange} />;
  }
  return <PipelineListPane
    title={`${run.name} #${run.id} — ${runBadge(data?.current ?? run).label} · timeline`}
    header={[{ text: "STAGE / JOB / STEP" }, { text: "STATUS", width: 13 },
      ...(showType ? [{ text: "TYPE", width: 10 }] : [])]}
    rows={rows.map((row) => timelineListRow(row, collapsed, !!filter.trim(), showType))}
    selected={index}
    height={height} active={active} loading={loading} error={rerun.error ?? error}
    details={timelineDetails(selected?.record)}
    filterLabel={search.editing || filter ? `Filter: ${filter}${search.editing ? "▌" : ""}` : undefined}
    filterActive={search.editing} inputEnabled={!search.editing && !rerun.pending}
    emptyMessage={filter.trim() ? "No matching timeline records." : "No timeline records found."}
    hint={timelineHint(rerun.hint, search.editing, notice, rerun.notice)}
    onSelect={(next) => { setSelectedId(rows[next]?.record.id ?? null); setNotice(null); }}
    onOpen={() => {
      if (selected?.record.log) setLog({
        id: selected.record.log.id, name: timelineRecordName(selected.record), isPreviousAttempt: selected.record.isPreviousAttempt,
      });
      else if (selected?.hasChildren) toggle();
      else if (selected) setNotice("No log is available for this record.");
    }}
    onKey={(input, key) => {
      if (key.escape) onBack();
      else if (input === "/") { setNotice(null); search.open(); }
      else if (input === " ") toggle();
      else if (input === "R") reload();
      else if (input === "r") { setNotice(null); rerun.request(selected?.record); }
      else if (input === "d") onDownload();
      else if (input === "i" && selected) setDetailRecord(selected.record);
    }}
    onFocus={onFocus}
  />;
};
