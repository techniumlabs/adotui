import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { cancelPipelineRun, getRunLogsZip, getRunTimeline, listPipelineHistory, listYamlPipelines, queuePipeline } from "../src/data/azurePipelines";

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

  test("rejects a response that is not a ZIP", async () => {
    globalThis.fetch = (async (_input: string | URL | Request) => new Response("not a zip")) as typeof fetch;
    await expect(getRunLogsZip({ ...target, runId: 12 })).rejects.toThrow("did not return a ZIP");
  });
});
