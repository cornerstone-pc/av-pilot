import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { createSocket } from "node:dgram";
import { once } from "node:events";
import { createX32Client, type OscMessage } from "../../../src/devices/x32";
import { openUdpClient } from "../../fakes/clients";
import { startX32Server } from "../../fakes/x32-server";

type Client = ReturnType<typeof createX32Client>;
type QueryResult = Awaited<ReturnType<Client["query"]>>;

const host = "127.0.0.1";
const muteGroup = "/config/mute/1";
const unansweredAddress = "/-stat/screen/screen";
const activateMuteGroup: OscMessage = { address: muteGroup, args: [{ type: "i", value: 1 }] };
const activateMuteGroupPacket = Buffer.from("/config/mute/1\0\0,i\0\0\0\0\0\x01");
const timeout = { ok: false, error: { kind: "timeout" } } as const;
const closed = { ok: false, error: { kind: "closed" } } as const;

describe("createX32Client", () => {
  let server: Awaited<ReturnType<typeof startX32Server>>;
  let client: Client;
  let clients: Client[];

  function openClient(options: { renewIntervalMs?: number; port?: number } = {}): Client {
    const opened = createX32Client({ host, port: server.port, queryTimeoutMs: 150, ...options });
    clients.push(opened);
    return opened;
  }

  async function renewalCount(): Promise<number> {
    return (await server.waitForPackets("/xremote", 0)).length;
  }

  async function changeFromAnotherClient(packet: Buffer): Promise<void> {
    const other = await openUdpClient(server.port);
    other.send(packet);
    await server.waitForPackets(muteGroup, 1);
    await other.close();
  }

  beforeEach(async () => {
    clients = [];
    server = await startX32Server();
    client = openClient();
  });

  afterEach(async () => {
    await Promise.all(clients.map((opened) => opened.close()));
    await server.stop();
  });

  it("sends the exact packet of a mute group and activates the group", async () => {
    expect(await client.send(activateMuteGroup)).toEqual({ ok: true });

    const [packet] = await server.waitForPackets(muteGroup, 1);
    expect(packet?.raw).toEqual(activateMuteGroupPacket);
    expect(server.isMuteGroupActive(muteGroup)).toBe(true);
  });

  it("returns the arguments of a queried address", async () => {
    await client.send(activateMuteGroup);

    expect(await client.query(muteGroup)).toEqual({ ok: true, args: [{ type: "i", value: 1 }] });
  });

  it("gives each concurrent query the reply of its own address", async () => {
    await client.send(activateMuteGroup);

    expect(
      await Promise.all([
        client.query(unansweredAddress),
        client.query("/config/mute/2"),
        client.query(muteGroup),
        client.query("/ch/01/mix/fader"),
      ]),
    ).toEqual([
      timeout,
      { ok: true, args: [{ type: "i", value: 0 }] },
      { ok: true, args: [{ type: "i", value: 1 }] },
      { ok: true, args: [{ type: "f", value: 0 }] },
    ]);
  });

  it("gives one reply to two queries of the same address", async () => {
    const inactive = { ok: true, args: [{ type: "i", value: 0 }] } satisfies QueryResult;

    expect(await Promise.all([client.query(muteGroup), client.query(muteGroup)])).toEqual([
      inactive,
      inactive,
    ]);
  });

  it("reports a timeout when the mixer is off", async () => {
    const stopped = await startX32Server();
    await stopped.stop();

    expect(await openClient({ port: stopped.port }).query(muteGroup)).toEqual(timeout);
  });

  it("reports an invalid message and sends nothing", async () => {
    const invalid = { ok: false, error: { kind: "invalid-message" } } as const;

    expect(await client.send({ address: "config/mute/1", args: [] })).toEqual(invalid);
    expect(await client.query("config/mute/1")).toEqual(invalid);
    expect((await client.query(muteGroup)).ok).toBe(true);
    expect(server.packets()).toHaveLength(1);
  });

  it("reports a packet that the network cannot send", async () => {
    const tooLongForUdp = "x".repeat(70_000);

    expect(
      await client.send({
        address: "/ch/01/config/name",
        args: [{ type: "s", value: tooLongForUdp }],
      }),
    ).toMatchObject({ ok: false, error: { kind: "send-failed" } });
  });

  it("ignores a malformed packet", async () => {
    const message = Promise.withResolvers<OscMessage>();
    const mixer = createSocket("udp4");
    mixer.bind(0, host);
    await once(mixer, "listening");
    mixer.once("message", (_packet, { port, address }) => {
      mixer.send("/a", port, address);
      mixer.send(activateMuteGroupPacket, port, address);
    });
    openClient({ port: mixer.address().port }).subscribe(message.resolve);

    expect(await message.promise).toEqual(activateMuteGroup);
    mixer.close();
  });

  it("gives a change from another client to each listener", async () => {
    const first = Promise.withResolvers<OscMessage>();
    const second = Promise.withResolvers<OscMessage>();
    client.subscribe(first.resolve);
    client.subscribe(second.resolve);
    await server.waitForPackets("/xremote", 1);

    await changeFromAnotherClient(activateMuteGroupPacket);

    expect(await first.promise).toEqual(activateMuteGroup);
    expect(await second.promise).toEqual(activateMuteGroup);
  });

  it("does not resolve a query with a change of another address", async () => {
    const change = Promise.withResolvers<OscMessage>();
    client.subscribe(change.resolve);
    await server.waitForPackets("/xremote", 1);
    const query = client.query(unansweredAddress);
    await server.waitForPackets(unansweredAddress, 1);

    await changeFromAnotherClient(activateMuteGroupPacket);

    expect(await change.promise).toEqual(activateMuteGroup);
    expect(await query).toEqual(timeout);
  });

  it("renews the subscription until the last listener unsubscribes", async () => {
    const renewing = openClient({ renewIntervalMs: 20 });
    const unsubscribeFirst = renewing.subscribe(() => {});
    const unsubscribeLast = renewing.subscribe(() => {});
    await server.waitForPackets("/xremote", 2);

    unsubscribeFirst();
    unsubscribeFirst();
    const renewals = await renewalCount();
    await server.waitForPackets("/xremote", renewals + 2);

    unsubscribeLast();
    await renewing.query(muteGroup);
    const lastRenewals = await renewalCount();
    expect(await renewing.query(unansweredAddress)).toEqual(timeout);
    expect(await renewalCount()).toBe(lastRenewals);
  });

  it("settles open queries on close and accepts no more work", async () => {
    const query = client.query(unansweredAddress);
    const send = client.send(activateMuteGroup);
    await client.close();
    await client.close();
    client.subscribe(() => {});

    expect(await query).toEqual(closed);
    expect(await send).toEqual(closed);
    expect(await client.send(activateMuteGroup)).toEqual(closed);
    expect(await client.query(muteGroup)).toEqual(closed);
  });
});

it("frees the socket on close", async () => {
  const receiver = createSocket("udp4");
  receiver.bind(0, host);
  await once(receiver, "listening");
  const senderPort = new Promise<number>((resolve) => {
    receiver.once("message", (_packet, sender) => resolve(sender.port));
  });
  const client = createX32Client({ host, port: receiver.address().port });
  client.subscribe(() => {});
  const port = await senderPort;

  await client.close();

  const successor = createSocket("udp4");
  successor.bind(port);
  await once(successor, "listening");
  expect(successor.address().port).toBe(port);
  successor.close();
  receiver.close();
});
