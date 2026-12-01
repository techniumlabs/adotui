import React from "react";
import { expect, test } from "bun:test";
import { Text } from "ink";
import { render } from "ink-testing-library";
import { PIPELINE_POLL_INTERVAL_MS } from "../src/app/constants";
import { usePipelineResource } from "../src/app/hooks/usePipelineResource";
import { until } from "./helpers/wait";

test("active polling never overlaps requests and stops on unmount", async () => {
  const original = globalThis.setInterval;
  globalThis.setInterval = ((...args: Parameters<typeof setInterval>) => {
    if (args[1] === PIPELINE_POLL_INTERVAL_MS) args[1] = 15;
    return original(...args);
  }) as typeof setInterval;
  let calls = 0;
  let inFlight = 0;
  let maximum = 0;
  const load = async () => {
    calls += 1;
    inFlight += 1;
    maximum = Math.max(maximum, inFlight);
    await Bun.sleep(60);
    inFlight -= 1;
    return calls;
  };
  const Probe = () => {
    const { data } = usePipelineResource(load, () => true);
    return <Text>{data ?? "loading"}</Text>;
  };
  const app = render(<Probe />);
  try {
    await until(() => calls >= 2, "second poll");
    expect(maximum).toBe(1);
    app.unmount();
    const count = calls;
    await Bun.sleep(100);
    expect(calls).toBe(count);
  } finally {
    app.unmount();
    globalThis.setInterval = original;
  }
});
