import React, { useState } from "react";
import { Box } from "ink";
import { getBrowserRepository, listRepositoryRefs } from "../../../data/azureRepositories";
import type { RepoRef } from "../../../data/refs";
import { usePipelineResource } from "../../hooks/usePipelineResource";
import { BrowserListPane } from "../ui/BrowserListPane";
import { usePipelineFilter } from "../pipeline/usePipelineFilter";
import { CreateRefForm } from "./CreateRefForm";
import { useRefDelete } from "./useRefDelete";
import { repositoryRefRow, repositoryRefView } from "./repositoryDisplay";
import { RepositoryTabs, type RepositoryTab } from "./RepositoryTabs";
import { RepositoryInfoPane } from "./RepositoryInfoPane";

export const RepositoryRefs: React.FC<{
  target: RepoRef;
  name: string;
  active: boolean;
  height: number;
  onBack: () => void;
  onFocus: () => void;
  onLockChange: (locked: boolean) => void;
}> = ({ target, name, active, height, onBack, onFocus, onLockChange }) => {
  const { data, loading, error, reload } = usePipelineResource(async () => {
    const [info, branches, tags] = await Promise.all([
      getBrowserRepository(target), listRepositoryRefs(target, "branch"), listRepositoryRefs(target, "tag"),
    ]);
    return { info, branches, tags };
  });
  const [tab, setTab] = useState<RepositoryTab>("general");
  const kind = tab === "tag" ? "tag" : "branch";
  const showingRefs = tab === "branch" || tab === "tag";
  const [selectedName, setSelectedName] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [creating, setCreating] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const refsActive = active && showingRefs && !creating;
  const search = usePipelineFilter({ active: refsActive, value: filter, setValue: setFilter, onLockChange });
  const view = repositoryRefView(data, kind, filter, selectedName);
  const deletion = useRefDelete({ target, active: refsActive, defaultBranch: view.defaultBranch,
    onLockChange, onDeleted: () => { setNotice("Ref deleted."); reload(); } });
  const changeTab = (next: RepositoryTab) => {
    onFocus(); setTab(next); setFilter(""); setSelectedName(null); setNotice(null); deletion.clearError();
  };
  return <Box flexGrow={1} flexDirection="column" minWidth={0}>
    <RepositoryTabs selected={tab} active={active} locked={creating || search.editing || deletion.pending} onSelect={changeTab} />
    {creating ? <CreateRefForm target={target} kind={kind} refs={view.allRefs}
    initialSource={view.source}
    onCancel={() => { setCreating(false); onLockChange(false); }}
    onCreated={(created) => {
      setCreating(false); onLockChange(false); setFilter(""); setSelectedName(created); setNotice(`Created ${created}.`); reload();
    }} /> : tab === "general" || tab === "settings" ? <RepositoryInfoPane key={tab}
      target={target} name={name} tab={tab} data={data} loading={loading} error={error}
      active={active} height={height - 2} onFocus={onFocus} onBack={onBack} onReload={reload} /> :
    <BrowserListPane title={`${name} — ${kind === "branch" ? "BRANCHES" : "TAGS"} (${view.rows.length})`}
    height={height - 2} active={active} loading={loading} error={deletion.error ?? error} selected={view.index}
    header={[{ text: kind === "branch" ? "BRANCH" : "TAG" }, { text: "COMMIT", width: 13 }]}
    rows={view.rows.map((ref) => repositoryRefRow(ref, view.defaultBranch))}
    details={view.details}
    filterLabel={`Filter: ${filter}${search.editing ? "▌" : ""}`} filterActive={search.editing}
    inputEnabled={!search.editing && !deletion.pending} emptyMessage={filter.trim() ? "No matching refs." : `No ${kind === "branch" ? "branches" : "tags"} found.`}
    hint={deletion.hint ?? (search.editing ? "Enter apply · Esc cancel" : notice ?? "b branches · t tags · n create · d delete · / search · R reload · Esc back")}
    onSelect={(next) => setSelectedName(view.rows[next]?.name ?? null)} onFocus={onFocus}
    onOpen={() => { if (view.selected) setNotice(`${view.selected.name} → ${view.selected.peeledObjectId || view.selected.objectId}`); }}
    onKey={(input, key) => {
      if (key.escape) onBack();
      else if (input === "/") search.open();
      else if (input === "R") reload();
      else if (key.leftArrow) changeTab("branch");
      else if (key.rightArrow) changeTab("tag");
      else if (input === "d") deletion.request(view.selected);
      else if (input === "n") {
        if (!data || loading || error) { setNotice("Reload repository refs successfully before creating."); return; }
        deletion.clearError(); setCreating(true); onLockChange(true);
      }
    }} />}
  </Box>;
};
