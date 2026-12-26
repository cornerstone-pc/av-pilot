import { describe, expect, it } from "bun:test";
import { setTimeout as delay } from "node:timers/promises";
import { createQueue } from "../../src/config/queue";

describe("createQueue", () => {
  it("starts a task after the end of the task before it", async () => {
    const enqueue = createQueue();
    const events: string[] = [];

    await Promise.all([
      enqueue(async () => {
        events.push("first starts");
        await delay(5);
        events.push("first ends");
      }),
      enqueue(async () => {
        events.push("second starts");
      }),
    ]);

    expect(events).toEqual(["first starts", "first ends", "second starts"]);
  });

  it("gives the result of each task, also after a failed task", async () => {
    const enqueue = createQueue();
    const failed = enqueue(() => Promise.reject(new Error("No settings")));
    const next = enqueue(async () => "saved");

    expect(failed).rejects.toThrow("No settings");
    expect(await next).toBe("saved");
  });
});
