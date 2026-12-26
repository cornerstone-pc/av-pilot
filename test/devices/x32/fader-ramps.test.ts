import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";
import { createX32Client } from "../../../src/devices/x32";
import { startX32Server } from "../../fakes/x32-server";

const host = "127.0.0.1";
const fader = "/ch/01/mix/fader";
const otherFader = "/ch/02/mix/fader";
const canceled = { ok: false, error: { kind: "canceled" } } as const;
const closed = { ok: false, error: { kind: "closed" } } as const;
const timeout = { ok: false, error: { kind: "timeout" } } as const;
const invalid = { ok: false, error: { kind: "invalid-message" } } as const;

function storedLevel(level: number): number {
  return Math.fround(Math.round(level * 1023) / 1023);
}

describe("rampFader", () => {
  let server: Awaited<ReturnType<typeof startX32Server>>;
  let client: ReturnType<typeof createX32Client>;

  function writesTo(address: string) {
    return server.faderWrites().filter((write) => write.address === address);
  }

  function levelsOf(address: string): number[] {
    return writesTo(address).map(({ level }) => level);
  }

  async function setFader(level: number): Promise<void> {
    await client.send({ address: fader, args: [{ type: "f", value: level }] });
    await client.query(fader);
  }

  beforeEach(async () => {
    server = await startX32Server();
    client = createX32Client({ host, port: server.port, queryTimeoutMs: 150 });
  });

  afterEach(async () => {
    await client.close();
    await server.stop();
  });

  it("raises a fader from 0.0 to 0.75 in 2 seconds with one write each 50 ms", async () => {
    expect(await client.rampFader({ address: fader, level: 0.75, durationMs: 2000 })).toEqual({
      ok: true,
    });
    await client.query(fader);

    const writes = writesTo(fader);
    const levels = levelsOf(fader);
    const spanMs = (writes.at(-1)?.receivedAtMs ?? 0) - (writes[0]?.receivedAtMs ?? 0);
    const packets = await server.waitForPackets(fader, writes.length);
    const lastWrite = packets.findLast(
      ({ decoded }) => decoded.kind === "message" && decoded.args.length > 0,
    );
    expect(writes.length).toBeGreaterThanOrEqual(36);
    expect(writes.length).toBeLessThanOrEqual(41);
    expect(levels).toEqual(levels.toSorted((left, right) => left - right));
    expect(new Set(levels).size).toBeGreaterThanOrEqual(36);
    expect(lastWrite?.decoded).toEqual({
      kind: "message",
      address: fader,
      args: [{ type: "f", value: 0.75 }],
    });
    expect(server.faderLevel(fader)).toBe(storedLevel(0.75));
    expect(Math.abs(spanMs - 2000)).toBeLessThanOrEqual(150);
  });

  it("stops the writes of the first ramp when a second ramp starts at 1 second", async () => {
    const first = client.rampFader({ address: fader, level: 0.75, durationMs: 2000 });
    await sleep(1000);
    const second = client.rampFader({ address: fader, level: 0.1, durationMs: 1200 });

    expect(await first).toEqual(canceled);
    const firstLevels = levelsOf(fader);
    expect(await second).toEqual({ ok: true });
    await client.query(fader);

    const secondLevels = levelsOf(fader).slice(firstLevels.length + 1);
    expect(firstLevels.length).toBeGreaterThanOrEqual(15);
    expect(firstLevels.length).toBeLessThanOrEqual(21);
    expect(secondLevels.length).toBeGreaterThanOrEqual(18);
    expect(secondLevels).toEqual(secondLevels.toSorted((left, right) => right - left));
    expect(secondLevels.at(-1)).toBe(storedLevel(0.1));
  });

  it("reports the start after the reply of the level and before the end", async () => {
    const started = Promise.withResolvers<void>();
    const ramp = client.rampFader({
      address: fader,
      level: 1,
      durationMs: 200,
      onStart: started.resolve,
    });
    await started.promise;

    expect(server.packets()).toHaveLength(1);
    expect(writesTo(fader)).toEqual([]);
    expect(await ramp).toEqual({ ok: true });
  });

  it("sends no write when the fader already has the level", async () => {
    await setFader(0.75);

    expect(await client.rampFader({ address: fader, level: 0.75, durationMs: 100 })).toEqual({
      ok: true,
    });
    await sleep(100);

    expect(levelsOf(fader)).toEqual([storedLevel(0.75)]);
  });

  it("reports a timeout and sends no write when the console is silent", async () => {
    const silent = createSocket("udp4");
    const packets: Buffer[] = [];
    silent.on("message", (packet) => packets.push(packet));
    silent.bind(0, host);
    await once(silent, "listening");
    const unanswered = createX32Client({ host, port: silent.address().port, queryTimeoutMs: 150 });

    expect(await unanswered.rampFader({ address: fader, level: 0.75, durationMs: 100 })).toEqual(
      timeout,
    );
    await sleep(100);

    expect(packets).toEqual([Buffer.from("/ch/01/mix/fader\0\0\0\0,\0\0\0")]);
    await unanswered.close();
    silent.close();
  });

  it("stops the writes on a cancel", async () => {
    const ramp = client.rampFader({ address: fader, level: 1, durationMs: 1000 });
    await server.waitForPackets(fader, 4);

    client.cancelFaderRamp(fader);
    expect(await ramp).toEqual(canceled);
    await client.query(fader);
    const writeCount = writesTo(fader).length;
    await sleep(150);

    expect(writesTo(fader)).toHaveLength(writeCount);
    expect(server.faderLevel(fader)).toBeLessThan(1);
  });

  it("sends no write when a cancel comes before the reply of the level", async () => {
    const ramp = client.rampFader({ address: fader, level: 1, durationMs: 100 });
    client.cancelFaderRamp(fader);

    expect(await ramp).toEqual(canceled);
    await sleep(150);
    expect(writesTo(fader)).toEqual([]);
  });

  it("keeps the ramp of another fader on a cancel", async () => {
    const ramp = client.rampFader({ address: fader, level: 1, durationMs: 200 });
    const otherRamp = client.rampFader({ address: otherFader, level: 0.5, durationMs: 200 });
    await server.waitForPackets(otherFader, 2);
    client.cancelFaderRamp(fader);

    expect(await ramp).toEqual(canceled);
    expect(await otherRamp).toEqual({ ok: true });
    await client.query(otherFader);
    expect(server.faderLevel(otherFader)).toBe(storedLevel(0.5));
  });

  it("stops the writes when the client closes", async () => {
    const ramp = client.rampFader({ address: fader, level: 1, durationMs: 1000 });
    await server.waitForPackets(fader, 3);

    await client.close();
    expect(await ramp).toEqual(closed);
    await sleep(20);
    const writeCount = writesTo(fader).length;
    await sleep(150);

    expect(writesTo(fader)).toHaveLength(writeCount);
  });

  it("reports an address that holds no fader level", async () => {
    expect(
      await client.rampFader({ address: "/ch/01/mix/on", level: 0.75, durationMs: 100 }),
    ).toEqual({ ok: false, error: { kind: "unexpected-reply" } });
  });

  it.each([-0.1, 1.1, Number.NaN])("rejects the level %d and sends nothing", async (level) => {
    expect(await client.rampFader({ address: fader, level, durationMs: 100 })).toEqual(invalid);
    await client.query(otherFader);

    expect(server.packets()).toHaveLength(1);
  });
});
