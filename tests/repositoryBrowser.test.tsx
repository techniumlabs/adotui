import React from "react";
import { afterEach, expect, test } from "bun:test";
import { Box } from "ink";
import { render } from "ink-testing-library";
import { RepositoryBrowser } from "../src/app/components/repository/RepositoryBrowser";
import { RepositoryRefs } from "../src/app/components/repository/RepositoryRefs";
import { CreateRefForm } from "../src/app/components/repository/CreateRefForm";
import type { AppData } from "../src/domain/types";
import { until } from "./helpers/wait";

const savedMock = process.env.ADOTUI_MOCK;
const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
const savedFetch = globalThis.fetch;
const ENTER = "\r";
const ESC = "\x1b";
const SHA = "a".repeat(40);
const data: AppData = { organizations: [{
  name: "acme", organizationUrl: "https://dev.azure.com/acme", projects: ["repo-browser-test"], repositories: [],
}] };
const waitFrame = (frame: () => string | undefined, text: string) =>
  until(() => (frame() ?? "").includes(text), `frame containing ${text}`);
afterEach(() => {
  globalThis.fetch = savedFetch;
  if (savedMock === undefined) delete process.env.ADOTUI_MOCK;
  else process.env.ADOTUI_MOCK = savedMock;
  if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
  else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
});

test("browses repositories without PRs, filters locally, and creates/deletes branches and tags", async () => {
  process.env.ADOTUI_MOCK = "1";
  let back = false;
  let quit = false;
  const app = render(<Box width={120}><RepositoryBrowser data={data} selectedOrgIndex={0} height={24}
    onBack={() => { back = true; }} onQuit={() => { quit = true; }} /></Box>);
  const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
  try {
    await waitFrame(app.lastFrame, "empty");
    await send("\t");
    await send("/");
    await send("web");
    await send(ENTER);
    await send(ENTER);
    await waitFrame(app.lastFrame, "web — General");
    for (const label of ["1 General", "2 Branch", "3 Tags", "4 Settings"]) expect(app.lastFrame()).toContain(label);
    expect(app.lastFrame()).toContain("Repository: web");
    expect(app.lastFrame()).toContain("Project: repo-browser-test");
    await send("4");
    await waitFrame(app.lastFrame, "web — Settings");
    expect(app.lastFrame()).toContain("Repository status: enabled");
    expect(app.lastFrame()).toContain("Settings are read-only.");
    await send("n");
    expect(app.lastFrame()).not.toContain("Create branch");
    await send("3");
    await waitFrame(app.lastFrame, "web — TAGS");
    expect(app.lastFrame()).toContain("v1.0");
    await send("1");
    await waitFrame(app.lastFrame, "web — General");
    await send("2");
    await waitFrame(app.lastFrame, "BRANCHES");
    await send("/");
    await send("main");
    await send("3");
    expect(app.lastFrame()).toContain("web — BRANCHES");
    expect(app.lastFrame()).toContain("Filter: main3");
    await send("\x7f");
    await send(ENTER);
    await send("d");
    await waitFrame(app.lastFrame, "default branch cannot be deleted");
    expect(app.lastFrame()).toContain("acme / repo-browser-test");
    await send("n");
    await waitFrame(app.lastFrame, "Create branch");
    await send("feature/Bqjk");
    for (const digit of "1234") await send(digit);
    expect(app.lastFrame()).toContain("Name: feature/Bqjk1234");
    for (let i = 0; i < 4; i++) await send("\x7f");
    expect(back).toBe(false);
    expect(quit).toBe(false);
    await send("\t");
    await send("\t");
    await send(ENTER);
    await waitFrame(app.lastFrame, "y/n: Create refs/heads/feature/Bqjk");
    await send("\x19");
    expect(app.lastFrame()).toContain("y/n:");
    await send("n");
    await until(() => !(app.lastFrame() ?? "").includes("y/n:"), "cancel creation confirmation");
    await send(ENTER);
    await send("y");
    await waitFrame(app.lastFrame, "Created refs/heads/feature/Bqjk");
    expect(app.lastFrame()).toContain("feature/Bqjk");
    expect(app.lastFrame()).not.toContain("default branch cannot be deleted");
    await send("d");
    await waitFrame(app.lastFrame, "y/n: Delete feature/Bqjk");
    await send("n");
    expect(app.lastFrame()).toContain("feature/Bqjk");
    await send("d");
    await send(ESC);
    expect(app.lastFrame()).toContain("BRANCHES");
    await send("d");
    await send("y");
    await waitFrame(app.lastFrame, "Ref deleted.");
    expect(app.lastFrame()).not.toContain("feature/Bqjk");
    await send("t");
    await waitFrame(app.lastFrame, "TAGS");
    expect(app.lastFrame()).toContain("v1.0");
    await send("n");
    await send("v2.0");
    await send(ENTER);
    await send(ENTER);
    await send(ENTER);
    await send("y");
    await waitFrame(app.lastFrame, "Created refs/tags/v2.0");
    await send("d");
    await send("y");
    await until(() => !(app.lastFrame() ?? "").includes("v2.0"), "deleted tag");
    await send(ESC);
    await waitFrame(app.lastFrame, "Repositories — repo-browser-test");
    expect(app.lastFrame()).toContain("Filter: web");
    await send("B");
    expect(back).toBe(true);
    expect(quit).toBe(false);
  } finally { app.unmount(); }
});

for (const updateStatus of ["staleOldObjectId", "forcePushRequired"]) test(`pins deletion, prevents duplicates and preserves refs on ${updateStatus}`, async () => {
  delete process.env.ADOTUI_MOCK;
  process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
  let resolveDelete: ((response: Response) => void) | undefined;
  let body: unknown;
  let writes = 0;
  let locked = false;
  let back = false;
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    if (init?.method === "POST") {
      writes++;
      body = JSON.parse(String(init.body));
      return new Promise<Response>((resolve) => { resolveDelete = resolve; });
    }
    if (!url.pathname.endsWith("/refs")) return Response.json({ id: "repo", name: "web", defaultBranch: "refs/heads/main" });
    return Response.json({ value: url.searchParams.get("filter") === "heads/" ?
      [{ name: "refs/heads/feature", objectId: SHA }] : [] });
  }) as typeof fetch;
  const app = render(<Box width={120}><RepositoryRefs target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", repositoryId: "repo" }}
    name="web" active height={22} onFocus={() => {}} onBack={() => { back = true; }} onLockChange={(value) => { locked = value; }} /></Box>);
  const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
  try {
    await waitFrame(app.lastFrame, "web — General");
    await send("2");
    await waitFrame(app.lastFrame, "refs/heads/feature");
    await send("d");
    expect(writes).toBe(0);
    expect(locked).toBe(true);
    await send("4");
    expect(app.lastFrame()).toContain("web — BRANCHES");
    await send("\x19");
    expect(writes).toBe(0);
    await send("y");
    await until(() => resolveDelete !== undefined, "delete request");
    await send("y");
    await send(ESC);
    expect(writes).toBe(1);
    expect(locked).toBe(true);
    expect(back).toBe(false);
    expect(body).toEqual([{ name: "refs/heads/feature", oldObjectId: SHA, newObjectId: "0".repeat(40) }]);
    resolveDelete!(Response.json({ value: [{ name: "refs/heads/feature", success: false, updateStatus }] }));
    await waitFrame(app.lastFrame, updateStatus);
    expect(app.lastFrame()).toContain("refs/heads/feature");
    expect(app.lastFrame()).not.toContain("Reload to check the ref");
    if (updateStatus === "forcePushRequired") expect(app.lastFrame()).toContain("Force push permission required");
    expect(locked).toBe(false);
    await send(ESC);
    expect(back).toBe(true);
  } finally { app.unmount(); }
});

test("creates from an annotated tag commit and keeps the form visible on policy failure", async () => {
  delete process.env.ADOTUI_MOCK;
  process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
  let body: unknown;
  let created = false;
  let cancelled = false;
  let writes = 0;
  let resolveCreate: ((response: Response) => void) | undefined;
  globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
    writes++;
    body = JSON.parse(String(init?.body));
    return new Promise<Response>((resolve) => { resolveCreate = resolve; });
  }) as typeof fetch;
  const app = render(<Box width={120}><CreateRefForm target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", repositoryId: "repo" }}
    kind="branch" refs={[{ name: "refs/tags/v1", objectId: "b".repeat(40), peeledObjectId: SHA }]}
    initialSource="refs/tags/v1" onCancel={() => { cancelled = true; }} onCreated={() => { created = true; }} /></Box>);
  const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
  try {
    await send("bad..name");
    await send("\t");
    await send("\t");
    await send(ENTER);
    await waitFrame(app.lastFrame, "Invalid branch name");
    expect(body).toBeUndefined();
    await send("\t");
    for (let i = 0; i < "bad..name".length; i++) await send("\x7f");
    await send("new-branch");
    await send(ENTER);
    await send(ENTER);
    await send(ENTER);
    await send("y");
    await until(() => resolveCreate !== undefined, "create request");
    await send("y");
    await send(ESC);
    expect(writes).toBe(1);
    expect(cancelled).toBe(false);
    resolveCreate!(Response.json({ value: [{ name: "refs/heads/new-branch", success: false, updateStatus: "rejectedByPolicy" }] }));
    await waitFrame(app.lastFrame, "rejectedByPolicy");
    expect(body).toEqual([{ name: "refs/heads/new-branch", oldObjectId: "0".repeat(40), newObjectId: SHA }]);
    expect(created).toBe(false);
    expect(app.lastFrame()).toContain("Name: new-branch");
  } finally { app.unmount(); }
});

test("an empty repository shows empty branches and tags without a successful-load fallback", async () => {
  process.env.ADOTUI_MOCK = "1";
  const app = render(<Box width={65}><RepositoryRefs
    target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", repositoryId: "p-empty" }}
    name="empty" active height={12} onFocus={() => {}} onBack={() => {}} onLockChange={() => {}} /></Box>);
  try {
    await waitFrame(app.lastFrame, "empty — General");
    app.stdin.write("2");
    await waitFrame(app.lastFrame, "No branches found.");
    app.stdin.write("t");
    await waitFrame(app.lastFrame, "No tags found.");
    app.stdin.write("n");
    await waitFrame(app.lastFrame, "Create tag");
    expect(app.lastFrame()).toContain("Source:");
  } finally { app.unmount(); }
});
