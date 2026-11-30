import type { DefinedParameterInput, ParameterInput, VariableInput } from "./runForm";
import { stringListOptions, stringListSelection } from "./stringList";

export type Field =
  | { kind: "branch" | "addParameter" | "addVariable" | "submit" }
  | { kind: "definedParameter" | "parameterName" | "parameterType" | "parameterValue" | "removeParameter" | "variableName" | "variableValue" | "removeVariable"; index: number }
  | { kind: "stringListOption"; index: number; optionIndex: number };

export const runFields = (defined: DefinedParameterInput[], parameters: ParameterInput[], variables: VariableInput[]): Field[] => [
  { kind: "branch" },
  ...defined.flatMap((item, index): Field[] => [
    { kind: "definedParameter", index },
    ...(stringListOptions(item) ?? []).map((_, optionIndex): Field => ({ kind: "stringListOption", index, optionIndex })),
  ]),
  { kind: "addParameter" },
  ...parameters.flatMap((_, index): Field[] => [{ kind: "parameterName", index }, { kind: "parameterType", index }, { kind: "parameterValue", index }, { kind: "removeParameter", index }]),
  { kind: "addVariable" },
  ...variables.flatMap((_, index): Field[] => [{ kind: "variableName", index }, { kind: "variableValue", index }, { kind: "removeVariable", index }]),
  { kind: "submit" },
];

const supportsListNavigation = (field: Field, defined: DefinedParameterInput[]): boolean => {
  if (field.kind === "branch" || field.kind === "parameterName" || field.kind === "parameterValue" ||
    field.kind === "variableName" || field.kind === "variableValue") return false;
  if (field.kind !== "definedParameter") return true;
  const item = defined[field.index];
  return !!item && !!stringListOptions(item) && stringListSelection(item).kind !== "invalid";
};

export const nextListCursor = (input: string, field: Field, defined: DefinedParameterInput[], cursor: number, count: number): number | null => {
  if ((input !== "j" && input !== "k") || !supportsListNavigation(field, defined)) return null;
  return input === "j" ? Math.min(count - 1, cursor + 1) : Math.max(0, cursor - 1);
};

export const nextBranchSuggestion = (branch: string, all: string[], up: boolean): string | undefined => {
  const exact = all.indexOf(branch);
  if (exact < 0) return all.find((item) => item.toLowerCase().includes(branch.toLowerCase()));
  return all[(exact + (up ? all.length - 1 : 1)) % all.length];
};

const definedLabel = ({ definition, value, changed }: DefinedParameterInput): string => {
  let fallback = "<required>";
  if (definition.hasDefault) fallback = "<empty>";
  else if (definition.values.length) fallback = "<pipeline default>";
  const defaultLabel = !changed && (definition.hasDefault || definition.values.length) ? " [default]" : "";
  return `${definition.displayName} (${definition.type}): ${value || fallback}${defaultLabel}`;
};

const optionLabel = (item: DefinedParameterInput, optionIndex: number): string => {
  const option = stringListOptions(item)![optionIndex]!;
  const selection = stringListSelection(item);
  const mark = selection.kind === "selected" ? (selection.values.includes(option) ? "x" : " ") : "?";
  return `  [${mark}] ${option}`;
};

export const runFieldHint = (field: Field, defined: DefinedParameterInput[]): string => {
  if (field.kind !== "definedParameter" && field.kind !== "stringListOption") return "";
  const item = defined[field.index]!;
  if (stringListOptions(item)) {
    if (stringListSelection(item).kind === "invalid") return "Invalid list value; edit its JSON in the parameter field";
    if (field.kind === "stringListOption") return "Space/Enter toggles · j/k moves · ? default";
    return "Space/Enter opens options · Tab/↑↓/j/k to navigate";
  }
  if (item.definition.type === "stringList" && item.definition.values.length > 0) {
    return "Invalid list options: values must be strings; edit JSON";
  }
  return "Space cycles choices · Complex values use JSON";
};

export const fieldLabel = (field: Field, branch: string, parameters: ParameterInput[], variables: VariableInput[], defined: DefinedParameterInput[]): string => {
  switch (field.kind) {
    case "branch": return `Branch: ${branch || "<pipeline default>"}`;
    case "definedParameter": return definedLabel(defined[field.index]!);
    case "stringListOption": return optionLabel(defined[field.index]!, field.optionIndex);
    case "addParameter": return "+ Add parameter";
    case "addVariable": return "+ Add variable";
    case "submit": return "Run pipeline";
    case "parameterName": return `Parameter ${field.index + 1} name: ${parameters[field.index]!.name}`;
    case "parameterType": return `Parameter ${field.index + 1} type: ${parameters[field.index]!.kind} (space to change)`;
    case "parameterValue": return `Parameter ${field.index + 1} value: ${parameters[field.index]!.value}`;
    case "removeParameter": return `Remove parameter ${field.index + 1}`;
    case "variableName": return `Variable ${field.index + 1} name: ${variables[field.index]!.name}`;
    case "variableValue": return `Variable ${field.index + 1} value: ${variables[field.index]!.value}`;
    case "removeVariable": return `Remove variable ${field.index + 1}`;
  }
};
