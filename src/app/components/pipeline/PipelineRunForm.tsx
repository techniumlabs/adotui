import React, { useRef, useState } from "react";
import { Box, Text, useInput, type Key } from "ink";
import { pipelineBranches, queuePipeline, type PipelineRunOptions, type PipelineTarget } from "../../../data/azurePipelines";
import { usePipelineResource } from "../../hooks/usePipelineResource";
import { isChord } from "../../hooks/keyboard/keys";
import { palette } from "../../theme";
import { buildRunOptions, parameterText, PARAMETER_KINDS, type DefinedParameterInput, type ParameterInput, type VariableInput } from "./runForm";
import { usePipelineParameters } from "./usePipelineParameters";
import { stringListOptions, stringListSelection, toggleStringListOption } from "./stringList";
import { nextBranchSuggestion, nextListCursor, runFields, runFieldHint, type Field } from "./runFormFields";
import { PipelineRunFields } from "./PipelineRunFields";

const nextParameterChoice = (item: DefinedParameterInput): string | null => {
  if (item.definition.type === "stringList") return null;
  const choices = item.definition.values.length ? item.definition.values.map(parameterText)
    : item.definition.type === "boolean" ? ["true", "false"] : [];
  return choices.length ? choices[(choices.indexOf(item.value) + 1) % choices.length]! : null;
};

export const PipelineRunForm: React.FC<{
  target: PipelineTarget;
  name: string;
  height: number;
  onCancel: () => void;
  onQueued: () => void;
}> = ({ target, name, height, onCancel, onQueued }) => {
  const suggestions = usePipelineResource(() => pipelineBranches(target));
  const [branch, setBranch] = useState("");
  const defined = usePipelineParameters(target, branch);
  const [parameters, setParameters] = useState<ParameterInput[]>([]);
  const [variables, setVariables] = useState<VariableInput[]>([]);
  const [cursor, setCursor] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<PipelineRunOptions | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const fields: Field[] = defined.loading ? [{ kind: "branch" }] : runFields(defined.data ?? [], parameters, variables);
  const current = fields[Math.min(cursor, fields.length - 1)]!;

  const edit = (value: string): void => {
    if (current.kind === "branch") setBranch(value);
    if (current.kind === "definedParameter") defined.setValue(current.index, value);
    if (current.kind === "parameterName" || current.kind === "parameterValue") {
      const property = current.kind === "parameterName" ? "name" : "value";
      setParameters((items) => items.map((item, index) => index === current.index ? { ...item, [property]: value } : item));
    }
    if (current.kind === "variableName" || current.kind === "variableValue") {
      const property = current.kind === "variableName" ? "name" : "value";
      setVariables((items) => items.map((item, index) => index === current.index ? { ...item, [property]: value } : item));
    }
  };
  const currentValue = (): string => {
    if (current.kind === "branch") return branch;
    if (current.kind === "definedParameter") return defined.data?.[current.index]?.value ?? "";
    if (current.kind === "parameterName") return parameters[current.index]?.name ?? "";
    if (current.kind === "parameterValue") return parameters[current.index]?.value ?? "";
    if (current.kind === "variableName") return variables[current.index]?.name ?? "";
    if (current.kind === "variableValue") return variables[current.index]?.value ?? "";
    return "";
  };
  const submit = () => {
    if (defined.loading) { setError("Wait for pipeline parameters to load."); return; }
    try { setConfirmation(buildRunOptions(branch, parameters, variables, defined.data ?? [])); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  };
  const send = (options: PipelineRunOptions) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    void queuePipeline(target, options).then(onQueued).catch((cause: unknown) => {
      setConfirmation(null);
      setError(`${cause instanceof Error ? cause.message : String(cause)} Check run history before retrying.`);
    }).finally(() => { busyRef.current = false; setBusy(false); });
  };
  const navigate = (input: string, key: Key): boolean => {
    if (confirmation) {
      if (input === "y" || input === "Y") send(confirmation);
      else if (input === "n" || key.escape) setConfirmation(null);
      return true;
    }
    if (key.escape) { onCancel(); return true; }
    if (key.tab) { setCursor((cursor + (key.shift ? fields.length - 1 : 1)) % fields.length); return true; }
    const nextCursor = nextListCursor(input, current, defined.data ?? [], cursor, fields.length);
    if (nextCursor !== null) { setCursor(nextCursor); return true; }
    if (current.kind === "branch" && (key.upArrow || key.downArrow)) {
      const next = nextBranchSuggestion(branch, suggestions.data ?? [], key.upArrow);
      if (next) setBranch(next);
      return true;
    }
    if (key.upArrow) { setCursor(Math.max(0, cursor - 1)); return true; }
    if (key.downArrow) { setCursor(Math.min(fields.length - 1, cursor + 1)); return true; }
    return false;
  };
  const editChoice = (input: string): boolean => {
    if (current.kind === "definedParameter" && input === " ") {
      const item = defined.data?.[current.index];
      const next = item ? nextParameterChoice(item) : null;
      if (next !== null) { defined.setValue(current.index, next); return true; }
    }
    return false;
  };
  const toggleOption = (field: Extract<Field, { kind: "stringListOption" }>): void => {
    const item = defined.data?.[field.index];
    const option = item && stringListOptions(item)?.[field.optionIndex];
    if (!item || option === undefined) return;
    try { defined.setValue(field.index, toggleStringListOption(item, option)); setError(null); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
  };
  const editList = (input: string, key: Key): boolean => {
    if (current.kind === "stringListOption" && (input === " " || key.return)) { toggleOption(current); return true; }
    if (current.kind !== "definedParameter") return false;
    const item = defined.data?.[current.index];
    if (!item || !stringListOptions(item) || stringListSelection(item).kind === "invalid") return false;
    if (input === " " || key.return) {
      setCursor(cursor + 1);
    }
    return true;
  };
  const cycleType = (input: string): boolean => {
    if (input !== " " || current.kind !== "parameterType") return false;
    setParameters((items) => items.map((item, index) => index === current.index
      ? { ...item, kind: PARAMETER_KINDS[(PARAMETER_KINDS.indexOf(item.kind) + 1) % PARAMETER_KINDS.length]! } : item));
    return true;
  };
  const editAction = (input: string, key: Key): void => {
    if (editList(input, key)) return;
    if (editChoice(input)) return;
    if (key.return && current.kind === "addParameter") {
      setParameters([...parameters, { name: "", kind: "string", value: "" }]); setCursor(cursor + 1); return;
    }
    if (key.return && current.kind === "addVariable") {
      setVariables([...variables, { name: "", value: "" }]); setCursor(cursor + 1); return;
    }
    if (key.return && current.kind === "submit") { submit(); return; }
    if (key.return && current.kind === "removeParameter") {
      setParameters(parameters.filter((_, index) => index !== current.index)); setCursor(Math.max(0, cursor - 1)); return;
    }
    if (key.return && current.kind === "removeVariable") {
      setVariables(variables.filter((_, index) => index !== current.index)); setCursor(Math.max(0, cursor - 1)); return;
    }
    if (cycleType(input)) return;
    if ((key.backspace || key.delete) && ("index" in current || current.kind === "branch")) edit(currentValue().slice(0, -1));
    else if (input && current.kind !== "parameterType") edit(currentValue() + input);
  };
  useInput((input, key) => {
    if (isChord(input, key) || busyRef.current) return;
    if (!navigate(input, key)) editAction(input, key);
  });
  const branchHint = current.kind === "branch" && (suggestions.data?.length ?? 0) > 0;
  const listHint = current.kind === "stringListOption" || current.kind === "definedParameter";
  const extraLines = [suggestions.error, defined.loading || defined.error, branchHint, listHint, error, confirmation].filter(Boolean).length;
  const available = Math.max(1, height - 6 - extraLines);
  return (
    <Box flexGrow={1} marginLeft={1} borderStyle="round" borderColor={palette.accent} flexDirection="column" paddingX={1} overflow="hidden">
      <Text bold color={palette.accent}>Run {name}</Text>
      <PipelineRunFields fields={fields} cursor={cursor} capacity={available} branch={branch}
        parameters={parameters} variables={variables} defined={defined.data ?? []} onSelect={(field, index) => {
          if (confirmation || busyRef.current) return;
          setCursor(index);
          if (field.kind === "stringListOption") toggleOption(field);
        }} />
      {suggestions.error && <Text color={palette.warn} wrap="truncate-end">Branch suggestions unavailable: {suggestions.error}. Enter a branch manually.</Text>}
      {defined.loading && <Text color={palette.muted} wrap="truncate-end">Loading parameters for branch…</Text>}
      {defined.error && <Text color={palette.warn} wrap="truncate-end">Parameters unavailable: {defined.error} Add them manually if needed.</Text>}
      {branchHint && <Text color={palette.muted} wrap="truncate-end">↑/↓ choose branch; changing it reloads parameters</Text>}
      {listHint && <Text color={palette.muted} wrap="truncate-end">
        {runFieldHint(current, defined.data ?? [])}
      </Text>}
      {error && <Text color={palette.danger} wrap="truncate-end">{error}</Text>}
      {confirmation && <Text color={palette.warn}>Run {name}? y/n {busy ? "(submitting…)" : ""}</Text>}
      <Text color={palette.muted} wrap="truncate-end">Tab / ↑↓ fields · Enter add/run · Esc back · Non-secret variables only</Text>
    </Box>
  );
};
