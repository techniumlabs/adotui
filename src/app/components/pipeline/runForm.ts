import type { PipelineRunOptions } from "../../../data/azurePipelines";
import type { PipelineParameter } from "../../../data/pipelineParameters";

export type ParameterKind = "string" | "number" | "boolean" | "json";
export type ParameterInput = { name: string; kind: ParameterKind; value: string };
export type VariableInput = { name: string; value: string };
export type DefinedParameterInput = { definition: PipelineParameter; value: string; changed: boolean };
export const PARAMETER_KINDS: ParameterKind[] = ["string", "number", "boolean", "json"];

export const parameterText = (value: unknown): string => {
  if (typeof value === "string") return value;
  return JSON.stringify(value) ?? "";
};

export const definedParameterInput = (definition: PipelineParameter): DefinedParameterInput => ({
  definition,
  value: parameterText(definition.hasDefault ? definition.defaultValue : definition.type === "stringList" ? undefined : definition.values[0]),
  changed: false,
});

const parameterValue = (item: ParameterInput): unknown => {
  if (item.kind === "string") return item.value;
  if (item.kind === "number") {
    if (!item.value.trim() || !Number.isFinite(Number(item.value))) throw new Error(`Parameter "${item.name}" needs a number.`);
    return Number(item.value);
  }
  if (item.kind === "boolean") {
    if (item.value !== "true" && item.value !== "false") throw new Error(`Parameter "${item.name}" must be true or false.`);
    return item.value === "true";
  }
  try { return JSON.parse(item.value) as unknown; }
  catch { throw new Error(`Parameter "${item.name}" needs valid JSON.`); }
};

const checkedNames = (items: { name: string }[], label: string): void => {
  const names = new Set<string>();
  for (const item of items) {
    const name = item.name.trim();
    if (!name) throw new Error(`${label} name is required.`);
    if (names.has(name)) throw new Error(`Duplicate ${label.toLowerCase()} "${name}".`);
    names.add(name);
  }
};

export const buildRunOptions = (
  branch: string, parameters: ParameterInput[], variables: VariableInput[], defined: DefinedParameterInput[] = [],
): PipelineRunOptions => {
  checkedNames([...parameters, ...defined.map(({ definition }) => ({ name: definition.name }))], "Parameter");
  checkedNames(variables, "Variable");
  const overrides = defined.flatMap(({ definition, value, changed }) => {
    if (!changed) {
      if (!definition.hasDefault && definition.values.length === 0) throw new Error(`Parameter "${definition.name}" requires a value.`);
      return [];
    }
    let kind: ParameterKind = "json";
    if (definition.type === "string" || definition.type === "number" || definition.type === "boolean") kind = definition.type;
    const parsed = parameterValue({ name: definition.name, kind, value });
    if (definition.type === "stringList" && (!Array.isArray(parsed) || parsed.some((item: unknown) => typeof item !== "string"))) {
      throw new Error(`Parameter "${definition.name}" needs a JSON array of strings.`);
    }
    if (definition.values.length && definition.type !== "stringList" &&
      !definition.values.some((option) => JSON.stringify(option) === JSON.stringify(parsed))) {
      throw new Error(`Parameter "${definition.name}" must be one of its allowed values.`);
    }
    if (definition.type === "stringList" && Array.isArray(parsed) && definition.values.length &&
      parsed.some((option: unknown) => !definition.values.includes(option))) {
      throw new Error(`Parameter "${definition.name}" contains a value that is not allowed.`);
    }
    return [[definition.name, parsed]];
  });
  return {
    ...(branch.trim() ? { branch: branch.trim() } : {}),
    templateParameters: Object.fromEntries([...overrides, ...parameters.map((item) => [item.name.trim(), parameterValue(item)])]),
    variables: Object.fromEntries(variables.map((item) => [item.name.trim(), { value: item.value }])),
  };
};
