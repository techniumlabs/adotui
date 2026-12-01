import React, { useState } from "react";
import type { PipelineDefinition, PipelineHistoryRun, ProjectTarget } from "../../../data/azurePipelines";
import { PipelineDefinitions, type PipelineDefinitionsState } from "./PipelineDefinitions";
import { PipelineHistory } from "./PipelineHistory";
import { PipelineTimeline } from "./PipelineTimeline";
import { PipelineRunForm } from "./PipelineRunForm";
import { PipelineDownload } from "./PipelineDownload";

type Screen = "definitions" | "runs" | "timeline" | "form" | "download";

export const PipelineWorkspace: React.FC<{
  target: ProjectTarget;
  active: boolean;
  height: number;
  onLockChange: (locked: boolean) => void;
  onFocus: () => void;
}> = ({ target, active, height, onLockChange, onFocus }) => {
  const [screen, setScreen] = useState<Screen>("definitions");
  const [pipeline, setPipeline] = useState<PipelineDefinition | null>(null);
  const [run, setRun] = useState<PipelineHistoryRun | null>(null);
  const [revision, setRevision] = useState(0);
  const [definitionView, setDefinitionView] = useState<PipelineDefinitionsState>({ filter: "", selectedKey: null, collapsed: new Set() });
  const [historyFilter, setHistoryFilter] = useState("");
  const navigate = (next: Screen) => {
    onLockChange(next === "form" || next === "download");
    setScreen(next);
  };
  const pipelineTarget = pipeline ? { ...target, pipelineId: pipeline.id } : null;
  const runTarget = pipelineTarget && run ? { ...pipelineTarget, runId: run.id } : null;
  if (screen === "form" && pipelineTarget && pipeline) {
    return <PipelineRunForm target={pipelineTarget} name={pipeline.name} height={height} onCancel={() => navigate("definitions")} onQueued={() => { setRevision((n) => n + 1); navigate("runs"); }} />;
  }
  if (screen === "download" && runTarget) {
    return <PipelineDownload target={runTarget} onBack={() => navigate("timeline")} />;
  }
  if (screen === "timeline" && runTarget && run) {
    return <PipelineTimeline target={runTarget} run={run} height={height} active={active} onBack={() => navigate("runs")} onDownload={() => navigate("download")} onFocus={onFocus} onLockChange={onLockChange} />;
  }
  if (screen === "runs" && pipelineTarget && pipeline) {
    return <PipelineHistory key={`${pipeline.id}:${revision}`} target={pipelineTarget} name={pipeline.name} height={height} active={active} onBack={() => navigate("definitions")} onOpen={(value) => { setRun(value); navigate("timeline"); }} onFocus={onFocus} onLockChange={onLockChange} filter={historyFilter} setFilter={setHistoryFilter} />;
  }
  return <PipelineDefinitions target={target} height={height} active={active} view={definitionView} setView={setDefinitionView} onLockChange={onLockChange} onFocus={onFocus} onOpen={(value) => { if (pipeline?.id !== value.id) setHistoryFilter(""); setPipeline(value); navigate("runs"); }} onQueue={(value) => { if (pipeline?.id !== value.id) setHistoryFilter(""); setPipeline(value); navigate("form"); }} />;
};
