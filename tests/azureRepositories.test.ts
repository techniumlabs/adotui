import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  createRepositoryRef, deleteRepositoryRef, GitRefUpdateError, gitRefName, listBrowserRepositories, listRepositoryRefs, sourceCommit,
} from "../src/data/azureRepositories";
import { GIT_ZERO_OBJECT_ID } from "../src/data/constants";

const originalFetch = globalThis.fetch;
const target = { organizationUrl: "https://dev.azure.com/acme", project: "my project", repositoryId: "repo/id" };
const SHA = "a".repeat(40);
const TAG_OBJECT = "b".repeat(40);
let savedPat: string | undefined;
let savedMock: string | undefined;
beforeEach(() => {
  savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
  savedMock = process.env.ADOTUI_MOCK;
  delete process.env.ADOTUI_MOCK;
  process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
});
afterEach(() => {
  globalThis.fetch = originalFetch;
  if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
  else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
  if (savedMock === undefined) delete process.env.ADOTUI_MOCK;
  else process.env.ADOTUI_MOCK = savedMock;
});

describe("repository browser REST operations", () => {
  test("lists repositories independently of pull requests", async () => {
    let path = "";
    globalThis.fetch = (async (input: string | URL | Request) => {
      path = new URL(String(input)).pathname;
      return Response.json({ value: [{ id: "2", name: "web" }, { id: "1", name: "empty" }] });
    }) as typeof fetch;
    expect((await listBrowserRepositories(target)).map((repo) => repo.name)).toEqual(["empty", "web"]);
    expect(path).toBe("/acme/my%20project/_apis/git/repositories");
  });

  test("pages tags and requests peeled commit IDs for annotated tags", async () => {
    const urls: URL[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = new URL(String(input));
      urls.push(url);
      if (url.searchParams.has("continuationToken")) return Response.json({ value: [{ name: "refs/tags/v2", objectId: SHA }] });
      return Response.json({ value: [{ name: "refs/tags/v1", objectId: TAG_OBJECT, peeledObjectId: SHA }] },
        { headers: { "x-ms-continuationtoken": "next" } });
    }) as typeof fetch;
    const tags = await listRepositoryRefs(target, "tag");
    expect(tags).toHaveLength(2);
    expect(tags[0]?.peeledObjectId).toBe(SHA);
    expect(urls[0]?.pathname).toContain("/repositories/repo%2Fid/refs");
    expect(urls[0]?.searchParams.get("filter")).toBe("tags/");
    expect(urls[0]?.searchParams.get("peelTags")).toBe("true");
    expect(urls[1]?.searchParams.get("continuationToken")).toBe("next");
  });

  test("rejects repeated pagination tokens and malformed ref lists", async () => {
    let calls = 0;
    globalThis.fetch = (async (_input: string | URL | Request) => {
      calls++;
      return Response.json({ value: [] }, { headers: { "x-ms-continuationtoken": "same" } });
    }) as typeof fetch;
    await expect(listRepositoryRefs(target, "branch")).rejects.toThrow("repeated continuation token");
    expect(calls).toBe(2);
    globalThis.fetch = (async (_input: string | URL | Request) => Response.json({})) as typeof fetch;
    await expect(listRepositoryRefs(target, "tag")).rejects.toThrow("missing its value");
  });

  test("validates ref names and resolves exact source commits, including annotated tags", () => {
    expect(gitRefName("branch", "feature/new")).toBe("refs/heads/feature/new");
    expect(gitRefName("tag", "refs/tags/v1")).toBe("refs/tags/v1");
    for (const invalid of ["", "a..b", "foo/.hidden", "foo.lock", "foo/", "foo bar", "foo[bar", "a\\b", "a@{b", "a?b", "refs/tags/v1"]) {
      expect(() => gitRefName("branch", invalid)).toThrow("Invalid branch");
    }
    const refs = [
      { name: "refs/heads/main", objectId: SHA },
      { name: "refs/tags/main", objectId: TAG_OBJECT, peeledObjectId: SHA },
    ];
    expect(sourceCommit("refs/tags/main", refs)).toBe(SHA);
    expect(sourceCommit("refs/heads/main", refs)).toBe(SHA);
    expect(sourceCommit(SHA, [])).toBe(SHA);
    expect(() => sourceCommit("main", refs)).toThrow("unambiguous");
    expect(() => sourceCommit("unknown", refs)).toThrow("unambiguous");
    expect(() => sourceCommit(GIT_ZERO_OBJECT_ID, [])).toThrow();
  });

  test("creates branches and lightweight tags without overwriting existing refs", async () => {
    const bodies: { name: string; oldObjectId: string; newObjectId: string }[][] = [];
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      bodies.push(body);
      return Response.json({ value: [{ name: body[0].name, success: true, updateStatus: "succeeded" }] });
    }) as typeof fetch;
    await createRepositoryRef(target, { kind: "branch", name: "feature/new", commitId: SHA });
    await createRepositoryRef(target, { kind: "tag", name: "v2", commitId: SHA });
    expect(bodies).toEqual([
      [{ name: "refs/heads/feature/new", oldObjectId: GIT_ZERO_OBJECT_ID, newObjectId: SHA }],
      [{ name: "refs/tags/v2", oldObjectId: GIT_ZERO_OBJECT_ID, newObjectId: SHA }],
    ]);
  });

  test("deletes the selected tag object, not its peeled commit, with compare-and-swap", async () => {
    let body: unknown;
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json({ id: "repo", name: "web", defaultBranch: "refs/heads/main" });
      body = JSON.parse(String(init.body));
      return Response.json({ value: [{ name: "refs/tags/v1", success: true, updateStatus: "succeeded" }] });
    }) as typeof fetch;
    await deleteRepositoryRef(target, { name: "refs/tags/v1", objectId: TAG_OBJECT, peeledObjectId: SHA });
    expect(body).toEqual([{ name: "refs/tags/v1", oldObjectId: TAG_OBJECT, newObjectId: GIT_ZERO_OBJECT_ID }]);
  });

  test("checks the latest default branch and refuses locked refs before writing", async () => {
    let writes = 0;
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "POST") writes++;
      return Response.json({ id: "repo", name: "web", defaultBranch: "refs/heads/new-default" });
    }) as typeof fetch;
    await expect(deleteRepositoryRef(target, { name: "refs/heads/new-default", objectId: SHA })).rejects.toThrow("default branch");
    await expect(deleteRepositoryRef(target, { name: "refs/tags/locked", objectId: SHA, isLocked: true })).rejects.toThrow("locked");
    expect(writes).toBe(0);
  });

  test("explains forcePushRequired for branch/tag deletion without replaying or suggesting a force flag", async () => {
    for (const name of ["refs/heads/feature", "refs/tags/v1"]) {
      let writes = 0;
      globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
        if (init?.method !== "POST") return Response.json({ id: "repo", name: "web", defaultBranch: "refs/heads/main" });
        writes++;
        expect(JSON.parse(String(init.body))).toEqual([{ name, oldObjectId: SHA, newObjectId: GIT_ZERO_OBJECT_ID }]);
        return Response.json({ value: [{ name, success: false, updateStatus: "forcePushRequired", customMessage: "Server denied deletion." }] });
      }) as typeof fetch;
      const result = deleteRepositoryRef(target, { name, objectId: SHA });
      await expect(result).rejects.toBeInstanceOf(GitRefUpdateError);
      await expect(result).rejects.toThrow("Force push permission required (forcePushRequired)");
      await expect(result).rejects.toThrow("Force push (rewrite history, delete branches and tags)");
      await expect(result).rejects.toThrow("authenticated identity");
      await expect(result).rejects.toThrow("Server denied deletion.");
      expect(writes).toBe(1);
    }
  });

  test("surfaces stale ref, existing ref and policy failures returned with HTTP 200", async () => {
    for (const updateStatus of ["staleOldObjectId", "rejectedByPolicy", "createTagPermissionRequired"]) {
      globalThis.fetch = (async (_input: string | URL | Request) => Response.json({
        value: [{ name: "refs/tags/v1", success: false, updateStatus }],
      })) as typeof fetch;
      await expect(createRepositoryRef(target, { kind: "tag", name: "v1", commitId: SHA })).rejects.toThrow(updateStatus);
    }
    globalThis.fetch = (async (_input: string | URL | Request) => Response.json({ value: [] })) as typeof fetch;
    await expect(createRepositoryRef(target, { kind: "tag", name: "v1", commitId: SHA })).rejects.toThrow("missing result");
  });

  test("never replays a create after an ambiguous connection failure", async () => {
    let calls = 0;
    globalThis.fetch = (async (_input: string | URL | Request): Promise<Response> => { calls++; throw new Error("connection lost"); }) as typeof fetch;
    await expect(createRepositoryRef(target, { kind: "branch", name: "new", commitId: SHA })).rejects.toThrow("connection lost");
    expect(calls).toBe(1);
  });
});
