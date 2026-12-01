import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { loadPipelineParameters, parsePipelineParameters } from "../src/data/pipelineParameters";

const originalFetch = globalThis.fetch;
const target = { organizationUrl: "https://dev.azure.com/acme", project: "project", pipelineId: 7 };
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

describe("pipeline parameter discovery", () => {
  test("parses declared types, choices, complex defaults and missing defaults", () => {
    const items = parsePipelineParameters(`
parameters:
- name: region
  displayName: Region
  type: string
  default: west
  values: [east, west]
- name: runTests
  type: boolean
  default: false
- name: config
  type: object
  default: { retries: 3 }
- name: required
  type: number
steps: []
`);
    expect(items.map((item) => [item.name, item.type, item.hasDefault, item.defaultValue, item.values])).toEqual([
      ["region", "string", true, "west", ["east", "west"]],
      ["runTests", "boolean", true, false, []],
      ["config", "object", true, { retries: 3 }, []],
      ["required", "number", false, undefined, []],
    ]);
    expect(items[0]?.displayName).toBe("Region");
    expect(parsePipelineParameters("steps: []")).toEqual([]);
    expect(() => parsePipelineParameters("parameters: {bad: value}")).toThrow("must be a list");
  });

  test("reads YAML from the selected branch and escapes its path", async () => {
    const urls: URL[] = [];
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = new URL(String(input)); urls.push(url);
      if (url.pathname.endsWith("/build/definitions/7")) {
        return Response.json({ repository: { id: "repo id", type: "TfsGit", defaultBranch: "refs/heads/main" }, process: { yamlFilename: "/ci/build.yaml" } });
      }
      return new Response("parameters:\n- name: option\n  type: boolean\n  default: false\n");
    }) as typeof fetch;
    expect((await loadPipelineParameters(target, "refs/heads/feature/a"))[0]?.defaultValue).toBe(false);
    expect(urls[1]?.pathname).toContain("/git/repositories/repo%20id/items");
    expect(urls[1]?.searchParams.get("path")).toBe("/ci/build.yaml");
    expect(urls[1]?.searchParams.get("versionDescriptor.version")).toBe("feature/a");
    await loadPipelineParameters(target, "");
    expect(urls[3]?.searchParams.get("versionDescriptor.version")).toBe("main");
  });

  test("uses the configured source provider for external repositories", async () => {
    let fileUrl: URL | undefined;
    globalThis.fetch = (async (input: string | URL | Request) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/build/definitions/7")) {
        return Response.json({ repository: { id: "owner/repo", type: "GitHub", defaultBranch: "refs/heads/main", properties: { connectedServiceId: "endpoint" } }, process: { yamlFilename: "azure-pipelines.yml" } });
      }
      fileUrl = url;
      return new Response("steps: []");
    }) as typeof fetch;
    expect(await loadPipelineParameters(target, "")).toEqual([]);
    expect(fileUrl?.pathname).toEndWith("/_apis/sourceProviders/GitHub/filecontents");
    expect(fileUrl?.searchParams.get("repository")).toBe("owner/repo");
    expect(fileUrl?.searchParams.get("serviceEndpointId")).toBe("endpoint");
  });
});
