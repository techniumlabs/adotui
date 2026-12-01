import React, { useState } from "react";
import { shortRefName } from "../../../data/azureRepositories";
import type { RepoRef } from "../../../data/refs";
import { BrowserListPane } from "../ui/BrowserListPane";
import type { RepositoryData } from "./repositoryDisplay";

export const RepositoryInfoPane: React.FC<{
  target: RepoRef;
  name: string;
  tab: "general" | "settings";
  data: RepositoryData | null;
  loading: boolean;
  error: string | null;
  active: boolean;
  height: number;
  onFocus: () => void;
  onBack: () => void;
  onReload: () => void;
}> = ({ target, name, tab, data, loading, error, active, height, onFocus, onBack, onReload }) => {
  const [selected, setSelected] = useState(0);
  const defaultBranch = data?.info.defaultBranch ? shortRefName(data.info.defaultBranch) : "none";
  const fields = data ? {
    general: [
      `Repository: ${data.info.name}`, `Project: ${target.project}`, `Organization: ${target.organizationUrl}`,
      `Repository ID: ${data.info.id}`, `Default branch: ${defaultBranch}`,
      `Branches: ${data.branches.length}`, `Tags: ${data.tags.length}`,
    ],
    settings: [
      `Default branch: ${defaultBranch}`, `Repository status: ${data.info.isDisabled ? "disabled" : "enabled"}`,
      `Locked branches: ${data.branches.filter((ref) => ref.isLocked).length}`,
      `Locked tags: ${data.tags.filter((ref) => ref.isLocked).length}`,
      "Settings are read-only.",
    ],
  }[tab] : [];
  return <BrowserListPane title={`${name} — ${tab === "general" ? "General" : "Settings"}`}
    rows={fields.map((label) => ({ key: label, label }))} selected={selected}
    height={height} active={active} loading={loading} error={error}
    hint="1 General · 2 Branch · 3 Tags · 4 Settings · R reload · Esc back"
    onSelect={setSelected} onFocus={onFocus} onOpen={() => {}}
    onKey={(input, key) => { if (key.escape) onBack(); else if (input === "R") onReload(); }} />;
};
