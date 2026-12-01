import type { PipelineDefinition, PipelineHistoryRun, PipelineTarget, RunTarget, StageTarget, TimelineRecord } from "./azurePipelines";
import type { PipelineParameter } from "./pipelineParameters";

const NESTED_PIPELINE_ID = 3;
const definitions: PipelineDefinition[] = [
  { id: 1, name: "Build and test", folder: "\\" },
  { id: 2, name: "Deploy", folder: "\\delivery" },
  { id: NESTED_PIPELINE_ID, name: "Integration tests", folder: "\\delivery\\ci" },
];
const runs = new Map<number, PipelineHistoryRun[]>([
  [1, [
    { id: 101, name: "20261130.1", state: "inProgress", createdDate: "2026-11-30T00:00:00Z" },
    { id: 100, name: "20261129.1", state: "completed", result: "succeeded", createdDate: "2026-11-29T00:00:00Z" },
  ]],
  [2, [{ id: 200, name: "20261128.1", state: "completed", result: "failed" }]],
  [NESTED_PIPELINE_ID, [{ id: 300, name: "integration-run", state: "completed", result: "succeeded" }]],
]);
const stageAttempts = new Map<number, number>();
const previousRecords = new Map<number, TimelineRecord[]>();

export const listPipelines = (): PipelineDefinition[] => definitions;
export const parameters = (_target: PipelineTarget, _branch: string): PipelineParameter[] => [
  { name: "configuration", displayName: "Configuration", type: "string", hasDefault: true, defaultValue: "Release", values: ["Debug", "Release"] },
  { name: "runTests", displayName: "Run tests", type: "boolean", hasDefault: true, defaultValue: true, values: [] },
];
export const listRuns = (target: PipelineTarget): PipelineHistoryRun[] => [...(runs.get(target.pipelineId) ?? [])];
export const run = (target: RunTarget): PipelineHistoryRun => {
  const value = listRuns(target).find((item) => item.id === target.runId);
  if (!value) throw new Error("Mock run not found.");
  return value;
};
export const timeline = (target: RunTarget): TimelineRecord[] => [
  { id: "stage", identifier: "Build", attempt: stageAttempts.get(target.runId) ?? 1, name: "Build", type: "Stage", state: run(target).state },
  { id: "job", parentId: "stage", name: "Build job", type: "Job", state: run(target).state },
  { id: "task", parentId: "job", name: "Run tests", type: "Task", state: run(target).state, log: { id: stageAttempts.get(target.runId) ?? 1 } },
  ...(previousRecords.get(target.runId) ?? []),
];
export const log = (id: number): string => `Mock log ${id}\nRunning tests...\nDone.\n`;
export const zip = (): Uint8Array => Uint8Array.fromBase64("UEsFBgAAAAAAAAAAAAAAAAAAAAAAAA==");
export const queue = (target: PipelineTarget): PipelineHistoryRun => {
  const value: PipelineHistoryRun = { id: Date.now(), name: "Mock run", state: "inProgress", createdDate: new Date().toISOString() };
  runs.set(target.pipelineId, [value, ...listRuns(target)]);
  return value;
};
export const cancel = (target: RunTarget): void => {
  const value = run(target);
  value.state = "completed";
  value.result = "canceled";
};
export const rerunStage = (target: StageTarget): void => {
  if (target.stageRefName !== "Build") throw new Error("Mock stage not found.");
  const value = run(target);
  if (value.state !== "completed") throw new Error("Mock stage is not completed.");
  const attempt = stageAttempts.get(target.runId) ?? 1;
  const snapshot = timeline(target).filter((record) => !record.isPreviousAttempt).map((record) => ({
    ...record, id: `attempt:${attempt}:${record.id}`,
    parentId: record.parentId ? `attempt:${attempt}:${record.parentId}` : undefined,
    isPreviousAttempt: true, attempt: record.attempt ?? attempt, result: value.result,
  }));
  previousRecords.set(target.runId, [...snapshot, ...(previousRecords.get(target.runId) ?? [])]);
  stageAttempts.set(target.runId, (stageAttempts.get(target.runId) ?? 1) + 1);
  value.state = "inProgress";
  delete value.result;
  delete value.finishedDate;
};
