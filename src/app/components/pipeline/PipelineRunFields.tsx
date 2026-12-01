import React from "react";
import { Text } from "ink";
import { glyph, palette } from "../../theme";
import { ClickableBox } from "../ui/ClickableBox";
import type { DefinedParameterInput, ParameterInput, VariableInput } from "./runForm";
import { fieldLabel, type Field } from "./runFormFields";

export const PipelineRunFields: React.FC<{
  fields: Field[];
  cursor: number;
  capacity: number;
  branch: string;
  parameters: ParameterInput[];
  variables: VariableInput[];
  defined: DefinedParameterInput[];
  onSelect: (field: Field, index: number) => void;
}> = ({ fields, cursor, capacity: available, branch, parameters, variables, defined, onSelect }) => {
  const showMarkers = fields.length > available && available >= 3;
  const capacity = available - (showMarkers ? 2 : 0);
  const start = Math.max(0, Math.min(cursor - Math.floor(capacity / 2), fields.length - capacity));
  return <>
    {showMarkers && start > 0 && <Text color={palette.muted}>{glyph.up} {start} more</Text>}
    {fields.slice(start, start + capacity).map((field, offset) => (
      <ClickableBox key={`${field.kind}:${"index" in field ? field.index : ""}:${"optionIndex" in field ? field.optionIndex : ""}`}
        onClick={() => onSelect(field, start + offset)}>
        <Text color={start + offset === cursor ? palette.accent : palette.text} wrap="truncate-end">
          {start + offset === cursor ? glyph.pointer : " "} {fieldLabel(field, branch, parameters, variables, defined)}
        </Text>
      </ClickableBox>
    ))}
    {showMarkers && start + capacity < fields.length && <Text color={palette.muted}>{glyph.down} {fields.length - start - capacity} more</Text>}
  </>;
};
