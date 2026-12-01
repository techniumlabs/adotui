import type { GitReference, GitRefKind, RepositoryInfo } from "../../../domain/types";
import { shortRefName } from "../../../data/azureRepositories";
import { glyph, palette } from "../../theme";
import type { ListRow } from "../ui/BrowserListPane";
import { matchesPipelineFilter } from "../pipeline/pipelineFilter";

export type RepositoryData = { info: RepositoryInfo; branches: GitReference[]; tags: GitReference[] };
export const repositoryRefView = (data: RepositoryData | null, kind: GitRefKind, filter: string, selectedName: string | null) => {
  const allRefs = [...(data?.branches ?? []), ...(data?.tags ?? [])];
  const refs = kind === "branch" ? data?.branches ?? [] : data?.tags ?? [];
  const rows = refs.filter((ref) => matchesPipelineFilter(`${shortRefName(ref.name)} ${ref.objectId}`, filter));
  const index = Math.max(0, rows.findIndex((ref) => ref.name === selectedName));
  const selected = rows[index];
  return {
    allRefs, rows, index, selected, defaultBranch: data?.info.defaultBranch,
    source: selected?.name ?? data?.info.defaultBranch ?? "",
    details: selected ? [{ text: selected.name }, { text: `Commit: ${selected.peeledObjectId || selected.objectId}` }] : [],
  };
};
export const repositoryRefRow = (ref: GitReference, defaultBranch: string | undefined): ListRow => ({
  key: ref.name, cells: [
    { text: `${shortRefName(ref.name)}${ref.name === defaultBranch ? ` ${glyph.check} default` : ""}${ref.isLocked ? " [locked]" : ""}`,
      color: ref.name === defaultBranch ? palette.ok : undefined },
    { text: (ref.peeledObjectId || ref.objectId).slice(0, 12), width: 13, color: palette.muted },
  ],
});
