/** Project-level YAML pipeline operations. Failures are propagated to the view. */
import { adoGet, adoGetBytes, adoGetPage, adoGetText, adoPatch, adoPost, seg, type AdoList } from "./adoFetch";
import { listBranches } from "./azureDiscovery";
import { PROJECT_FETCH_CONCURRENCY, ZIP_SIGNATURE_FIRST_BYTE, ZIP_SIGNATURE_SECOND_BYTE } from "./constants";
import { mapWithConcurrency } from "./azureLoad";

export type ProjectTarget = { organizationUrl: string; project: string };
export type PipelineTarget = ProjectTarget & { pipelineId: number };
export type RunTarget = PipelineTarget & { runId: number };

export type PipelineDefinition = { id: number; name: string; folder: string };
export type PipelineHistoryRun = {
  id: number;
  name: string;
  state: string;
  result?: string;
  createdDate?: string;
  finishedDate?: string;
  url?: string;
};
export type TimelineRecord = {
  id: string;
  parentId?: string | null;
  name: string;
  type: string;
  order?: number;
  state?: string;
  result?: string;
  startTime?: string;
  finishTime?: string;
  log?: { id: number } | null;
  details?: { id?: string } | null;
  issues?: { type?: string; message?: string }[];
};
export type PipelineRunOptions = {
  branch?: string;
  templateParameters: Record<string, unknown>;
  variables: Record<string, { value: string }>;
};

type RawPipeline = PipelineDefinition & { configuration?: { type?: string } };
const hasKnownConfiguration = (pipeline: RawPipeline): boolean => {
  const type = pipeline.configuration?.type?.toLowerCase();
  return !!type && type !== "unknown";
};
const projectPath = (target: ProjectTarget): string => `${seg(target.project)}/_apis`;
const pipelinePath = (target: PipelineTarget): string => `${projectPath(target)}/pipelines/${target.pipelineId}`;
const buildPath = (target: RunTarget): string => `${projectPath(target)}/build/builds/${target.runId}`;

export const listYamlPipelines = async (target: ProjectTarget): Promise<PipelineDefinition[]> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockPipelines")).listPipelines();
  const found: PipelineDefinition[] = [];
  const seenTokens = new Set<string>();
  let token: string | undefined;
  do {
    const page = await adoGetPage<AdoList<RawPipeline>>(target.organizationUrl, `${projectPath(target)}/pipelines`, {
      query: { continuationToken: token },
    });
    if (!Array.isArray(page.data.value)) throw new Error("Pipeline list response is missing its value array.");
    const definitions = await mapWithConcurrency(page.data.value, PROJECT_FETCH_CONCURRENCY, async (pipeline) =>
      hasKnownConfiguration(pipeline) ? pipeline : await adoGet<RawPipeline>(
        target.organizationUrl, `${projectPath(target)}/pipelines/${pipeline.id}`,
      ),
    );
    for (const full of definitions) {
      if (full.configuration?.type?.toLowerCase() === "yaml") found.push(full);
      else if (!hasKnownConfiguration(full)) throw new Error(`Pipeline ${full.name} has no known configuration type.`);
    }
    token = page.continuationToken ?? undefined;
    if (token && seenTokens.has(token)) throw new Error("Pipeline pagination returned a repeated continuation token.");
    if (token) seenTokens.add(token);
  } while (token);
  return found;
};

export const listPipelineHistory = async (target: PipelineTarget): Promise<PipelineHistoryRun[]> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockPipelines")).listRuns(target);
  const result = await adoGet<AdoList<PipelineHistoryRun>>(target.organizationUrl, `${pipelinePath(target)}/runs`);
  if (!Array.isArray(result.value)) throw new Error("Pipeline run response is missing its value array.");
  return result.value;
};

export const getRunTimeline = async (target: RunTarget): Promise<TimelineRecord[]> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockPipelines")).timeline(target);
  const records: TimelineRecord[] = [];
  const queue: { id?: string; parentId?: string }[] = [{}];
  const seen = new Set<string>();
  while (queue.length) {
    const item = queue.shift()!;
    if (item.id && seen.has(item.id)) continue;
    if (item.id) seen.add(item.id);
    const suffix = item.id ? `/${seg(item.id)}` : "";
    const result = await adoGet<{ id?: string; records?: TimelineRecord[] }>(target.organizationUrl, `${buildPath(target)}/timeline${suffix}`);
    if (!Array.isArray(result.records)) throw new Error("Run timeline response is missing its records.");
    if (result.id) seen.add(result.id);
    for (const record of result.records) {
      records.push(item.parentId && !record.parentId ? { ...record, parentId: item.parentId } : record);
      if (record.details?.id && !seen.has(record.details.id)) queue.push({ id: record.details.id, parentId: record.id });
    }
  }
  return records;
};

export const getPipelineRun = async (target: RunTarget): Promise<PipelineHistoryRun> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockPipelines")).run(target);
  return adoGet(target.organizationUrl, `${pipelinePath(target)}/runs/${target.runId}`);
};

export const getRunLog = async (target: RunTarget, logId: number): Promise<string> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockPipelines")).log(logId);
  return adoGetText(target.organizationUrl, `${buildPath(target)}/logs/${logId}`);
};

export const getRunLogsZip = async (target: RunTarget): Promise<Uint8Array> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockPipelines")).zip();
  const bytes = await adoGetBytes(target.organizationUrl, `${buildPath(target)}/logs`);
  if (bytes[0] !== ZIP_SIGNATURE_FIRST_BYTE || bytes[1] !== ZIP_SIGNATURE_SECOND_BYTE) throw new Error("Azure DevOps did not return a ZIP archive.");
  return bytes;
};

export const pipelineBranches = async (target: PipelineTarget): Promise<string[]> => {
  if (process.env.ADOTUI_MOCK) return ["main", "develop", "feature/example"];
  const definition = await adoGet<{ repository?: { id?: string; type?: string } }>(
    target.organizationUrl, `${projectPath(target)}/build/definitions/${target.pipelineId}`,
  );
  const repository = definition.repository;
  if (repository?.type?.toLowerCase() !== "tfsgit" || !repository.id) return [];
  return (await listBranches({ organizationUrl: target.organizationUrl, project: target.project, repositoryId: repository.id })).branches;
};

export const queuePipeline = async (target: PipelineTarget, options: PipelineRunOptions): Promise<PipelineHistoryRun> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockPipelines")).queue(target);
  return adoPost(target.organizationUrl, `${pipelinePath(target)}/runs`, {
    ...(options.branch ? { resources: { repositories: { self: { refName: options.branch.startsWith("refs/") ? options.branch : `refs/heads/${options.branch}` } } } } : {}),
    templateParameters: options.templateParameters,
    variables: options.variables,
  });
};

export const cancelPipelineRun = async (target: RunTarget): Promise<unknown> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockPipelines")).cancel(target);
  return adoPatch(target.organizationUrl, buildPath(target), { status: "cancelling" });
};
