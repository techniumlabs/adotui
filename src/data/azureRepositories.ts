/** Repository/ref reads and writes. All failures, including HTTP-200 ref rejections, throw. */
import type { GitReference, GitRefKind, RepositoryInfo } from "../domain/types";
import { adoGet, adoGetPage, adoPost, seg, type AdoList } from "./adoFetch";
import { GIT_REF_PREFIX, GIT_REFS_PAGE_SIZE, GIT_ZERO_OBJECT_ID } from "./constants";
import type { RepoRef } from "./refs";

type ProjectRef = Pick<RepoRef, "organizationUrl" | "project">;
const repoPath = (repo: RepoRef): string => `${seg(repo.project)}/_apis/git/repositories/${seg(repo.repositoryId)}`;
const isObjectId = (value: string): boolean => /^[0-9a-f]{40}$/i.test(value) && value !== GIT_ZERO_OBJECT_ID;
export const shortRefName = (name: string): string => name.replace(/^refs\/(?:heads|tags)\//, "");

export const gitRefName = (kind: GitRefKind, input: string): string => {
  const prefix = GIT_REF_PREFIX[kind];
  const name = input.startsWith(prefix) ? input.slice(prefix.length) : input;
  const invalidSegment = name.split("/").some((part) => !part || part.startsWith(".") || part.endsWith(".") || part.endsWith(".lock"));
  // Git ref names cannot contain control characters or revision-expression syntax.
  // eslint-disable-next-line no-control-regex
  const invalidChars = /[\x00-\x20\x7f~^:?*[\\]/.test(name);
  if (!name || name === "@" || name === "HEAD" || name.startsWith("-") || name.startsWith("refs/") ||
    name.includes("..") || name.includes("@{") || invalidSegment || invalidChars) {
    throw new Error(`Invalid ${kind} name. Use a Git ref name such as feature/my-change or v1.2.0.`);
  }
  return `${prefix}${name}`;
};

export const sourceCommit = (source: string, refs: GitReference[]): string => {
  if (isObjectId(source)) return source;
  const matches = refs.filter((ref) => ref.name === source || shortRefName(ref.name) === source);
  if (matches.length !== 1) throw new Error("Choose an unambiguous source ref (refs/heads/... or refs/tags/...) or a full commit SHA.");
  const ref = matches[0]!;
  const commit = ref.peeledObjectId || ref.objectId;
  if (!isObjectId(commit)) throw new Error("The source ref has no valid commit ID. Reload before creating.");
  return commit;
};

export const listBrowserRepositories = async (target: ProjectRef): Promise<RepositoryInfo[]> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockRepositories")).repositories(target);
  const result = await adoGet<AdoList<RepositoryInfo>>(target.organizationUrl, `${seg(target.project)}/_apis/git/repositories`);
  if (!Array.isArray(result.value) || result.value.some((repo) => !repo.id || !repo.name)) {
    throw new Error("Repository list response is missing repository data.");
  }
  return result.value.sort((a, b) => a.name.localeCompare(b.name));
};

export const getBrowserRepository = async (repo: RepoRef): Promise<RepositoryInfo> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockRepositories")).repository(repo);
  const info = await adoGet<RepositoryInfo>(repo.organizationUrl, repoPath(repo));
  if (!info.id || !info.name) throw new Error("Repository response is missing repository data.");
  return info;
};

export const listRepositoryRefs = async (repo: RepoRef, kind: GitRefKind): Promise<GitReference[]> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockRepositories")).refs(repo, kind);
  const found = new Map<string, GitReference>();
  const seen = new Set<string>();
  let token: string | undefined;
  do {
    const page = await adoGetPage<AdoList<GitReference>>(repo.organizationUrl, `${repoPath(repo)}/refs`, {
      query: { filter: GIT_REF_PREFIX[kind].slice("refs/".length), peelTags: "true", "$top": GIT_REFS_PAGE_SIZE, continuationToken: token },
    });
    if (!Array.isArray(page.data.value)) throw new Error("Ref list response is missing its value array.");
    for (const ref of page.data.value) {
      if (!ref.name?.startsWith(GIT_REF_PREFIX[kind]) || !isObjectId(ref.objectId)) throw new Error("Ref list returned invalid ref data.");
      found.set(ref.name, ref);
    }
    token = page.continuationToken ?? undefined;
    if (token && seen.has(token)) throw new Error("Ref pagination returned a repeated continuation token.");
    if (token) seen.add(token);
  } while (token);
  return [...found.values()].sort((a, b) => a.name.localeCompare(b.name));
};

type RefUpdate = { name: string; oldObjectId: string; newObjectId: string };
type RefResult = { name?: string; success?: boolean; updateStatus?: string; customMessage?: string };
export class GitRefUpdateError extends Error {}

const updateRef = async (repo: RepoRef, update: RefUpdate): Promise<void> => {
  if (process.env.ADOTUI_MOCK) return (await import("./mockRepositories")).update(repo, update);
  const response = await adoPost<AdoList<RefResult>>(repo.organizationUrl, `${repoPath(repo)}/refs`, [update]);
  const result = Array.isArray(response.value) ? response.value.find((item) => item.name === update.name) : undefined;
  if (!result || !result.success || result.updateStatus !== "succeeded") {
    if (result?.updateStatus === "forcePushRequired") {
      throw new GitRefUpdateError("Force push permission required (forcePushRequired). " +
        "Ask a repository administrator to allow 'Force push (rewrite history, delete branches and tags)' " +
        "for your authenticated identity on this branch/tag or repository. Reloading will not fix this." +
        (result.customMessage ? ` Azure DevOps: ${result.customMessage}` : ""));
    }
    throw new GitRefUpdateError(`Ref update rejected: ${result?.customMessage ?? result?.updateStatus ?? "missing result"}. Reload before retrying.`);
  }
};

export const createRepositoryRef = async (repo: RepoRef, options: { kind: GitRefKind; name: string; commitId: string }): Promise<void> => {
  const name = gitRefName(options.kind, options.name);
  if (!isObjectId(options.commitId)) throw new Error("A full, nonzero commit SHA is required.");
  await updateRef(repo, { name, oldObjectId: GIT_ZERO_OBJECT_ID, newObjectId: options.commitId });
};

export const deleteRepositoryRef = async (repo: RepoRef, ref: GitReference): Promise<void> => {
  const kind = ref.name.startsWith(GIT_REF_PREFIX.branch) ? "branch" : "tag";
  gitRefName(kind, ref.name);
  if (ref.isLocked) throw new Error("This ref is locked. Unlock it in Azure DevOps before deleting.");
  if (!isObjectId(ref.objectId)) throw new Error("The ref has no valid object ID. Reload before deleting.");
  const info = await getBrowserRepository(repo);
  if (ref.name === info.defaultBranch) throw new Error("The default branch cannot be deleted here.");
  await updateRef(repo, { name: ref.name, oldObjectId: ref.objectId, newObjectId: GIT_ZERO_OBJECT_ID });
};
