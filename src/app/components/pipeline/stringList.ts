import type { DefinedParameterInput } from "./runForm";

type Selection =
  | { kind: "default" }
  | { kind: "invalid" }
  | { kind: "selected"; values: string[] };

export const stringListOptions = (item: DefinedParameterInput): string[] | null => {
  const { type, values } = item.definition;
  return type === "stringList" && values.length > 0 && values.every((value) => typeof value === "string")
    ? values.filter((value): value is string => typeof value === "string")
    : null;
};

export const stringListSelection = (item: DefinedParameterInput): Selection => {
  if (!item.changed && !item.definition.hasDefault) return { kind: "default" };
  try {
    const parsed: unknown = JSON.parse(item.value);
    if (Array.isArray(parsed) && parsed.every((value: unknown) => typeof value === "string")) {
      return { kind: "selected", values: parsed };
    }
  } catch {
    return { kind: "invalid" };
  }
  return { kind: "invalid" };
};

export const toggleStringListOption = (item: DefinedParameterInput, option: string): string => {
  const selection = stringListSelection(item);
  if (selection.kind === "invalid") throw new Error(`Parameter "${item.definition.name}" needs a JSON array of strings.`);
  const values = selection.kind === "selected" ? selection.values : [];
  return JSON.stringify(values.includes(option) ? values.filter((value) => value !== option) : [...values, option]);
};
