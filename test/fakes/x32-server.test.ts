import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { setTimeout as delay } from "node:timers/promises";
import { openUdpClient } from "./clients";
import { startX32Server } from "./x32-server";

type Server = Awaited<ReturnType<typeof startX32Server>>;
type Client = Awaited<ReturnType<typeof openUdpClient>>;

const infoQuery = osc("/info~~~,~~~");
const infoReply = osc("/info~~~,ssss~~~V2.05~~~osc-server~~X32~2.10~~~~");
const channelOnQuery = osc("/ch/01/mix/on~~~");
const channelMute = osc("/ch/01/mix/on~~~,i~~", "00000000");
const channelUnmute = osc("/ch/01/mix/on~~~,i~~", "00000001");
const faderQuery = osc("/ch/01/mix/fader~~~~");
const tapeStateQuery = osc("/-stat/tape/state~~~");
const tapeStop = osc("/-stat/tape/state~~~,i~~", "00000000");
const tapeRecord = osc("/-stat/tape/state~~~,i~~", "00000004");
const elapsedQuery = osc("/-stat/tape/etime~~~");
const elapsedOne = osc("/-stat/tape/etime~~~,i~~", "00000001");
const elapsedTwo = osc("/-stat/tape/etime~~~,i~~", "00000002");
const usbMountedQuery = osc("/-stat/usbmounted~~~");
const recorderTickMs = 50;

function osc(text: string, argumentHex = ""): Buffer {
  return Buffer.concat([Buffer.from(text.replaceAll("~", "\0")), Buffer.from(argumentHex, "hex")]);
}

describe("startX32Server", () => {
  let server: Server;
  let client: Client;
  let clients: Client[];
  let clockMs: number;

  async function openClient(port = server.port): Promise<Client> {
    const opened = await openUdpClient(port);
    clients.push(opened);
    return opened;
  }

  async function ask(sender: Client, query: Buffer): Promise<Buffer> {
    sender.send(query);
    return await sender.receive();
  }

  async function subscribe(subscriber: Client): Promise<void> {
    subscriber.send(osc("/xremote~~~~"));
    expect(await ask(subscriber, infoQuery)).toEqual(infoReply);
  }

  beforeEach(async () => {
    clockMs = 0;
    clients = [];
    server = await startX32Server({ now: () => clockMs });
    client = await openClient();
  });

  afterEach(async () => {
    await Promise.all(clients.map((opened) => opened.close()));
    await server.stop();
  });

  it("answers /info with the 48 bytes of the protocol document", async () => {
    const reply = await ask(client, infoQuery);

    expect(reply).toHaveLength(48);
    expect(reply).toEqual(infoReply);
  });

  it("stores and returns the parameter vector of the protocol document", async () => {
    const vector = Buffer.from("2f63682f30312f65712f312f710000002c6600003eedfa44", "hex");
    client.send(vector);

    expect(await ask(client, osc("/ch/01/eq/1/q~~~"))).toEqual(vector);
    expect(server.packets()[0]).toEqual({
      raw: vector,
      decoded: {
        kind: "message",
        address: "/ch/01/eq/1/q",
        args: [{ type: "f", value: Math.fround(0.4648) }],
      },
      receivedAtMs: 0,
    });
  });

  it.each([
    ["/xinfo~~", "/xinfo~~,ssss~~~127.0.0.1~~~X32-02-4A-53~~~~X32~2.10~~~~"],
    ["/status~,~~~", "/status~,sss~~~~active~~127.0.0.1~~~osc-server~~"],
  ])("answers %s", async (query, reply) => {
    expect(await ask(client, osc(query))).toEqual(osc(reply));
  });

  it("mutes a channel without a reply to the set", async () => {
    expect(await ask(client, channelOnQuery)).toEqual(channelUnmute);
    expect(server.isMuted("/ch/01/mix/on")).toBe(false);

    client.send(channelMute);

    expect(await ask(client, channelOnQuery)).toEqual(channelMute);
    expect(server.isMuted("/ch/01/mix/on")).toBe(true);
    expect(server.packets()).toHaveLength(3);
  });

  it.each(["/bus/16/mix/on", "/auxin/08/mix/on", "/main/st/mix/on", "/dca/8/on"])(
    "accepts the text OFF as a mute of %s",
    async (address) => {
      const paddedAddress = address.padEnd(Math.ceil((address.length + 1) / 4) * 4, "~");
      client.send(osc(`${paddedAddress},s~~OFF~`));

      expect(await ask(client, osc(paddedAddress))).toEqual(
        osc(`${paddedAddress},i~~`, "00000000"),
      );
      expect(server.isMuted(address)).toBe(true);
    },
  );

  it("activates a mute group", async () => {
    const active = osc("/config/mute/6~~,i~~", "00000001");
    expect(server.isMuteGroupActive("/config/mute/6")).toBe(false);

    client.send(active);

    expect(await ask(client, osc("/config/mute/6~~"))).toEqual(active);
    expect(server.isMuteGroupActive("/config/mute/6")).toBe(true);
  });

  it("rounds a fader level to one of 1024 steps", async () => {
    client.send(osc("/ch/01/mix/fader~~~~,f~~", "3f000000"));

    expect(await ask(client, faderQuery)).toEqual(osc("/ch/01/mix/fader~~~~,f~~", "3f002008"));
    expect(server.faderLevel("/ch/01/mix/fader")).toBe(Math.fround(512 / 1023));
  });

  it("ignores a fader level out of range and a level of the wrong type", async () => {
    client.send(osc("/ch/01/mix/fader~~~~,f~~", "3fc00000"));
    client.send(osc("/ch/01/mix/fader~~~~,i~~", "00000001"));

    expect(await ask(client, faderQuery)).toEqual(osc("/ch/01/mix/fader~~~~,f~~", "00000000"));
    expect(server.faderWrites()).toEqual([]);
  });

  it("stores several arguments at any address", async () => {
    const eq = osc("/ch/01/eq/1~,ifs~~~~", "000000023f00000068690000");
    client.send(eq);

    expect(await ask(client, osc("/ch/01/eq/1~"))).toEqual(eq);
    expect(server.storedArguments("/ch/01/eq/1")).toEqual([
      { type: "i", value: 2 },
      { type: "f", value: 0.5 },
      { type: "s", value: "hi" },
    ]);
  });

  it("does not answer a query of an address without a value", async () => {
    client.send(osc("/-stat/screen/screen~~~~"));

    expect(await ask(client, infoQuery)).toEqual(infoReply);
    expect(server.storedArguments("/-stat/screen/screen")).toBeUndefined();
    expect(() => server.isMuted("/ch/33/mix/on")).toThrow();
  });

  it.each([
    ["an address without padding", osc("/info")],
    ["an argument shorter than 4 bytes", osc("/ch/01/mix/on~~~,i~~", "0000")],
    ["an unsupported type tag", osc("/ch/01/mix/on~~~,T~~")],
    ["an address without a slash", osc("info~~~~")],
  ])("records %s as malformed", async (_case, packet) => {
    client.send(packet);

    expect(await ask(client, infoQuery)).toEqual(infoReply);
    expect(server.packets()[0]).toEqual({
      raw: packet,
      decoded: { kind: "malformed" },
      receivedAtMs: 0,
    });
  });

  it("records each fader write with its time", async () => {
    const ramp = ["00000000", "3e800000", "3f800000"];
    for (const [index, level] of ramp.entries()) {
      clockMs = index * 50;
      client.send(osc("/dca/1/fader~~~~,f~~", level));
      await ask(client, osc("/dca/1/fader~~~~"));
    }

    expect(server.faderWrites()).toEqual([
      { address: "/dca/1/fader", level: 0, receivedAtMs: 0 },
      { address: "/dca/1/fader", level: Math.fround(256 / 1023), receivedAtMs: 50 },
      { address: "/dca/1/fader", level: 1, receivedAtMs: 100 },
    ]);
  });

  it("sends a change to another subscriber and not to its sender", async () => {
    const subscriber = await openClient();
    await subscribe(subscriber);
    await subscribe(client);

    client.send(channelMute);

    expect(await subscriber.receive()).toEqual(channelMute);
    expect(await ask(client, infoQuery)).toEqual(infoReply);
  });

  it("ends a subscription after 10 seconds", async () => {
    const subscriber = await openClient();
    await subscribe(subscriber);

    clockMs = 9_999;
    client.send(channelMute);
    expect(await subscriber.receive()).toEqual(channelMute);

    clockMs = 10_000;
    client.send(channelUnmute);
    expect(await ask(client, channelOnQuery)).toEqual(channelUnmute);
    expect(await ask(subscriber, infoQuery)).toEqual(infoReply);
  });

  it("serves no more than four subscribers", async () => {
    const subscribers = await Promise.all(Array.from({ length: 5 }, () => openClient()));
    for (const subscriber of subscribers) {
      await subscribe(subscriber);
    }
    const [fifth, ...firstFour] = subscribers.toReversed();

    client.send(channelMute);

    for (const subscriber of firstFour) {
      expect(await subscriber.receive()).toEqual(channelMute);
    }
    fifth?.send(infoQuery);
    expect(await fifth?.receive()).toEqual(infoReply);
  });

  it("starts the recorder and tells another subscriber", async () => {
    const subscriber = await openClient();
    await subscribe(subscriber);
    expect(await ask(client, tapeStateQuery)).toEqual(tapeStop);

    client.send(tapeRecord);

    expect(await subscriber.receive()).toEqual(tapeRecord);
    expect(await ask(client, tapeStateQuery)).toEqual(tapeRecord);
    expect(server.tapeState()).toBe(4);
  });

  it("ignores a recorder state out of range", async () => {
    client.send(osc("/-stat/tape/state~~~,i~~", "00000007"));

    expect(await ask(client, tapeStateQuery)).toEqual(tapeStop);
  });

  it("keeps the state of a stuck recorder until the reset", async () => {
    server.setRecorderConditions({ isRecorderStuck: true });
    client.send(tapeRecord);
    expect(await ask(client, tapeStateQuery)).toEqual(tapeStop);

    server.reset();
    client.send(tapeRecord);
    expect(await ask(client, tapeStateQuery)).toEqual(tapeRecord);
  });

  it("reports a USB stick until a test removes it", async () => {
    expect(await ask(client, usbMountedQuery)).toEqual(osc("/-stat/usbmounted~~~,i~~", "00000001"));

    server.setRecorderConditions({ isUsbMounted: false });

    expect(await ask(client, usbMountedQuery)).toEqual(osc("/-stat/usbmounted~~~,i~~", "00000000"));
  });

  describe("the recorder clock", () => {
    let recorder: Server;
    let starter: Client;
    let subscriber: Client;

    beforeEach(async () => {
      recorder = await startX32Server({ now: () => clockMs, recorderTickMs });
      starter = await openClient(recorder.port);
      subscriber = await openClient(recorder.port);
      await subscribe(subscriber);
    });

    afterEach(async () => {
      await recorder.stop();
    });

    it("sends the elapsed time to a subscriber on each tick", async () => {
      starter.send(tapeRecord);

      expect(await subscriber.receive()).toEqual(tapeRecord);
      expect(await subscriber.receive()).toEqual(elapsedOne);
      expect(await subscriber.receive()).toEqual(elapsedTwo);
    });

    it("stops with the recorder and starts again at 1", async () => {
      starter.send(tapeRecord);
      expect(await subscriber.receive()).toEqual(tapeRecord);
      expect(await subscriber.receive()).toEqual(elapsedOne);

      starter.send(tapeStop);
      expect(await subscriber.receive()).toEqual(tapeStop);
      await delay(recorderTickMs * 3);
      expect(await ask(subscriber, elapsedQuery)).toEqual(elapsedOne);

      starter.send(tapeRecord);
      expect(await subscriber.receive()).toEqual(tapeRecord);
      expect(await subscriber.receive()).toEqual(elapsedOne);
    });

    it("sends the elapsed time to the subscriber that starts the recorder", async () => {
      await subscribe(starter);

      starter.send(tapeRecord);

      expect(await starter.receive()).toEqual(elapsedOne);
    });
  });

  it("clears the state and the records on reset", async () => {
    client.send(channelMute);
    client.send(osc("/ch/01/mix/fader~~~~,f~~", "3f800000"));
    await ask(client, faderQuery);

    server.reset();

    expect(server.packets()).toEqual([]);
    expect(server.faderWrites()).toEqual([]);
    expect(server.isMuted("/ch/01/mix/on")).toBe(false);
    expect(server.faderLevel("/ch/01/mix/fader")).toBe(0);
  });

  it("keeps the state of two servers apart", async () => {
    const other = await startX32Server();
    try {
      const otherClient = await openClient(other.port);
      client.send(channelMute);
      await ask(client, channelOnQuery);

      expect(other.port).not.toBe(server.port);
      expect(await ask(otherClient, channelOnQuery)).toEqual(channelUnmute);
    } finally {
      await other.stop();
    }
  });
});

it("records fader writes with rising times on the default clock and frees the port", async () => {
  const first = await startX32Server();
  const client = await openUdpClient(first.port);
  const startedAtMs = performance.now();
  for (const level of ["00000000", "3f000000", "3f800000"]) {
    client.send(osc("/ch/01/mix/fader~~~~,f~~", level));
    client.send(faderQuery);
    await client.receive();
  }
  const times = first.faderWrites().map(({ receivedAtMs }) => receivedAtMs);
  await first.stop();

  const second = await startX32Server({ port: first.port });
  client.send(infoQuery);
  const reply = await client.receive();
  await client.close();
  await second.stop();

  expect(times).toHaveLength(3);
  expect([startedAtMs, ...times]).toEqual(
    [startedAtMs, ...times].toSorted((left, right) => left - right),
  );
  expect(second.port).toBe(first.port);
  expect(reply).toEqual(infoReply);
});
