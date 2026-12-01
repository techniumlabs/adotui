import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { cancelPipelineRun, getPipelineRun, getRunLogsZip, getRunTimeline, listPipelineHistory, listYamlPipelines, queuePipeline, rerunPipelineStage } from "../src/data/azurePipelines";

const originalFetch = globalThis.fetch;
const target = { organizationUrl: "https://dev.azure.com/acme", project: "test project", pipelineId: 7 };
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

describe("YAML pipelines", () => {
  test("pages definitions and resolves missing configuration before filtering", async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/pipelines/2")) {
        return Response.json({ id: 2, name: "classic", configuration: { type: "designerJson" } });
      }
      if (url.searchParams.has("continuationToken")) {
        return Response.json({ value: [{ id: 3, name: "second", configuration: { type: "yaml" } }] });
      }
      return Response.json({ value: [{ id: 1, name: "first", configuration: { type: "yaml" } }, { id: 2, name: "classic" }] }, {
        headers: { "x-ms-continuationtoken": "next" },
      });
    }) as typeof fetch;
    expect((await listYamlPipelines(target)).map((pipeline) => pipeline.id)).toEqual([1, 3]);
  });

  test("surfaces an incomplete run-list response", async () => {
    globalThis.fetch = (async (_input: string | URL | Request) => Response.json({})) as typeof fetch;
    await expect(listPipelineHistory(target)).rejects.toThrow("missing its value");
  });

  test("does not silently hide pipelines with an unknown configuration", async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      if (new URL(String(input)).pathname.endsWith("/pipelines/1")) {
        return Response.json({ id: 1, name: "unclassified", configuration: { type: "unknown" } });
      }
      return Response.json({ value: [{ id: 1, name: "unclassified", configuration: { type: "unknown" } }] });
    }) as typeof fetch;
    await expect(listYamlPipelines(target)).rejects.toThrow("no known configuration type");
  });

  test("queues the chosen branch and typed values and cancels the exact run", async () => {
    const requests: { url: string; method: string | undefined; body: unknown }[] = [];
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      requests.push({ url: String(input), method: init?.method, body: JSON.parse(String(init?.body)) });
      return Response.json({ id: 12 });
    }) as typeof fetch;
    await queuePipeline(target, { branch: "feature/a", templateParameters: { enabled: true }, variables: { env: { value: "test" } } });
    await cancelPipelineRun({ ...target, runId: 12 });
    expect(requests[0]?.body).toEqual({
      resources: { repositories: { self: { refName: "refs/heads/feature/a" } } },
      templateParameters: { enabled: true },
      variables: { env: { value: "test" } },
    });
    expect(requests[1]?.url).toContain("/build/builds/12");
    expect(requests[1]?.method).toBe("PATCH");
    expect(requests[1]?.body).toEqual({ status: "cancelling" });
  });

  test("requests an authenticated binary ZIP without decoding it as text", async () => {
    let headers: RequestInit["headers"];
    globalThis.fetch = (async (_input: string | URL | Request, init?: RequestInit) => {
      headers = init?.headers;
      return new Response(new Uint8Array([0x50, 0x4b, 0xff]), { headers: { "content-type": "application/zip" } });
    }) as typeof fetch;
    expect(await getRunLogsZip({ ...target, runId: 12 })).toEqual(new Uint8Array([0x50, 0x4b, 0xff]));
    expect(new Headers(headers).get("accept")).toBe("application/zip");
    expect(new Headers(headers).get("authorization")).toStartWith("Basic ");
  });

  test("reruns all jobs of the exact stage in the existing run", async () => {
    let request: { url: string; init?: RequestInit } | undefined;
    globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
      request = { url: String(input), init };
      return new Response(null, { status: 200 });
    }) as typeof fetch;
    await rerunPipelineStage({ ...target, runId: 12, stageRefName: "Build / tests" });
    expect(request?.url).toBe("https://dev.azure.com/acme/test%20project/_apis/build/builds/12/stages/Build%20%2F%20tests?api-version=7.1");
    expect(request?.init?.method).toBe("PATCH");
    expect(JSON.parse(String(request?.init?.body))).toEqual({ state: "retry", forceRetryAllJobs: true });
    expect(new Headers(request?.init?.headers).get("authorization")).toStartWith("Basic ");
  });

  test("does not replay a stage retry after an ambiguous failure", async () => {
    for (const failure of ["server", "connection"]) {
      let calls = 0;
      globalThis.fetch = (async (_input: string | URL | Request) => {
        calls++;
        if (failure === "connection") throw new Error("socket closed");
        return Response.json({ message: "Stage retry failed" }, { status: 503 });
      }) as typeof fetch;
      await expect(rerunPipelineStage({ ...target, runId: 12, stageRefName: "Build" })).rejects.toThrow(
        failure === "connection" ? "socket closed" : "Stage retry failed",
      );
      expect(calls).toBe(1);
    }
  });

  test("rejects a missing stage identifier before making a request", async () => {
    let calls = 0;
    globalThis.fetch = (async (_input: string | URL | Request) => { calls++; return Response.json({}); }) as typeof fetch;
    await expect(rerunPipelineStage({ ...target, runId: 12, stageRefName: " " })).rejects.toThrow("no YAML identifier");
    expect(calls).toBe(0);
  });

  test("mock stage retries update the same run and advance the stage attempt", async () => {
    process.env.ADOTUI_MOCK = "1";
    const queued = await queuePipeline(target, { templateParameters: {}, variables: {} });
    const runTarget = { ...target, runId: queued.id };
    await cancelPipelineRun(runTarget);
    expect((await getRunTimeline(runTarget))[0]?.state).toBe("completed");
    await rerunPipelineStage({ ...runTarget, stageRefName: "Build" });
    expect((await getPipelineRun(runTarget)).id).toBe(queued.id);
    expect((await getPipelineRun(runTarget)).state).toBe("inProgress");
    expect((await getRunTimeline(runTarget))[0]).toMatchObject({ identifier: "Build", attempt: 2, state: "inProgress" });
    await cancelPipelineRun(runTarget);
    await rerunPipelineStage({ ...runTarget, stageRefName: "Build" });
    const records = await getRunTimeline(runTarget);
    expect(records.filter((record) => record.type === "Stage").map((record) => record.attempt)).toEqual([3, 2, 1]);
    expect(records.filter((record) => record.log).map((record) => record.log?.id)).toEqual([3, 2, 1]);
  });

  test("loads nested timelines and attaches root records to their owner", async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith("/timeline/child")) {
        return Response.json({ id: "child", records: [{ id: "task", name: "test", type: "Task", details: { id: "main" } }] });
      }
      return Response.json({ id: "main", records: [{ id: "job", name: "job", type: "Job", details: { id: "child" } }] });
    }) as typeof fetch;
    const records = await getRunTimeline({ ...target, runId: 12 });
    expect(records.map((record) => [record.id, record.parentId])).toEqual([["job", undefined], ["task", "job"]]);
  });

  test("loads every previous stage subtree once and keeps reused IDs and logs separate", async () => {
    const calls: string[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const path = new URL(String(input)).pathname;
      calls.push(path);
      if (path.endsWith("/timeline/steps-2")) {
        return Response.json({ id: "steps-2", records: [{ id: "task", name: "Run tests", type: "Task", log: { id: 21 } }] });
      }
      if (path.endsWith("/timeline/old-1")) {
        return Response.json({ id: "old-1", records: [
          { id: "stage", identifier: "Build", name: "Build", type: "Stage", attempt: 1, result: "failed" },
          { id: "job", parentId: "stage", name: "Job", type: "Job", log: { id: 11 } },
          { id: "unrelated", name: "Deploy", type: "Stage" },
        ] });
      }
      if (path.endsWith("/timeline/old-2")) {
        return Response.json({ id: "old-2", records: [
          { id: "stage", identifier: "Build", name: "Build", type: "Stage", attempt: 2, result: "failed",
            previousAttempts: [{ attempt: 1, recordId: "stage", timelineId: "old-1" }] },
          { id: "job", parentId: "stage", name: "Job", type: "Job", log: { id: 20 }, details: { id: "steps-2" } },
          { id: "unrelated", name: "Deploy", type: "Stage" },
        ] });
      }
      return Response.json({ id: "main", records: [
        { id: "stage", identifier: "Build", name: "Build", type: "Stage", attempt: 3, result: "succeeded",
          previousAttempts: [{ attempt: 2, recordId: "stage", timelineId: "old-2" }, { attempt: 1, recordId: "stage", timelineId: "old-1" }] },
        { id: "job", parentId: "stage", name: "Job", type: "Job", log: { id: 30 },
          previousAttempts: [{ attempt: 2, recordId: "job", timelineId: "old-2" }] },
      ] });
    }) as typeof fetch;
    const records = await getRunTimeline({ ...target, runId: 12 });
    expect(calls).toHaveLength(4);
    expect(new Set(records.map((record) => record.id)).size).toBe(records.length);
    expect(records.filter((record) => record.type === "Stage").map((record) =>
      [record.attempt, record.result, !!record.isPreviousAttempt])).toEqual([[3, "succeeded", false], [2, "failed", true], [1, "failed", true]]);
    const stage2 = records.find((record) => record.type === "Stage" && record.attempt === 2)!;
    const job2 = records.find((record) => record.log?.id === 20)!;
    const task2 = records.find((record) => record.log?.id === 21)!;
    expect(job2.parentId).toBe(stage2.id);
    expect(task2.parentId).toBe(job2.id);
    expect(task2.isPreviousAttempt).toBe(true);
    expect(task2.attempt).toBe(2);
    expect(records.find((record) => record.log?.id === 11)?.parentId).toBe(
      records.find((record) => record.type === "Stage" && record.attempt === 1)?.id,
    );
    expect(records.some((record) => record.name === "Deploy")).toBe(false);
  });

  test("keeps a job-only previous attempt attached to the current stage and terminates cyclic references", async () => {
    let calls = 0;
    globalThis.fetch = (async (input: string | URL | Request) => {
      calls++;
      if (new URL(String(input)).pathname.endsWith("/timeline/old")) {
        return Response.json({ id: "old", records: [
          { id: "job", parentId: "stage", name: "Job", type: "Job", attempt: 1,
            previousAttempts: [{ attempt: 1, recordId: "job", timelineId: "old" }] },
        ] });
      }
      return Response.json({ id: "main", records: [
        { id: "stage", name: "Build", type: "Stage" },
        { id: "job", parentId: "stage", name: "Job", type: "Job", attempt: 2,
          previousAttempts: [{ attempt: 1, recordId: "job", timelineId: "old" }] },
      ] });
    }) as typeof fetch;
    const records = await getRunTimeline({ ...target, runId: 12 });
    expect(calls).toBe(2);
    expect(records).toHaveLength(3);
    expect(records.find((record) => record.isPreviousAttempt)?.parentId).toBe("stage");
  });

  test("surfaces missing historical records instead of dropping an attempt", async () => {
    globalThis.fetch = (async (input: string | URL | Request) => {
      if (new URL(String(input)).pathname.endsWith("/timeline/old")) return Response.json({ id: "old", records: [] });
      return Response.json({ records: [
        { id: "stage", name: "Build", type: "Stage", previousAttempts: [{ attempt: 1, recordId: "missing-stage", timelineId: "old" }] },
      ] });
    }) as typeof fetch;
    await expect(getRunTimeline({ ...target, runId: 12 })).rejects.toThrow("missing record missing-stage");
  });

  test("rejects a response that is not a ZIP", async () => {
    globalThis.fetch = (async (_input: string | URL | Request) => new Response("not a zip")) as typeof fetch;
    await expect(getRunLogsZip({ ...target, runId: 12 })).rejects.toThrow("did not return a ZIP");
  });
});
