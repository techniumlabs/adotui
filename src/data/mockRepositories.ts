import type { GitReference, GitRefKind, RepositoryInfo } from "../domain/types";
import type { RepoRef } from "./refs";
import { GIT_REF_PREFIX, GIT_ZERO_OBJECT_ID } from "./constants";

const COMMIT = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const OTHER_COMMIT = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const storage = new Map<string, GitReference[]>();
export const repositories = (target: Pick<RepoRef, "project">): RepositoryInfo[] => [
  { id: `${target.project}-web`, name: "web", defaultBranch: "refs/heads/main" },
  { id: `${target.project}-tools`, name: "tools", defaultBranch: "refs/heads/main" },
  { id: `${target.project}-empty`, name: "empty" },
];
export const repository = (repo: RepoRef): RepositoryInfo => {
  const info = repositories(repo).find((item) => item.id === repo.repositoryId);
  if (!info) throw new Error("Mock repository not found.");
  return info;
};
const allRefs = (repo: RepoRef): GitReference[] => {
  const key = `${repo.organizationUrl}/${repo.project}/${repo.repositoryId}`;
  let value = storage.get(key);
  if (!value) {
    value = repository(repo).name === "empty" ? [] : [
      { name: "refs/heads/main", objectId: COMMIT },
      { name: "refs/heads/develop", objectId: OTHER_COMMIT },
      { name: "refs/tags/v1.0", objectId: COMMIT },
    ];
    storage.set(key, value);
  }
  return value;
};
export const refs = (repo: RepoRef, kind: GitRefKind): GitReference[] =>
  allRefs(repo).filter((ref) => ref.name.startsWith(GIT_REF_PREFIX[kind])).map((ref) => ({ ...ref }));
export const update = (repo: RepoRef, change: { name: string; oldObjectId: string; newObjectId: string }): void => {
  const items = allRefs(repo);
  const index = items.findIndex((ref) => ref.name === change.name);
  const old = items[index]?.objectId ?? GIT_ZERO_OBJECT_ID;
  if (old !== change.oldObjectId) throw new Error("Ref changed or already exists. Reload before retrying.");
  if (change.newObjectId === GIT_ZERO_OBJECT_ID) items.splice(index, 1);
  else items.push({ name: change.name, objectId: change.newObjectId });
};
