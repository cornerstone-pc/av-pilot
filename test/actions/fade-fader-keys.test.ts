import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { setTimeout as sleep } from "node:timers/promises";
import { createFadeFaderKeys, type FadeFaderFailure } from "../../src/actions/fade-fader-keys";
import { createX32Clients } from "../../src/actions/x32-clients";
import { createX32Client } from "../../src/devices/x32";
import { recordCameraKey } from "../fakes/camera-key";
import { openSilentUdpServer } from "../fakes/clients";
import { startX32Server } from "../fakes/x32-server";

const fader = "/auxin/05/mix/fader";
const zeroDb = Math.fround(767 / 1023);
const musicUp = { device: "X32", strip: "/auxin/05", levelDb: 0, durationSeconds: 3 };
const musicDown = { ...musicUp, levelDb: -90, durationSeconds: 0.2 };

function profile(port: number, name = "X32") {
  return { kind: "x32", name, host: "127.0.0.1", port } as const;
}

describe("createFadeFaderKeys", () => {
  let server: Awaited<ReturnType<typeof startX32Server>>;
  let x32Clients: ReturnType<typeof createX32Clients>;
  let keys: ReturnType<typeof createFadeFaderKeys>;
  let clients: ReturnType<typeof createX32Client>[];
  let failures: FadeFaderFailure[];

  function levels(): number[] {
    return server.faderWrites().map(({ level }) => level);
  }

  async function waitForLevel(level: number): Promise<void> {
    while (server.faderLevel(fader) !== level) {
      const received = await server.waitForPackets(fader, 0);
      await server.waitForPackets(fader, received.length + 1);
    }
  }

  beforeEach(async () => {
    clients = [];
    failures = [];
    server = await startX32Server();
    x32Clients = createX32Clients((options) => {
      const client = createX32Client({ ...options, queryTimeoutMs: 150 });
      clients.push(client);
      return client;
    });
    keys = createFadeFaderKeys(x32Clients, (failure) => failures.push(failure));
    x32Clients.setProfiles([profile(server.port)]);
  });

  afterEach(async () => {
    await Promise.all(clients.map((client) => client.close()));
    await server.stop();
  });

  it("fades Aux In 5 to 0 dB in 3 seconds and shows the OK mark at the start", async () => {
    const key = recordCameraKey();
    const pressedAtMs = performance.now();
    keys.press(key.port, musicUp);
    await key.firstMark;

    expect(key.marks()).toEqual(["ok"]);
    expect(performance.now() - pressedAtMs).toBeLessThan(500);
    expect(server.faderLevel(fader)).toBeLessThan(0.1);

    await waitForLevel(zeroDb);
    await sleep(100);
    const fadeMs = (server.faderWrites().at(-1)?.receivedAtMs ?? 0) - pressedAtMs;
    const writeCount = levels().length;
    await sleep(100);

    expect(Math.abs(fadeMs - 3000)).toBeLessThanOrEqual(150);
    expect(writeCount).toBeGreaterThanOrEqual(50);
    expect(levels()).toEqual(levels().toSorted((left, right) => left - right));
    expect(levels()).toHaveLength(writeCount);
    expect(key.marks()).toEqual(["ok"]);
    expect(failures).toEqual([]);
  });

  it("sends one write for a duration of 0", async () => {
    const key = recordCameraKey();
    keys.press(key.port, { ...musicUp, durationSeconds: 0 });
    await waitForLevel(zeroDb);
    await sleep(150);

    expect(levels()).toEqual([zeroDb]);
    expect(key.marks()).toEqual(["ok"]);
  });

  it("shows the OK mark and sends no write when the fader already has the level", async () => {
    const key = recordCameraKey();
    keys.press(key.port, musicDown);
    await key.firstMark;
    await sleep(100);

    expect(key.marks()).toEqual(["ok"]);
    expect(levels()).toEqual([]);
  });

  it("stops the first fade when a second key fades the same strip", async () => {
    const first = recordCameraKey();
    const second = recordCameraKey();
    keys.press(first.port, { ...musicUp, durationSeconds: 1 });
    await server.waitForPackets(fader, 8);
    keys.press(second.port, musicDown);
    await second.firstMark;
    const firstCount = levels().length;
    await waitForLevel(0);
    await sleep(900);

    const secondLevels = levels().slice(firstCount);
    expect(secondLevels).toEqual(secondLevels.toSorted((left, right) => right - left));
    expect(secondLevels.at(-1)).toBe(0);
    expect(first.marks()).toEqual(["ok"]);
    expect(second.marks()).toEqual(["ok"]);
    expect(failures).toEqual([]);
  });

  it("shows no alert on a key that a second key replaces before the console answers", async () => {
    const first = recordCameraKey();
    const second = recordCameraKey();
    keys.press(first.port, musicUp);
    keys.press(second.port, { ...musicUp, durationSeconds: 0 });
    await second.firstMark;
    await waitForLevel(zeroDb);

    expect(first.marks()).toEqual([]);
    expect(second.marks()).toEqual(["ok"]);
    expect(failures).toEqual([]);
  });

  it("holds no subscription to the changes of the console", async () => {
    const key = recordCameraKey();
    keys.press(key.port, { ...musicUp, durationSeconds: 0 });
    await waitForLevel(zeroDb);

    expect(await server.waitForPackets("/xremote", 0)).toEqual([]);
  });

  it.each<[string, object, FadeFaderFailure["error"]["kind"]]>([
    ["no settings", {}, "invalid-settings"],
    ["no device", { ...musicUp, device: "" }, "invalid-settings"],
    ["a level that is too high", { ...musicUp, levelDb: 11 }, "invalid-settings"],
    ["a device with no profile", { ...musicUp, device: "Spare X32" }, "unknown-device"],
  ])("shows the alert and sends nothing with %s", async (_case, invalid, kind) => {
    x32Clients.setProfiles([profile(server.port), profile(server.port, "Monitor X32")]);
    const key = recordCameraKey();
    keys.press(key.port, invalid);
    await key.firstMark;

    expect(key.marks()).toEqual(["alert"]);
    expect(failures.map(({ error }) => error.kind)).toEqual([kind]);
    expect(server.packets()).toEqual([]);
  });

  it("shows the alert when the console does not answer", async () => {
    const silent = await openSilentUdpServer();
    x32Clients.setProfiles([profile(silent.port)]);
    const key = recordCameraKey();
    keys.press(key.port, musicUp);
    await key.firstMark;
    await silent.close();

    expect(key.marks()).toEqual(["alert"]);
    expect(failures).toEqual([{ error: { kind: "timeout" }, settings: musicUp }]);
  });

  it("shows the alert when the removal of the device stops the fade", async () => {
    const key = recordCameraKey();
    keys.press(key.port, musicUp);
    await key.firstMark;
    x32Clients.setProfiles([]);
    await sleep(50);

    expect(key.marks()).toEqual(["ok", "alert"]);
    expect(failures).toEqual([{ error: { kind: "closed" }, settings: musicUp }]);
  });
});
