import type { PipelineDefinition } from "../../../data/azurePipelines";

type Folder = {
  name: string;
  path: string;
  folders: Map<string, Folder>;
  pipelines: PipelineDefinition[];
  count: number;
};

export type PipelineTreeRow =
  | { kind: "folder"; key: string; name: string; path: string; depth: number; count: number }
  | { kind: "pipeline"; key: string; pipeline: PipelineDefinition; depth: number };

const folderParts = (folder: string): string[] => folder.split(/[\\/]+/).filter(Boolean);

/** Builds only matching branches, retaining every ancestor of a matching pipeline. */
export const pipelineTreeRows = (
  pipelines: PipelineDefinition[],
  filter: string,
  collapsed: ReadonlySet<string>,
): PipelineTreeRow[] => {
  const root: Folder = { name: "", path: "", folders: new Map(), pipelines: [], count: 0 };
  const terms = filter.trim().toLowerCase().replace(/\\/g, "/").split(/\s+/).filter(Boolean);
  for (const pipeline of pipelines) {
    const parts = folderParts(pipeline.folder || "");
    const searchable = `${parts.join("/")}/${pipeline.name}`.toLowerCase();
    if (!terms.every((term) => searchable.includes(term))) continue;
    let node = root;
    node.count += 1;
    for (const part of parts) {
      let child = node.folders.get(part);
      if (!child) {
        child = { name: part, path: node.path ? `${node.path}/${part}` : part, folders: new Map(), pipelines: [], count: 0 };
        node.folders.set(part, child);
      }
      child.count += 1;
      node = child;
    }
    node.pipelines.push(pipeline);
  }
  const rows: PipelineTreeRow[] = [];
  const visit = (node: Folder, depth: number): void => {
    const items = [...node.pipelines].sort((a, b) => a.name.localeCompare(b.name) || a.id - b.id);
    for (const pipeline of items) rows.push({ kind: "pipeline", key: `pipeline:${pipeline.id}`, pipeline, depth });
    const folders = [...node.folders.values()].sort((a, b) => a.name.localeCompare(b.name));
    for (const folder of folders) {
      rows.push({ kind: "folder", key: `folder:${folder.path}`, name: folder.name, path: folder.path, count: folder.count, depth });
      if (!collapsed.has(folder.path)) visit(folder, depth + 1);
    }
  };
  visit(root, 0);
  return rows;
};
