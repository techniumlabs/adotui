import React from "react";
import { Box, Text, useInput } from "ink";
import { isChord } from "../../hooks/keyboard/keys";
import { palette } from "../../theme";
import { ClickableBox } from "../ui/ClickableBox";

export type RepositoryTab = "general" | "branch" | "tag" | "settings";
const TABS: { id: RepositoryTab; label: string; key: string; alias?: string }[] = [
  { id: "general", label: "General", key: "1" },
  { id: "branch", label: "Branch", key: "2", alias: "b" },
  { id: "tag", label: "Tags", key: "3", alias: "t" },
  { id: "settings", label: "Settings", key: "4" },
];

export const RepositoryTabs: React.FC<{
  selected: RepositoryTab;
  active: boolean;
  locked: boolean;
  onSelect: (tab: RepositoryTab) => void;
}> = ({ selected, active, locked, onSelect }) => {
  useInput((input, key) => {
    if (isChord(input, key)) return;
    const tab = TABS.find((tab) => tab.key === input || tab.alias === input);
    if (tab) onSelect(tab.id);
  }, { isActive: active && !locked });
  return <Box marginLeft={1} flexShrink={0} flexWrap="wrap">
    {TABS.map((tab) => <ClickableBox key={tab.id} marginRight={1} onClick={() => { if (!locked) onSelect(tab.id); }}>
      <Text bold={selected === tab.id} underline={selected === tab.id} color={selected === tab.id ? palette.accent : palette.muted}>
        {tab.key} {tab.label}
      </Text>
    </ClickableBox>)}
  </Box>;
};
