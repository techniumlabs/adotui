import React from "react";
import { afterEach, describe, expect, test } from "bun:test";
import { Box } from "ink";
import { render } from "ink-testing-library";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PipelineBrowser, projectChoices } from "../src/app/components/pipeline/PipelineBrowser";
import { PipelineDownload } from "../src/app/components/pipeline/PipelineDownload";
import { PipelineListPane } from "../src/app/components/pipeline/PipelineListPane";
import { PipelineLog, safeLogLines } from "../src/app/components/pipeline/PipelineLog";
import { PipelineTimeline } from "../src/app/components/pipeline/PipelineTimeline";
import { PipelineTimelineDetails } from "../src/app/components/pipeline/PipelineTimelineDetails";
import { PipelineRunForm } from "../src/app/components/pipeline/PipelineRunForm";
import { useMouseInput } from "../src/app/mouse/useMouse";
import { historyLimitWarning } from "../src/app/components/pipeline/PipelineHistory";
import { buildRunOptions } from "../src/app/components/pipeline/runForm";
import { stringListSelection, toggleStringListOption } from "../src/app/components/pipeline/stringList";
import { filteredTimelineRows, timelineRows } from "../src/app/components/pipeline/timelineTree";
import { pipelineTreeRows } from "../src/app/components/pipeline/pipelineTree";
import { runBadge, runCreated } from "../src/app/components/pipeline/pipelineRunDisplay";
import { glyph, palette } from "../src/app/theme";
import { PIPELINE_POLL_INTERVAL_MS } from "../src/app/constants";
import type { AppData } from "../src/domain/types";
import { until } from "./helpers/wait";

const originalMock = process.env.ADOTUI_MOCK;
const DOWN = "\x1b[B";
const ENTER = "\r";
const ESC = "\x1b";
const waitFrame = (frame: () => string | undefined, text: string) =>
  until(() => (frame() ?? "").includes(text), `frame containing ${text}`);
const data: AppData = { organizations: [{
  name: "acme", organizationUrl: "https://dev.azure.com/acme",
  projects: ["empty"], repositories: [{ name: "web", project: "legacy", pullRequests: [] }],
}] };

afterEach(() => {
  if (originalMock === undefined) delete process.env.ADOTUI_MOCK;
  else process.env.ADOTUI_MOCK = originalMock;
});

describe("pipeline browser", () => {
  test("shows overflow and moves through long lists by page", async () => {
    const List = () => {
      const [selected, setSelected] = React.useState(0);
      return <PipelineListPane title="Pipelines" rows={Array.from({ length: 12 }, (_, i) => ({
        key: String(i), label: `Item ${String(i + 1).padStart(2, "0")}`,
      }))} selected={selected} height={11} active loading={false} error={null} hint="" header={[{ text: "PIPELINES" }]}
      onSelect={setSelected} onOpen={() => {}} onKey={() => {}} onFocus={() => {}} />;
    };
    const app = render(<List />);
    try {
      await waitFrame(app.lastFrame, "↓ 10 more");
      app.stdin.write("\x1b[6~");
      await waitFrame(app.lastFrame, "▸ Item 03");
      expect(app.lastFrame()).toContain("↑ 1 more");
      expect(app.lastFrame()).toContain("PIPELINES");
      app.stdin.write("\x1b[5~");
      await waitFrame(app.lastFrame, "▸ Item 01");
      expect(app.lastFrame()).toContain("↓ 10 more");
    } finally { app.unmount(); }
  });

  test("includes zero-repository and legacy cached projects", () => {
    expect(projectChoices(data).map((item) => item.project)).toEqual(["empty", "legacy"]);
  });

  test("aligns list headers and adapts run columns when the terminal resizes", async () => {
    process.env.ADOTUI_MOCK = "1";
    const app = render(<Box width="100%" flexDirection="row">
      <PipelineBrowser data={data} selectedOrgIndex={0} height={22} onBack={() => {}} onQuit={() => {}} />
    </Box>);
    const resize = async (columns: number) => {
      Object.defineProperty(app.stdout, "columns", { value: columns, configurable: true });
      app.stdout.emit("resize");
      await Bun.sleep(70);
    };
    try {
      await waitFrame(app.lastFrame, "PIPELINE / FOLDER");
      await resize(120);
      let lines = app.lastFrame()!.split("\n");
      const pipelineHeader = lines.find((line) => line.includes("PIPELINE / FOLDER"))!;
      const pipelineRow = lines.find((line) => line.includes("• Build and test"))!;
      expect(pipelineHeader.indexOf("PIPELINE / FOLDER")).toBe(pipelineRow.indexOf("• Build and test"));
      expect(pipelineHeader.indexOf("ID")).toBe(pipelineRow.indexOf("#1"));
      app.stdin.write("\t");
      await Bun.sleep(40);
      app.stdin.write(ENTER);
      await waitFrame(app.lastFrame, "CREATED (UTC)");
      lines = app.lastFrame()!.split("\n");
      const header = lines.find((line) => line.includes("CREATED (UTC)"))!;
      const row = lines.find((line) => line.includes("#101"))!;
      expect(header.indexOf("ID")).toBe(row.indexOf("#101"));
      expect(header.indexOf("RUN")).toBe(row.indexOf("20261130.1"));
      expect(header.indexOf("STATUS")).toBe(row.indexOf("◔ running"));
      expect(header.indexOf("CREATED (UTC)")).toBe(row.indexOf("2026-11-30 00:00Z"));
      await resize(80);
      expect(app.lastFrame()).toContain("#101");
      expect(app.lastFrame()).toContain("◔ running");
      expect(app.lastFrame()).not.toContain("CREATED (UTC)");
      await resize(65);
      const narrow = app.lastFrame()!;
      expect(narrow).not.toContain("CREATED (UTC)");
      expect(narrow).not.toContain("#101");
      expect(narrow).toContain("20261130.1");
      expect(narrow).toContain("◔ running");
    } finally { app.unmount(); }
  });

  test("j and k navigate projects, pipelines, runs and timeline without stealing filter input", async () => {
    process.env.ADOTUI_MOCK = "1";
    const app = render(<PipelineBrowser data={data} selectedOrgIndex={0} height={22} onBack={() => {}} onQuit={() => {}} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(45); };
    try {
      await waitFrame(app.lastFrame, "▸ acme / empty");
      await send("j");
      await waitFrame(app.lastFrame, "▸ acme / legacy");
      await send("k");
      await waitFrame(app.lastFrame, "▸ acme / empty");
      await send("/");
      await send("j");
      await send("k");
      await waitFrame(app.lastFrame, "Filter: jk");
      await send(ESC);
      await send("\t");
      await waitFrame(app.lastFrame, "▸ • Build and test");
      await send("j");
      await waitFrame(app.lastFrame, "▸ ↓ delivery/");
      await send("k");
      await waitFrame(app.lastFrame, "▸ • Build and test");
      await send("/");
      await send("j");
      await send("k");
      await waitFrame(app.lastFrame, "Filter: jk");
      await send(ESC);
      await send(ENTER);
      await waitFrame(app.lastFrame, "▸ #101");
      await send("j");
      await waitFrame(app.lastFrame, "▸ #100");
      await send("k");
      await waitFrame(app.lastFrame, "▸ #101");
      await send(ENTER);
      await waitFrame(app.lastFrame, "Run tests");
      await send("j");
      await send(ENTER);
      await until(() => !(app.lastFrame() ?? "").includes("Run tests"), "job collapse");
      await send("k");
      await send(ENTER);
      await until(() => !(app.lastFrame() ?? "").includes("Build job"), "stage collapse");
    } finally { app.unmount(); }
  });

  test("j and k scroll pipeline logs", async () => {
    process.env.ADOTUI_MOCK = "1";
    const app = render(<PipelineLog target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", pipelineId: 1, runId: 101 }}
      logId={1} name="Run tests" active height={8} poll={false} onBack={() => {}} onFocus={() => {}} onLockChange={() => {}} />);
    try {
      await waitFrame(app.lastFrame, "Mock log 1");
      expect(app.lastFrame()).toContain("Run tests — Log 1");
      expect(app.lastFrame()).toContain("Lines 1–2 of 4");
      expect(app.lastFrame()).toContain("1 │ Mock log 1");
      app.stdin.write("j");
      await waitFrame(app.lastFrame, "Done.");
      expect(app.lastFrame()).toContain("Lines 2–3 of 4");
      expect(app.lastFrame()).not.toContain("Mock log 1");
      app.stdin.write("k");
      await waitFrame(app.lastFrame, "Mock log 1");
      expect(app.lastFrame()).not.toContain("Done.");
      app.stdin.write("G");
      await waitFrame(app.lastFrame, "Lines 3–4 of 4");
      app.stdin.write("g");
      await waitFrame(app.lastFrame, "Lines 1–2 of 4");
    } finally { app.unmount(); }
  });

  test("finds log matches without losing context and restores a canceled search", async () => {
    const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
    const savedFetch = globalThis.fetch;
    delete process.env.ADOTUI_MOCK;
    process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
    globalThis.fetch = (async (_input: string | URL | Request) => new Response("alpha MATCH\nmiddle\nmatch again\nend MATCH")) as typeof fetch;
    let locked = false;
    let returned = false;
    const app = render(<PipelineLog target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", pipelineId: 1, runId: 1 }}
      logId={1} active height={9} poll={false} onBack={() => { returned = true; }} onFocus={() => {}} onLockChange={(value) => { locked = value; }} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
    try {
      await waitFrame(app.lastFrame, "alpha MATCH");
      await send("/");
      expect(locked).toBe(true);
      await send("match");
      await waitFrame(app.lastFrame, "1/3");
      await send(ENTER);
      expect(locked).toBe(false);
      await send("n");
      await waitFrame(app.lastFrame, "2/3");
      expect(app.lastFrame()).toContain("match again");
      await send("n");
      await waitFrame(app.lastFrame, "3/3");
      await send("n");
      await waitFrame(app.lastFrame, "1/3");
      await send("N");
      await waitFrame(app.lastFrame, "3/3");
      await send("k");
      await waitFrame(app.lastFrame, "Lines 2–3 of 4");
      await send("/");
      await send("qP");
      await waitFrame(app.lastFrame, "no matches");
      expect(returned).toBe(false);
      await send(ESC);
      await waitFrame(app.lastFrame, "3/3");
      expect(app.lastFrame()).toContain("Lines 2–3 of 4");
      await send(ESC);
      expect(returned).toBe(true);
    } finally {
      app.unmount();
      globalThis.fetch = savedFetch;
      if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
      else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
    }
  });

  test("shows log matches beyond the visible right edge", async () => {
    const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
    const savedFetch = globalThis.fetch;
    delete process.env.ADOTUI_MOCK;
    process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
    globalThis.fetch = (async (_input: string | URL | Request) => new Response(`${"prefix ".repeat(20)}needle`)) as typeof fetch;
    const app = render(<Box width={40}><PipelineLog target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", pipelineId: 1, runId: 1 }}
      logId={1} active height={9} poll={false} onBack={() => {}} onFocus={() => {}} onLockChange={() => {}} /></Box>);
    try {
      await waitFrame(app.lastFrame, "prefix");
      app.stdin.write("/");
      await Bun.sleep(40);
      app.stdin.write("needle");
      await until(() => (app.lastFrame() ?? "").split("\n").some((line) => line.includes("│") && line.includes("needle")), "visible log match");
      app.stdin.write(ESC);
      await until(() => !(app.lastFrame() ?? "").includes("needle"), "restored horizontal position");
    } finally {
      app.unmount();
      globalThis.fetch = savedFetch;
      if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
      else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
    }
  });

  test("shows timeline statuses, selected record details and responsive columns", async () => {
    const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
    const savedFetch = globalThis.fetch;
    delete process.env.ADOTUI_MOCK;
    process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
    globalThis.fetch = (async (input: string | URL | Request) => {
      if (new URL(String(input)).pathname.endsWith("/timeline")) {
        return Response.json({ records: [
          { id: "stage", name: "Build", type: "Stage", state: "completed", result: "succeeded" },
          { id: "task", parentId: "stage", name: "Test", type: "Task", state: "completed", result: "succeededWithIssues",
            startTime: "2026-01-01T10:00:00Z", finishTime: "2026-01-01T10:01:00Z",
            issues: [{ type: "warning", message: "Tests were retried" }], log: { id: 1 } },
        ] });
      }
      return Response.json({ id: 101, name: "run", state: "completed", result: "succeeded" });
    }) as typeof fetch;
    const target = { organizationUrl: "https://dev.azure.com/acme", project: "p", pipelineId: 1, runId: 101 };
    const app = render(<Box width="100%" flexDirection="row">
      <Box width={36} /><PipelineTimeline target={target} run={{ id: 101, name: "run", state: "completed" }}
        height={22} active onBack={() => {}} onDownload={() => {}} onFocus={() => {}} onLockChange={() => {}} />
    </Box>);
    const resize = async (columns: number) => {
      Object.defineProperty(app.stdout, "columns", { value: columns, configurable: true });
      app.stdout.emit("resize");
      await Bun.sleep(70);
    };
    try {
      await waitFrame(app.lastFrame, "Build");
      await resize(120);
      let lines = app.lastFrame()!.split("\n");
      const header = lines.find((line) => line.includes("STAGE / JOB / STEP"))!;
      const stage = lines.find((line) => line.includes("- Build"))!;
      expect(header.indexOf("STATUS")).toBe(stage.indexOf("✓ succeeded"));
      expect(header.indexOf("TYPE")).toBe(stage.indexOf("Stage"));
      app.stdin.write("j");
      await waitFrame(app.lastFrame, "Tests were retried");
      expect(app.lastFrame()).toContain("○ partial");
      expect(app.lastFrame()).toContain("2026-01-01T10:00:00Z");
      expect(app.lastFrame()).toContain("2026-01-01T10:01:00Z");
      expect(app.lastFrame()).toContain("warning: Tests were retried");
      await resize(65);
      lines = app.lastFrame()!.split("\n");
      expect(lines.find((line) => line.includes("STATUS"))).not.toContain("TYPE");
      expect(app.lastFrame()).toContain("○ partial");
      app.stdin.write("i");
      await waitFrame(app.lastFrame, "Test — details");
      expect(app.lastFrame()).toContain("Issues: 1");
      app.stdin.write(ESC);
      await waitFrame(app.lastFrame, "STAGE / JOB / STEP");
    } finally {
      app.unmount();
      globalThis.fetch = savedFetch;
      if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
      else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
    }
  });

  test("browses each stage attempt with independent expansion, details and logs", async () => {
    const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
    const savedFetch = globalThis.fetch;
    delete process.env.ADOTUI_MOCK;
    process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
    const logIds: string[] = [];
    let patches = 0;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (init?.method === "PATCH") { patches++; return Response.json({}); }
      if (path.includes("/logs/")) {
        const id = path.split("/").at(-1)!;
        logIds.push(id);
        return new Response(id === "11" ? "Previous attempt output" : "Latest attempt output");
      }
      if (path.endsWith("/timeline/old")) {
        return Response.json({ id: "old", records: [
          { id: "stage", identifier: "Build", name: "Build", type: "Stage", attempt: 1, state: "completed", result: "failed" },
          { id: "job", parentId: "stage", name: "Build job", type: "Job", state: "completed", result: "failed" },
          { id: "task", parentId: "job", name: "Run tests", type: "Task", state: "completed", result: "failed", log: { id: 11 } },
        ] });
      }
      if (path.endsWith("/timeline")) {
        return Response.json({ id: "main", records: [
          { id: "stage", identifier: "Build", name: "Build", type: "Stage", attempt: 2, state: "completed", result: "succeeded",
            previousAttempts: [{ attempt: 1, recordId: "stage", timelineId: "old" }] },
          { id: "job", parentId: "stage", name: "Build job", type: "Job", state: "completed", result: "succeeded" },
          { id: "task", parentId: "job", name: "Run tests", type: "Task", state: "completed", result: "succeeded", log: { id: 22 } },
        ] });
      }
      return Response.json({ id: 100, name: "run", state: "completed", result: "succeeded" });
    }) as typeof fetch;
    const app = render(<Box width={120}><PipelineTimeline
      target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", pipelineId: 7, runId: 100 }}
      run={{ id: 100, name: "run", state: "completed" }} active height={22}
      onBack={() => {}} onDownload={() => {}} onFocus={() => {}} onLockChange={() => {}} /></Box>);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
    try {
      await waitFrame(app.lastFrame, "Build [attempt 1, previous]");
      expect(app.lastFrame()).toContain("Build [attempt 2]");
      expect(app.lastFrame()).toContain("✓ succeeded");
      expect(app.lastFrame()).toContain("✗ failed");
      expect((app.lastFrame()!.match(/Build job/g) ?? []).length).toBe(2);
      await send(" ");
      expect((app.lastFrame()!.match(/Build job/g) ?? []).length).toBe(1);
      expect(app.lastFrame()).toContain("Build [attempt 1, previous]");
      await send(" ");
      for (let i = 0; i < 3; i++) await send("j");
      await send("r");
      await waitFrame(app.lastFrame, "Select the latest stage attempt");
      expect(patches).toBe(0);
      await send("i");
      await waitFrame(app.lastFrame, "Attempt: 1 (previous)");
      expect(app.lastFrame()).toContain("Result: failed");
      await send(ESC);
      await send(" ");
      expect((app.lastFrame()!.match(/Build job/g) ?? []).length).toBe(1);
      await send(" ");
      await send("j");
      await send("j");
      await send("R");
      await send(ENTER);
      await waitFrame(app.lastFrame, "Previous attempt output");
      expect(app.lastFrame()).toContain("Run tests [attempt 1, previous]");
      await send(ESC);
      for (let i = 0; i < 3; i++) await send("k");
      await send(ENTER);
      await waitFrame(app.lastFrame, "Latest attempt output");
      expect(logIds).toEqual(["11", "22"]);
      await send(ESC);
      await send("/");
      await send("previous");
      await waitFrame(app.lastFrame, "Filter: previous");
      expect(app.lastFrame()).toContain("Build [attempt 1, previous]");
      expect(app.lastFrame()).not.toContain("Build [attempt 2]");
    } finally {
      app.unmount();
      globalThis.fetch = savedFetch;
      if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
      else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
    }
  });

  test("confirms a stage rerun once, locks navigation, and polls past a stale completed attempt", async () => {
    const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
    const savedFetch = globalThis.fetch;
    const savedInterval = globalThis.setInterval;
    delete process.env.ADOTUI_MOCK;
    process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
    globalThis.setInterval = ((...args: Parameters<typeof setInterval>) => {
      if (args[1] === PIPELINE_POLL_INTERVAL_MS) args[1] = 20;
      return savedInterval(...args);
    }) as typeof setInterval;
    let resolveRetry: ((value: Response) => void) | undefined;
    let patches = 0;
    let reloads = 0;
    let accepted = false;
    let publishAttempt = false;
    let locked = false;
    let returned = false;
    let patchUrl = "";
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const path = new URL(String(input)).pathname;
      if (init?.method === "PATCH") {
        patches++;
        patchUrl = path;
        return new Promise<Response>((resolve) => { resolveRetry = resolve; });
      }
      if (path.endsWith("/timeline")) {
        if (accepted) reloads++;
        return Response.json({ records: [
          { id: "stage-guid", identifier: "CompileStage", attempt: publishAttempt ? 2 : 1,
            name: "Build and test", type: "Stage", state: publishAttempt ? "inProgress" : "completed", result: "succeeded" },
          { id: "job-guid", parentId: "stage-guid", name: "Build job", type: "Job", state: "completed" },
        ] });
      }
      return Response.json({ id: 100, name: "run", state: publishAttempt ? "inProgress" : "completed" });
    }) as typeof fetch;
    const app = render(<PipelineTimeline target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", pipelineId: 7, runId: 100 }}
      run={{ id: 100, name: "run", state: "completed" }} active height={22}
      onBack={() => { returned = true; }} onDownload={() => {}} onFocus={() => {}} onLockChange={(value) => { locked = value; }} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
    try {
      await waitFrame(app.lastFrame, "Build and test");
      await send("r");
      await waitFrame(app.lastFrame, 'Rerun all jobs in "Build and test"');
      expect(app.lastFrame()).toContain("all jobs");
      expect(locked).toBe(true);
      expect(patches).toBe(0);
      await send("j");
      await send("\r");
      expect(app.lastFrame()).toContain('Rerun all jobs in "Build and test"');
      await send("n");
      expect(locked).toBe(false);
      expect(patches).toBe(0);
      await send("r");
      await send(ESC);
      expect(returned).toBe(false);
      expect(locked).toBe(false);
      await send("r");
      await send("\x1by");
      expect(patches).toBe(0);
      await send("y");
      await until(() => resolveRetry !== undefined, "stage retry request");
      await send("y");
      await send(ESC);
      expect(patches).toBe(1);
      expect(locked).toBe(true);
      expect(returned).toBe(false);
      accepted = true;
      resolveRetry!(new Response(null, { status: 200 }));
      await waitFrame(app.lastFrame, 'Rerun requested for stage "Build and test".');
      await until(() => reloads >= 2, "poll after a stale completed attempt");
      expect(locked).toBe(false);
      await send("r");
      await waitFrame(app.lastFrame, "A rerun was already requested");
      expect(patches).toBe(1);
      publishAttempt = true;
      await waitFrame(app.lastFrame, "running");
      expect(patchUrl).toBe("/acme/p/_apis/build/builds/100/stages/CompileStage");
      expect(app.lastFrame()).toContain("Build job");
      expect(app.lastFrame()).toContain("running");
    } finally {
      app.unmount();
      globalThis.fetch = savedFetch;
      globalThis.setInterval = savedInterval;
      if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
      else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
    }
  });

  test("rejects ineligible timeline rows and displays Azure stage retry failures", async () => {
    const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
    const savedFetch = globalThis.fetch;
    delete process.env.ADOTUI_MOCK;
    process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
    let patches = 0;
    let locked = false;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      if (init?.method === "PATCH") {
        patches++;
        return Response.json({ message: "Stage retry permission denied" }, { status: 403 });
      }
      if (new URL(String(input)).pathname.endsWith("/timeline")) {
        return Response.json({ records: [
          { id: "active", identifier: "Active", name: "Active stage", type: "Stage", state: "inProgress" },
          { id: "job", name: "Build job", type: "Job", state: "completed" },
          { id: "task", name: "Test step", type: "Task", state: "completed" },
          { id: "missing", name: "Missing identifier", type: "Stage", state: "completed" },
          { id: "retry", identifier: "Deploy", name: "Deploy stage", type: "Stage", state: "completed" },
        ] });
      }
      return Response.json({ id: 100, name: "run", state: "completed" });
    }) as typeof fetch;
    const app = render(<PipelineTimeline target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", pipelineId: 7, runId: 100 }}
      run={{ id: 100, name: "run", state: "completed" }} active height={22}
      onBack={() => {}} onDownload={() => {}} onFocus={() => {}} onLockChange={(value) => { locked = value; }} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
    try {
      await waitFrame(app.lastFrame, "Active stage");
      await send("r");
      await waitFrame(app.lastFrame, "Only completed stages");
      await send("j");
      await send("r");
      await waitFrame(app.lastFrame, "Select a stage");
      await send("j");
      await send("r");
      await waitFrame(app.lastFrame, "Select a stage");
      await send("j");
      await send("r");
      await waitFrame(app.lastFrame, "no YAML identifier");
      expect(patches).toBe(0);
      expect(locked).toBe(false);
      await send("j");
      await send("r");
      await send("y");
      await waitFrame(app.lastFrame, "Stage retry permission denied");
      expect(app.lastFrame()).toContain("Check the run before retrying");
      expect(app.lastFrame()).toContain("Deploy stage");
      expect(app.lastFrame()).not.toContain("Rerun requested");
      expect(patches).toBe(1);
      expect(locked).toBe(false);
      await send("/");
      await send("r");
      await waitFrame(app.lastFrame, "Filter: r");
      expect(patches).toBe(1);
      await send(ESC);
    } finally {
      app.unmount();
      globalThis.fetch = savedFetch;
      if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
      else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
    }
  });

  test("scrolls complete timeline issues vertically and horizontally", async () => {
    let returned = false;
    const app = render(<Box width={32}>
      <PipelineTimelineDetails record={{ id: "task", name: "Test", type: "Task",
        issues: [{ type: "warning", message: `${"long ".repeat(15)}tail_marker` }, { type: "error", message: "second issue" }] }}
        height={10} active onBack={() => { returned = true; }} onFocus={() => {}} onLockChange={() => {}} />
    </Box>);
    try {
      await waitFrame(app.lastFrame, "Lines 1–4 of 9");
      app.stdin.write("G");
      await waitFrame(app.lastFrame, "second issue");
      expect(app.lastFrame()).toContain("Issues: 2");
      expect(app.lastFrame()).not.toContain("tail_marker");
      for (let i = 0; i < 7; i++) { app.stdin.write("l"); await Bun.sleep(30); }
      await waitFrame(app.lastFrame, "tail_marker");
      app.stdin.write("g");
      await waitFrame(app.lastFrame, "Lines 1–4 of 9");
      app.stdin.write("/");
      await Bun.sleep(40);
      app.stdin.write("tail_marker");
      await until(() => (app.lastFrame() ?? "").split("\n").some((line) => line.includes("tail_marker") && !line.includes("Search:")), "visible detail match");
      expect(app.lastFrame()).toContain("offset");
      app.stdin.write(ENTER);
      await Bun.sleep(40);
      app.stdin.write(ESC);
      await until(() => returned, "details back");
    } finally { app.unmount(); }
  });

  test("filters projects live by organization or project, and can cancel or clear the filter", async () => {
    process.env.ADOTUI_MOCK = "1";
    let returned = false;
    let quit = false;
    const orgs: AppData = { organizations: [
      ...data.organizations,
      { name: "fabrikam", organizationUrl: "https://dev.azure.com/fabrikam", projects: ["Production", "QA"], repositories: [] },
    ] };
    const app = render(<PipelineBrowser data={orgs} selectedOrgIndex={0} height={22}
      onBack={() => { returned = true; }} onQuit={() => { quit = true; }} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
    try {
      await waitFrame(app.lastFrame, "fabrikam / Production");
      await send("/");
      await send("FABRIKAM");
      await waitFrame(app.lastFrame, "Filter: FABRIKAM");
      expect(app.lastFrame()).toContain("fabrikam / Production");
      expect(app.lastFrame()).not.toContain("acme / empty");
      await send(ENTER);

      await send("/");
      for (let i = 0; i < "FABRIKAM".length; i++) await send("\x7f");
      await send("qP-no-match");
      await waitFrame(app.lastFrame, "No matching projects.");
      expect(returned).toBe(false);
      expect(quit).toBe(false);
      await send(ESC);
      await waitFrame(app.lastFrame, "Filter: FABRIKAM");
      expect(app.lastFrame()).toContain("fabrikam / Production");
      expect(app.lastFrame()).not.toContain("acme / empty");

      await send("/");
      for (let i = 0; i < "FABRIKAM".length; i++) await send("\x7f");
      await send("LEGACY");
      await waitFrame(app.lastFrame, "acme / legacy");
      expect(app.lastFrame()).not.toContain("fabrikam / Production");
      await send(ENTER);
      await waitFrame(app.lastFrame, "YAML pipelines — legacy");
      await send("/");
      for (let i = 0; i < "LEGACY".length; i++) await send("\x7f");
      await send(ENTER);
      await waitFrame(app.lastFrame, "acme / empty");
      expect(app.lastFrame()).toContain("fabrikam / Production");
    } finally { app.unmount(); }
  });

  test("searches the focused run history without changing the project filter", async () => {
    process.env.ADOTUI_MOCK = "1";
    let returned = false;
    let quit = false;
    const app = render(<PipelineBrowser data={data} selectedOrgIndex={0} height={22}
      onBack={() => { returned = true; }} onQuit={() => { quit = true; }} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
    try {
      await waitFrame(app.lastFrame, "Build and test");
      await send("\t");
      await send(ENTER);
      await waitFrame(app.lastFrame, "20261130.1");
      await send("/");
      await send("running");
      await waitFrame(app.lastFrame, "Filter: running");
      expect(app.lastFrame()).toContain("20261130.1");
      expect(app.lastFrame()).not.toContain("20261129.1");
      await send(ESC);
      await send("/");
      await send("qP");
      await waitFrame(app.lastFrame, "No matching runs.");
      expect(app.lastFrame()).toContain("acme / empty");
      expect(returned).toBe(false);
      expect(quit).toBe(false);
      await send(ESC);
      await waitFrame(app.lastFrame, "20261130.1");
      await send("/");
      await send("#100");
      await waitFrame(app.lastFrame, "Filter: #100");
      expect(app.lastFrame()).toContain("20261129.1");
      expect(app.lastFrame()).not.toContain("20261130.1");
      await send(ENTER);
      await send(ENTER);
      await waitFrame(app.lastFrame, "Build job");
      await send(ESC);
      await waitFrame(app.lastFrame, "Filter: #100");
      expect(app.lastFrame()).not.toContain("20261130.1");
      await send("/");
      for (let i = 0; i < 4; i++) await send("\x7f");
      await send(ENTER);
      await waitFrame(app.lastFrame, "20261130.1");
    } finally { app.unmount(); }
  });

  test("searches a collapsed timeline and its selected log", async () => {
    process.env.ADOTUI_MOCK = "1";
    const app = render(<PipelineBrowser data={data} selectedOrgIndex={0} height={22} onBack={() => {}} onQuit={() => {}} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
    try {
      await waitFrame(app.lastFrame, "Build and test");
      await send("\t");
      await send(ENTER);
      await waitFrame(app.lastFrame, "20261130.1");
      await send(ENTER);
      await waitFrame(app.lastFrame, "Run tests");
      await send("j");
      await send("k");
      await send(" ");
      await until(() => !(app.lastFrame() ?? "").includes("Run tests"), "collapsed stage");
      await send("/");
      await send("run tests");
      await waitFrame(app.lastFrame, "Run tests");
      expect(app.lastFrame()).toContain("Build job");
      expect(app.lastFrame()).toContain("acme / empty");
      await send(ENTER);
      await send(ENTER);
      await waitFrame(app.lastFrame, "Mock log 1");
      await send("/");
      await send("done");
      await waitFrame(app.lastFrame, "1/1");
      expect(app.lastFrame()).toContain("Done.");
      expect(app.lastFrame()).toContain("acme / empty");
      await send(ENTER);
      await send(ESC);
      await waitFrame(app.lastFrame, "Filter: run tests");
    } finally { app.unmount(); }
  });

  test("does not fetch intermediate project selections while typing a filter", async () => {
    const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
    const savedFetch = globalThis.fetch;
    delete process.env.ADOTUI_MOCK;
    process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
    const paths: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      paths.push(new URL(String(input)).pathname);
      return Response.json({ value: [] });
    }) as typeof fetch;
    const app = render(<PipelineBrowser data={data} selectedOrgIndex={0} height={22} onBack={() => {}} onQuit={() => {}} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
    try {
      await until(() => paths.length === 1, "initial project request");
      await send("/");
      await send("legacy");
      await waitFrame(app.lastFrame, "acme / legacy");
      expect(paths).toHaveLength(1);
      await send(ENTER);
      await until(() => paths.length === 2, "filtered project request");
      expect(paths[1]).toContain("/legacy/");
    } finally {
      app.unmount();
      globalThis.fetch = savedFetch;
      if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
      else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
    }
  });

  test("ignores an earlier project's response after switching projects", async () => {
    const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
    const savedFetch = globalThis.fetch;
    delete process.env.ADOTUI_MOCK;
    process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
    let resolveOld: ((response: Response) => void) | undefined;
    globalThis.fetch = (async (input: string | URL | Request) => {
      if (new URL(String(input)).pathname.includes("/empty/")) {
        return new Promise<Response>((resolve) => { resolveOld = resolve; });
      }
      return Response.json({ value: [{ id: 2, name: "New project pipeline", folder: "\\", configuration: { type: "yaml" } }] });
    }) as typeof fetch;
    const app = render(<PipelineBrowser data={data} selectedOrgIndex={0} height={22} onBack={() => {}} onQuit={() => {}} />);
    try {
      await until(() => resolveOld !== undefined, "first project request");
      app.stdin.write(DOWN);
      await waitFrame(app.lastFrame, "New project pipeline");
      resolveOld!(Response.json({ value: [{ id: 1, name: "Stale pipeline", configuration: { type: "yaml" } }] }));
      await Bun.sleep(70);
      expect(app.lastFrame()).not.toContain("Stale pipeline");
    } finally {
      app.unmount();
      globalThis.fetch = savedFetch;
      if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
      else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
    }
  });

  test("browses folders and searches pipeline names and paths", async () => {
    process.env.ADOTUI_MOCK = "1";
    let returned = false;
    let quit = false;
    const app = render(<PipelineBrowser data={data} selectedOrgIndex={0} height={22}
      onBack={() => { returned = true; }} onQuit={() => { quit = true; }} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
    try {
      await waitFrame(app.lastFrame, "Integration tests");
      expect(app.lastFrame()).toContain("delivery/ (2)");
      expect(app.lastFrame()).toContain("ci/ (1)");
      await send("\t");
      await send(DOWN);
      await send(" ");
      expect(app.lastFrame()).not.toContain("Integration tests");
      expect(app.lastFrame()).not.toContain("Deploy");

      await send("/");
      await send("CI/INTEGRATION");
      await waitFrame(app.lastFrame, "Integration tests");
      expect(app.lastFrame()).toContain("delivery/ (1)");
      expect(app.lastFrame()).toContain("ci/ (1)");
      expect(app.lastFrame()).not.toContain("Build and test");
      await send(ENTER);
      await send(ENTER);
      await waitFrame(app.lastFrame, "integration-run");
      await send(ESC);
      await waitFrame(app.lastFrame, "Filter: CI/INTEGRATION");

      await send("/");
      await send("qP");
      await waitFrame(app.lastFrame, "No matching pipelines.");
      expect(returned).toBe(false);
      expect(quit).toBe(false);
      await send(ESC);
      await waitFrame(app.lastFrame, "Integration tests");
      expect(app.lastFrame()).toContain("Filter: CI/INTEGRATION");
      await send("/");
      for (let i = 0; i < "CI/INTEGRATION".length; i++) await send("\x7f");
      await send(ENTER);
      await waitFrame(app.lastFrame, "Build and test");
      expect(app.lastFrame()).toContain("Integration tests");
    } finally { app.unmount(); }
  });

  test("navigates definitions, runs, hierarchy and selectable logs", async () => {
    process.env.ADOTUI_MOCK = "1";
    let returned = false;
    const app = render(<PipelineBrowser data={data} selectedOrgIndex={0} height={22} onBack={() => { returned = true; }} onQuit={() => {}} />);
    try {
      await waitFrame(app.lastFrame, "Build and test");
      app.stdin.write("\t");
      await Bun.sleep(50);
      app.stdin.write(ENTER);
      await waitFrame(app.lastFrame, "20261130.1");
      app.stdin.write(ENTER);
      await waitFrame(app.lastFrame, "Build job");
      app.stdin.write(DOWN);
      await Bun.sleep(40);
      app.stdin.write(DOWN);
      await Bun.sleep(40);
      app.stdin.write(ENTER);
      await waitFrame(app.lastFrame, "Running tests");
      app.stdin.write(ESC);
      await waitFrame(app.lastFrame, "Build job");
      app.stdin.write("P");
      await until(() => returned, "return to PR mode");
    } finally { app.unmount(); }
  });

  test("requires confirmation before cancelling the selected run", async () => {
    process.env.ADOTUI_MOCK = "1";
    const app = render(<PipelineBrowser data={data} selectedOrgIndex={0} height={22} onBack={() => {}} onQuit={() => {}} />);
    try {
      await waitFrame(app.lastFrame, "Build and test");
      app.stdin.write("\t");
      await Bun.sleep(50);
      app.stdin.write(ENTER);
      await waitFrame(app.lastFrame, "20261130.1");
      app.stdin.write("c");
      await waitFrame(app.lastFrame, "Cancel 20261130.1");
      app.stdin.write("y");
      await waitFrame(app.lastFrame, "canceled");
    } finally { app.unmount(); }
  });

  test("queues a pipeline with typed form fields", async () => {
    process.env.ADOTUI_MOCK = "1";
    const app = render(<PipelineBrowser data={data} selectedOrgIndex={0} height={22} onBack={() => {}} onQuit={() => {}} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(40); };
    try {
      await waitFrame(app.lastFrame, "Build and test");
      await send("\t");
      await send("n");
      await waitFrame(app.lastFrame, "Run Build and test");
      await send("feature/a");
      await waitFrame(app.lastFrame, "Configuration (string): Release");
      await send("\t");
      await send("\t");
      await send("\t");
      await send(ENTER);
      await send("count");
      await send("\t");
      await send(" ");
      await send("\t");
      await send("3");
      await send("\t");
      await send("\t");
      await send(ENTER);
      await send("env");
      await send("\t");
      await send("test");
      await send("\t");
      await send("\t");
      await send(ENTER);
      await waitFrame(app.lastFrame, "Run Build and test? y/n");
      await send("y");
      await waitFrame(app.lastFrame, "Mock run");
    } finally { app.unmount(); }
  });

  test("downloads ZIPs and asks before overwriting an existing file", async () => {
    process.env.ADOTUI_MOCK = "1";
    const dir = await mkdtemp(join(tmpdir(), "adotui-pipeline-"));
    const path = join(dir, "logs.zip");
    await Bun.write(path, "existing");
    const app = render(<PipelineDownload target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", pipelineId: 1, runId: 101 }} onBack={() => {}} />);
    try {
      await waitFrame(app.lastFrame, "Destination:");
      for (let i = 0; i < "run-101-logs.zip".length; i++) app.stdin.write("\x7f");
      app.stdin.write(path);
      await waitFrame(app.lastFrame, path);
      app.stdin.write(ENTER);
      await waitFrame(app.lastFrame, "File exists");
      expect(await Bun.file(path).text()).toBe("existing");
      app.stdin.write("y");
      await waitFrame(app.lastFrame, "Saved:");
      expect((await Bun.file(path).arrayBuffer()).byteLength).toBeGreaterThan(0);
    } finally {
      app.unmount();
      await rm(dir, { recursive: true, force: true });
    }
  });

  test("submits typed run fields once, even after repeated confirmation", async () => {
    const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
    const savedFetch = globalThis.fetch;
    delete process.env.ADOTUI_MOCK;
    process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
    let resolvePost: ((response: Response) => void) | undefined;
    let posts = 0;
    let body: unknown;
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json({ repository: { type: "GitHub" } });
      posts += 1;
      body = JSON.parse(String(init.body));
      return new Promise<Response>((resolve) => { resolvePost = resolve; });
    }) as typeof fetch;
    let queued = false;
    const app = render(<PipelineRunForm target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", pipelineId: 7 }}
      name="test" height={22} onCancel={() => {}} onQueued={() => { queued = true; }} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(35); };
    try {
      await waitFrame(app.lastFrame, "Run test");
      await send("feature/a");
      await waitFrame(app.lastFrame, "Parameters unavailable:");
      await send("\t");
      await send(ENTER);
      await send("count");
      await send("\t");
      await send(" ");
      await send("\t");
      await send("3");
      await send("\t");
      await send("\t");
      await send(ENTER);
      await send("env");
      await send("\t");
      await send("j");
      await send("k");
      await send("\t");
      await send("\t");
      await send(ENTER);
      await waitFrame(app.lastFrame, "Run test? y/n");
      app.stdin.write("y");
      app.stdin.write("y");
      await until(() => resolvePost !== undefined, "queue request");
      await Bun.sleep(80);
      expect(posts).toBe(1);
      expect(body).toEqual({
        resources: { repositories: { self: { refName: "refs/heads/feature/a" } } },
        templateParameters: { count: 3 },
        variables: { env: { value: "jk" } },
      });
      resolvePost!(Response.json({ id: 8, name: "queued", state: "inProgress" }));
      await until(() => queued, "queue success");
    } finally {
      app.unmount();
      globalThis.fetch = savedFetch;
      if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
      else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
    }
  });

  test("loads selected branch parameters and queues only changed values", async () => {
    const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
    const savedFetch = globalThis.fetch;
    delete process.env.ADOTUI_MOCK;
    process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
    let resolveMain: ((response: Response) => void) | undefined;
    let body: unknown;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      if (init?.method === "POST") {
        body = JSON.parse(String(init.body));
        return Response.json({ id: 8, name: "queued", state: "inProgress" });
      }
      if (url.pathname.endsWith("/build/definitions/7")) {
        return Response.json({ repository: { id: "repo", type: "TfsGit", defaultBranch: "refs/heads/main" }, process: { yamlFilename: "/pipeline.yml" } });
      }
      if (url.pathname.endsWith("/items")) {
        if (url.searchParams.get("versionDescriptor.version") === "main") {
          return new Promise<Response>((resolve) => { resolveMain = resolve; });
        }
        return new Response("parameters:\n- name: configuration\n  displayName: Configuration\n  type: string\n  default: Release\n  values: [Release, Debug]\n- name: runTests\n  type: boolean\n  default: true\n");
      }
      return Response.json({ value: [] });
    }) as typeof fetch;
    let queued = false;
    const app = render(<PipelineRunForm target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", pipelineId: 7 }}
      name="test" height={22} onCancel={() => {}} onQueued={() => { queued = true; }} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(45); };
    try {
      await until(() => resolveMain !== undefined, "default branch YAML request");
      await send("feature/");
      await send("j");
      await send("k");
      await waitFrame(app.lastFrame, "Configuration (string): Release [default]");
      expect(app.lastFrame()).toContain("runTests (boolean): true [default]");
      resolveMain!(new Response("parameters:\n- name: stale\n  type: string\n  default: old\n"));
      await Bun.sleep(60);
      expect(app.lastFrame()).not.toContain("stale");
      await send("\t");
      await send(" ");
      await waitFrame(app.lastFrame, "Configuration (string): Debug");
      await send("\x1b[Z");
      await send("\x1b[Z");
      await send(ENTER);
      await waitFrame(app.lastFrame, "Run test? y/n");
      await send("y");
      await until(() => queued, "queue success");
      expect(body).toEqual({
        resources: { repositories: { self: { refName: "refs/heads/feature/jk" } } },
        templateParameters: { configuration: "Debug" },
        variables: {},
      });
    } finally {
      app.unmount();
      globalThis.fetch = savedFetch;
      if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
      else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
    }
  });

  test("selects several string-list options with keyboard and mouse", async () => {
    const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
    const savedFetch = globalThis.fetch;
    delete process.env.ADOTUI_MOCK;
    process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
    let body: unknown;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      if (init?.method === "POST") {
        body = JSON.parse(String(init.body));
        return Response.json({ id: 8, name: "queued", state: "inProgress" });
      }
      if (url.pathname.endsWith("/build/definitions/7")) {
        return Response.json({ repository: { id: "owner/repo", type: "GitHub", defaultBranch: "refs/heads/main" }, process: { yamlFilename: "pipeline.yml" } });
      }
      return new Response(`parameters:
- name: regions
  type: stringList
  default: [east]
  values: [east, west, central]
- name: zones
  type: stringList
  values: [alpha, beta]
- name: untouched
  type: stringList
  default: [keep]
  values: [keep, other]
`);
    }) as typeof fetch;
    let queued = false;
    const Form = () => {
      useMouseInput(true);
      return <PipelineRunForm target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", pipelineId: 7 }}
        name="test" height={28} onCancel={() => {}} onQueued={() => { queued = true; }} />;
    };
    const app = render(<Form />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(45); };
    try {
      await waitFrame(app.lastFrame, "[x] east");
      expect(app.lastFrame()).toContain("[ ] west");
      expect(app.lastFrame()).toContain("[ ] central");
      expect(app.lastFrame()).toContain("[?] alpha");
      await send("\t");
      await send("j");
      await send(" ");
      await waitFrame(app.lastFrame, "[ ] east");
      await send("j");
      await send(" ");
      await waitFrame(app.lastFrame, "[x] west");
      const lines = app.lastFrame()!.split("\n");
      const row = lines.findIndex((line) => line.includes("central"));
      const col = lines[row]!.indexOf("central");
      await send(`\x1b[<0;${col + 1};${row + 1}M\x1b[<0;${col + 1};${row + 1}m`);
      await waitFrame(app.lastFrame, "[x] central");
      await send("j");
      await send("j");
      await send(" ");
      await send("j");
      await send(ENTER);
      await send("k");
      await send(" ");
      await waitFrame(app.lastFrame, "[ ] alpha");
      expect(app.lastFrame()).toContain("[x] beta");
      for (let i = 0; i < 8 && !(app.lastFrame() ?? "").includes("▸ Run pipeline"); i++) await send(DOWN);
      await waitFrame(app.lastFrame, "▸ Run pipeline");
      await send(ENTER);
      await waitFrame(app.lastFrame, "Run test? y/n");
      await send("y");
      await until(() => queued, "queue success");
      expect(body).toEqual({ templateParameters: { regions: ["west", "central"], zones: ["beta"] }, variables: {} });
    } finally {
      app.unmount();
      globalThis.fetch = savedFetch;
      if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
      else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
    }
  });

  test("scrolls through string-list options in a short form", async () => {
    const savedPat = process.env.AZURE_DEVOPS_EXT_PAT;
    const savedFetch = globalThis.fetch;
    delete process.env.ADOTUI_MOCK;
    process.env.AZURE_DEVOPS_EXT_PAT = "test-pat";
    globalThis.fetch = (async (input: string | URL | Request) => {
      if (new URL(String(input)).pathname.endsWith("/build/definitions/7")) {
        return Response.json({ repository: { id: "owner/repo", type: "GitHub", defaultBranch: "main" }, process: { yamlFilename: "pipeline.yml" } });
      }
      return new Response("parameters:\n- name: regions\n  type: stringList\n  default: [first]\n  values: [first, second, third, fourth, fifth, sixth]\n");
    }) as typeof fetch;
    const app = render(<PipelineRunForm target={{ organizationUrl: "https://dev.azure.com/acme", project: "p", pipelineId: 7 }}
      name="test" height={11} onCancel={() => {}} onQueued={() => {}} />);
    const send = async (value: string) => { app.stdin.write(value); await Bun.sleep(45); };
    try {
      await waitFrame(app.lastFrame, "regions (stringList)");
      expect(app.lastFrame()).toContain("↓");
      await send("\t");
      for (let i = 0; i < 6; i++) await send(DOWN);
      await waitFrame(app.lastFrame, "[ ] sixth");
      expect(app.lastFrame()).toContain("↑");
      await send(" ");
      await waitFrame(app.lastFrame, "[x] sixth");
    } finally {
      app.unmount();
      globalThis.fetch = savedFetch;
      if (savedPat === undefined) delete process.env.AZURE_DEVOPS_EXT_PAT;
      else process.env.AZURE_DEVOPS_EXT_PAT = savedPat;
    }
  });
});

describe("pipeline input and timeline", () => {
  test("shows distinct status badges and handles missing or invalid dates", () => {
    const run = { id: 1, name: "test", state: "completed" };
    expect(runBadge({ ...run, result: "succeeded" })).toEqual({ symbol: glyph.check, label: "succeeded", color: palette.ok });
    expect(runBadge({ ...run, result: "failed" })).toEqual({ symbol: glyph.cross, label: "failed", color: palette.danger });
    expect(runBadge({ ...run, result: "partiallySucceeded" })).toEqual({ symbol: glyph.pending, label: "partial", color: palette.warn });
    expect(runBadge({ result: "succeededWithIssues" })).toEqual({ symbol: glyph.pending, label: "partial", color: palette.warn });
    expect(runBadge({}).label).toBe("unknown");
    expect(runBadge({ ...run, state: "inProgress", result: "unknown" })).toEqual({ symbol: glyph.clock, label: "running", color: palette.info });
    expect(runBadge({ ...run, state: "queued", result: "unknown" }).label).toBe("queued");
    expect(runCreated(undefined)).toBe("—");
    expect(runCreated("invalid")).toBe("invalid");
    expect(runCreated("2026-11-30T11:00:00+11:00")).toBe("2026-11-30 00:00Z");
  });

  test("finds timeline matches under collapsed nodes and retains orphaned and cyclic records", () => {
    const records = [
      { id: "stage", name: "Build", type: "Stage" },
      { id: "job", parentId: "stage", name: "Compile", type: "Job", state: "inProgress" },
      { id: "task", parentId: "job", name: "Run tests", type: "Task", issues: [{ message: "Flaky test" }] },
      { id: "orphan", parentId: "missing", name: "Orphan", type: "Job" },
      { id: "cycle1", parentId: "cycle2", name: "Cycle one", type: "Job" },
      { id: "cycle2", parentId: "cycle1", name: "Cycle two", type: "Task" },
    ];
    expect(filteredTimelineRows(records, new Set(["stage"]), "flaky").map((row) => row.record.id)).toEqual(["stage", "job", "task"]);
    expect(filteredTimelineRows(records, new Set(["stage"]), "running").map((row) => row.record.id)).toEqual(["stage", "job"]);
    expect(filteredTimelineRows(records, new Set(), "orphan").map((row) => row.record.id)).toEqual(["orphan"]);
    expect(filteredTimelineRows(records, new Set(), "cycle two").map((row) => row.record.id)).toEqual(["cycle1", "cycle2"]);
    expect(filteredTimelineRows(records, new Set(), "no match")).toEqual([]);
  });

  test("builds root and nested folders, handles collapsed paths and filters by folder", () => {
    const pipelines = [
      { id: 1, name: "root", folder: "\\" },
      { id: 2, name: "child", folder: "\\team\\ci" },
      { id: 3, name: "deploy", folder: "/team/" },
      { id: 4, name: "other", folder: "\\other\\ci" },
    ];
    const rows = pipelineTreeRows(pipelines, "", new Set());
    expect(rows.map((row) => [row.key, row.depth])).toEqual([
      ["pipeline:1", 0], ["folder:other", 0], ["folder:other/ci", 1], ["pipeline:4", 2],
      ["folder:team", 0], ["pipeline:3", 1], ["folder:team/ci", 1], ["pipeline:2", 2],
    ]);
    expect(pipelineTreeRows(pipelines, "", new Set(["team"])).map((row) => row.key)).toEqual([
      "pipeline:1", "folder:other", "folder:other/ci", "pipeline:4", "folder:team",
    ]);
    expect(pipelineTreeRows(pipelines, "TEAM/CI CHILD", new Set()).map((row) => row.key)).toEqual([
      "folder:team", "folder:team/ci", "pipeline:2",
    ]);
  });

  test("warns exactly at Azure's run history limit", () => {
    expect(historyLimitWarning(9_999)).toBe("");
    expect(historyLimitWarning(10_000)).toContain("10,000");
  });

  test("preserves typed parameters and non-secret variables", () => {
    expect(buildRunOptions("main", [
      { name: "flag", kind: "boolean", value: "false" },
      { name: "count", kind: "number", value: "3" },
      { name: "list", kind: "json", value: "[1,2]" },
    ], [{ name: "env", value: "test" }])).toEqual({
      branch: "main", templateParameters: { flag: false, count: 3, list: [1, 2] }, variables: { env: { value: "test" } },
    });

    expect(() => buildRunOptions("", [{ name: "x", kind: "boolean", value: "maybe" }], [])).toThrow("true or false");
    expect(() => buildRunOptions("", [{ name: "x", kind: "json", value: "{" }], [])).toThrow("valid JSON");
    expect(() => buildRunOptions("", [], [{ name: "x", value: "a" }, { name: "x", value: "b" }])).toThrow("Duplicate");
  });

  test("keeps declared defaults on Azure and validates parameter overrides", () => {
    const definition = { name: "region", displayName: "Region", type: "string", hasDefault: true, defaultValue: "east", values: ["east", "west"] };
    const field = { definition, value: "east", changed: false };
    expect(buildRunOptions("", [], [], [field]).templateParameters).toEqual({});
    expect(buildRunOptions("", [], [], [{ ...field, value: "west", changed: true }]).templateParameters).toEqual({ region: "west" });
    expect(() => buildRunOptions("", [], [], [{ ...field, value: "north", changed: true }])).toThrow("allowed values");
    const required = { definition: { ...definition, name: "count", type: "number", hasDefault: false, values: [] }, value: "", changed: false };
    expect(() => buildRunOptions("", [], [], [required])).toThrow("requires a value");
    expect(buildRunOptions("", [], [], [{ ...required, value: "0", changed: true }]).templateParameters).toEqual({ count: 0 });
    const list = { definition: { ...definition, name: "regions", type: "stringList" }, value: '["east","west"]', changed: true };
    expect(buildRunOptions("", [], [], [list]).templateParameters).toEqual({ regions: ["east", "west"] });
    expect(buildRunOptions("", [], [], [{ ...list, value: "[]" }]).templateParameters).toEqual({ regions: [] });
    expect(() => buildRunOptions("", [], [], [{ ...list, value: '["north"]' }])).toThrow("not allowed");
    expect(() => buildRunOptions("", [{ name: "region", kind: "string", value: "x" }], [], [field])).toThrow("Duplicate");
  });

  test("does not overwrite an invalid string-list default while selecting an option", () => {
    const item = {
      definition: { name: "regions", displayName: "Regions", type: "stringList", hasDefault: true, defaultValue: "invalid", values: ["east"] },
      value: "invalid", changed: false,
    };
    expect(stringListSelection(item).kind).toBe("invalid");
    expect(() => toggleStringListOption(item, "east")).toThrow("needs a JSON array");
  });

  test("keeps orphaned and cyclic records and hides collapsed descendants", () => {
    const records = [
      { id: "s", type: "Stage", name: "stage" },
      { id: "j", parentId: "s", type: "Job", name: "job" },
      { id: "t", parentId: "j", type: "Task", name: "task" },
      { id: "o", parentId: "missing", type: "Task", name: "orphan" },
      { id: "a", parentId: "b", type: "Task", name: "a" },
      { id: "b", parentId: "a", type: "Task", name: "b" },
    ];
    expect(timelineRows(records, new Set()).map((row) => row.record.id)).toEqual(["s", "j", "t", "o", "a", "b"]);
    expect(timelineRows(records, new Set(["s"])).map((row) => row.record.id)).toEqual(["s", "o", "a", "b"]);
  });

  test("strips terminal control sequences from logs", () => {
    expect(safeLogLines("ok\x1b[31mred\x1b[0m\x07\nnext")).toEqual(["okred", "next"]);
  });
});
