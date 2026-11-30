import { parseDocument } from "yaml";
import { adoGet, adoGetText, seg } from "./adoFetch";
import type { PipelineTarget } from "./azurePipelines";

export type PipelineParameter = {
  name: string;
  displayName: string;
  type: string;
  hasDefault: boolean;
  defaultValue: unknown;
  values: unknown[];
};

type BuildDefinition = {
  process?: { yamlFilename?: string };
  repository?: {
    id?: string;
    type?: string;
    defaultBranch?: string;
    properties?: { connectedServiceId?: string };
  };
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const parsePipelineParameters = (source: string): PipelineParameter[] => {
  const document = parseDocument(source);
  if (document.errors.length) throw document.errors[0];
  if (document.warnings.length) throw document.warnings[0];
  const yaml: unknown = document.toJS();
  if (!isRecord(yaml)) throw new Error("Pipeline YAML must be a mapping.");
  if (yaml.parameters === undefined) return [];
  if (!Array.isArray(yaml.parameters)) throw new Error("Pipeline parameters must be a list.");
  const names = new Set<string>();
  return yaml.parameters.map((item: unknown) => {
    if (!isRecord(item) || typeof item.name !== "string" || !item.name.trim()) {
      throw new Error("Pipeline contains a parameter without a name.");
    }
    if (names.has(item.name)) throw new Error(`Duplicate pipeline parameter "${item.name}".`);
    names.add(item.name);
    if (item.type !== undefined && typeof item.type !== "string") throw new Error(`Invalid type for parameter "${item.name}".`);
    if (item.values !== undefined && !Array.isArray(item.values)) throw new Error(`Invalid values for parameter "${item.name}".`);
    return {
      name: item.name,
      displayName: typeof item.displayName === "string" ? item.displayName : item.name,
      type: typeof item.type === "string" ? item.type : "string",
      hasDefault: Object.hasOwn(item, "default"),
      defaultValue: item.default,
      values: Array.isArray(item.values) ? item.values : [],
    };
  });
};

export const loadPipelineParameters = async (target: PipelineTarget, branch: string): Promise<PipelineParameter[]> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockPipelines")).parameters(target, branch);
  const definition = await adoGet<BuildDefinition>(
    target.organizationUrl, `${seg(target.project)}/_apis/build/definitions/${target.pipelineId}`,
  );
  const repo = definition.repository;
  const path = definition.process?.yamlFilename;
  if (!repo?.id || !repo.type || !path) throw new Error("Pipeline definition does not identify its YAML repository and path.");
  const ref = branch.trim() || repo.defaultBranch;
  if (!ref) throw new Error("Pipeline definition does not identify its default branch.");
  const branchName = ref.replace(/^refs\/heads\//, "");
  const source = repo.type.toLowerCase() === "tfsgit"
    ? await adoGetText(target.organizationUrl, `_apis/git/repositories/${seg(repo.id)}/items`, {
      query: { path, "versionDescriptor.version": branchName, "versionDescriptor.versionType": "branch" },
    })
    : await adoGetText(target.organizationUrl, `${seg(target.project)}/_apis/sourceProviders/${seg(repo.type)}/filecontents`, {
      query: { path, repository: repo.id, commitOrBranch: ref, serviceEndpointId: repo.properties?.connectedServiceId },
    });
  return parsePipelineParameters(source);
};
