import React, { useState } from "react";
import { listBrowserRepositories, shortRefName } from "../../../data/azureRepositories";
import type { RepositoryInfo } from "../../../domain/types";
import { usePipelineResource } from "../../hooks/usePipelineResource";
import { palette } from "../../theme";
import { BrowserListPane } from "../ui/BrowserListPane";
import type { ProjectWorkspaceProps } from "../ui/ProjectBrowser";
import { matchesPipelineFilter } from "../pipeline/pipelineFilter";
import { usePipelineFilter } from "../pipeline/usePipelineFilter";
import { RepositoryRefs } from "./RepositoryRefs";

export const RepositoryWorkspace: React.FC<ProjectWorkspaceProps> = ({ target, active, height, onFocus, onLockChange }) => {
  const { data, loading, error, reload } = usePipelineResource(() => listBrowserRepositories(target));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [opened, setOpened] = useState<RepositoryInfo | null>(null);
  const [filter, setFilter] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const search = usePipelineFilter({ active: active && !opened, value: filter, setValue: setFilter, onLockChange });
  const rows = (data ?? []).filter((repo) => matchesPipelineFilter(repo.name, filter));
  const index = Math.max(0, rows.findIndex((repo) => repo.id === selectedId));
  const selected = rows[index];
  if (opened) return <RepositoryRefs key={opened.id} target={{ ...target, repositoryId: opened.id }}
    name={opened.name} active={active} height={height} onFocus={onFocus} onLockChange={onLockChange} onBack={() => setOpened(null)} />;
  return <BrowserListPane title={`Repositories — ${target.project}`} active={active} height={height}
    loading={loading} error={error} selected={index}
    header={[{ text: "REPOSITORY" }]}
    rows={rows.map((repo) => ({ key: repo.id, cells: [
      { text: `${repo.name}${repo.isDisabled ? " [disabled]" : ""}`, color: repo.isDisabled ? palette.muted : undefined },
    ] }))}
    details={selected ? [{ text: `Default branch: ${selected.defaultBranch ? shortRefName(selected.defaultBranch) : "none"}` }] : []}
    filterLabel={`Filter: ${filter}${search.editing ? "▌" : ""}`} filterActive={search.editing}
    inputEnabled={!search.editing} emptyMessage={filter.trim() ? "No matching repositories." : "No repositories found."}
    hint={search.editing ? "Enter apply · Esc cancel" : notice ?? "Enter repository details · / search · R reload"}
    onSelect={(next) => setSelectedId(rows[next]?.id ?? null)} onFocus={onFocus}
    onOpen={() => {
      if (selected?.isDisabled) setNotice("This repository is disabled in Azure DevOps.");
      else if (selected) { setSelectedId(selected.id); setOpened(selected); }
    }}
    onKey={(input) => { if (input === "/") search.open(); else if (input === "R") reload(); }} />;
};
