import React, { useMemo, useState } from "react";
import { Box, Text, useInput, type Key } from "ink";
import type { AppData } from "../../../domain/types";
import { isChord } from "../../hooks/keyboard/keys";
import { glyph, palette, truncate } from "../../theme";
import { ClickableBox } from "../ui/ClickableBox";
import { PROJECT_BROWSER_PANE_WIDTH } from "../../constants";

export type Project = { organizationUrl: string; organization: string; project: string };
const keyOf = (item: Project): string => `${item.organizationUrl}\n${item.project}`;

export const projectChoices = (data: AppData): Project[] =>
  data.organizations.flatMap((org) => {
    const names = new Set([...(org.projects ?? []), ...org.repositories.map((repo) => repo.project)]);
    return [...names].map((project) => ({ organizationUrl: org.organizationUrl, organization: org.name, project }));
  });

export type BrowserProps = {
  data: AppData;
  selectedOrgIndex: number;
  selectedProject?: string;
  height: number;
  onBack: () => void;
  onQuit: () => void;
};
export type ProjectWorkspaceProps = {
  target: Project;
  active: boolean;
  height: number;
  onLockChange: (locked: boolean) => void;
  onFocus: () => void;
};

export const ProjectBrowser: React.FC<BrowserProps & {
  exitKey: string;
  workLabel: string;
  renderWorkspace: (props: ProjectWorkspaceProps) => React.ReactNode;
}> = ({ data, selectedOrgIndex, selectedProject, height, onBack, onQuit, exitKey, workLabel, renderWorkspace }) => {
  const allProjects = useMemo(() => projectChoices(data), [data]);
  const [filter, setFilter] = useState("");
  const [filterRestore, setFilterRestore] = useState("");
  const [filtering, setFiltering] = useState(false);
  const projects = useMemo(() => {
    const terms = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return allProjects.filter((item) => {
      const text = `${item.organization}/${item.project} ${item.organizationUrl}`.toLowerCase();
      return terms.every((term) => text.includes(term));
    });
  }, [allProjects, filter]);
  const initialOrg = data.organizations[selectedOrgIndex]?.organizationUrl;
  const [selectedKey, setSelectedKey] = useState(() => {
    const initial = projects.find((p) => p.organizationUrl === initialOrg && p.project === selectedProject)
      ?? projects.find((p) => p.organizationUrl === initialOrg) ?? projects[0];
    return initial ? keyOf(initial) : "";
  });
  const [pane, setPane] = useState<"projects" | "work">("projects");
  const [filterWorkspaceKey, setFilterWorkspaceKey] = useState("");
  const [locked, setLocked] = useState(false);
  const index = Math.max(0, projects.findIndex((project) => keyOf(project) === selectedKey));
  const selected = projects[index];
  const workspaceProject = filtering ? allProjects.find((project) => keyOf(project) === filterWorkspaceKey) : selected;

  const editFilter = (input: string, key: Key): void => {
    if (key.escape) { setFilter(filterRestore); setFiltering(false); }
    else if (key.return) {
      setFilter(filter.trim());
      if (selected) setSelectedKey(keyOf(selected));
      setFiltering(false);
    } else if (key.backspace || key.delete) setFilter((value) => value.slice(0, -1));
    else if (!key.ctrl && !key.meta && input) setFilter((value) => value + input);
  };
  const navigateProjects = (input: string, key: Key): void => {
    let next = index;
    if (key.downArrow || input === "j") next = Math.min(index + 1, projects.length - 1);
    if (key.upArrow || input === "k") next = Math.max(index - 1, 0);
    if (key.rightArrow || key.return) { if (selected) setPane("work"); return; }
    if (input === "h" || key.leftArrow) {
      const current = projects[index]?.organizationUrl;
      const previous = projects.slice(0, index).reverse().find((p) => p.organizationUrl !== current);
      if (previous) next = projects.findIndex((p) => p.organizationUrl === previous.organizationUrl);
    }
    if (input === "l") {
      const current = projects[index]?.organizationUrl;
      const later = projects.findIndex((p, i) => i > index && p.organizationUrl !== current);
      if (later >= 0) next = later;
    }
    if (projects[next]) setSelectedKey(keyOf(projects[next]!));
  };
  useInput((input, key) => {
    if (isChord(input, key) || locked) return;
    if (filtering) { editFilter(input, key); return; }
    if (input === "/") {
      if (pane !== "projects") return;
      setFilterRestore(filter);
      setFilterWorkspaceKey(selected ? keyOf(selected) : "");
      setFiltering(true);
      return;
    }
    if (input === exitKey) { onBack(); return; }
    if (input === "q") { onQuit(); return; }
    if (key.tab) { if (pane === "work" || selected) setPane(pane === "projects" ? "work" : "projects"); return; }
    if (pane === "projects") navigateProjects(input, key);
  });

  const rows = Math.max(1, height - 5);
  const start = Math.max(0, Math.min(index - Math.floor(rows / 2), projects.length - rows));
  return (
    <>
      <Box width={PROJECT_BROWSER_PANE_WIDTH} flexDirection="column" borderStyle="round" borderColor={pane === "projects" ? palette.accent : palette.border} overflow="hidden">
        <Text color={palette.accent} bold>Organizations / projects</Text>
        <Text color={filtering ? palette.accent : palette.muted} wrap="truncate-start">
          Filter: {filter}{filtering ? "▌" : ""}
        </Text>
        {projects.length === 0 && <Text color={palette.muted}>{filter.trim() ? "No matching projects." : "No projects available."}</Text>}
        {projects.slice(start, start + rows).map((project, offset) => (
          <ClickableBox key={keyOf(project)} onClick={() => { if (!locked && !filtering) { setSelectedKey(keyOf(project)); setPane("projects"); } }}>
            <Text wrap="truncate-end" color={start + offset === index ? palette.accent : palette.text}>
              {start + offset === index ? glyph.pointer : " "} {truncate(`${project.organization} / ${project.project}`, 30)}
            </Text>
          </ClickableBox>
        ))}
        <Text color={palette.muted}>{filtering ? "Enter: apply  Esc: cancel" : `/: filter  Tab: ${workLabel}`}</Text>
      </Box>
      {workspaceProject && (
        <React.Fragment key={keyOf(workspaceProject)}>
          {renderWorkspace({
            target: workspaceProject, active: pane === "work" && !filtering, height,
            onLockChange: setLocked, onFocus: () => setPane("work"),
          })}
        </React.Fragment>
      )}
    </>
  );
};
