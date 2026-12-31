import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { setTimeout as sleep } from "node:timers/promises";
import { openTcpClient, openUdpClient } from "./clients";
import { startPtzOpticsServer } from "./ptzoptics-server";

type Server = Awaited<ReturnType<typeof startPtzOpticsServer>>;
type TcpClient = Awaited<ReturnType<typeof openTcpClient>>;

const done = "9041ff9051ff";
const syntaxError = "906002ff";
const notExecutable = "906141ff";
const stopped = { kind: "stopped" } as const;

function bytes(hex: string): Buffer {
  return Buffer.from(hex.replaceAll(" ", ""), "hex");
}

describe("startPtzOpticsServer", () => {
  let server: Server;
  let tcp: TcpClient;

  async function exchange(command: string, replyHex: string): Promise<void> {
    tcp.send(bytes(command));
    const reply = await tcp.receive(replyHex.length / 2);
    expect(reply.toString("hex")).toBe(replyHex);
  }

  async function get(query: string): Promise<number> {
    const response = await fetch(`http://127.0.0.1:${server.httpPort}/cgi-bin/${query}`);
    expect(await response.text()).toBe("");
    return response.status;
  }

  beforeEach(async () => {
    server = await startPtzOpticsServer();
    tcp = await openTcpClient(server.tcpPort);
  });

  afterEach(async () => {
    await tcp.close();
    await server.stop();
  });

  describe("VISCA", () => {
    it.each([
      ["81 01 06 01 08 08 03 01 FF", "up"],
      ["81 01 06 01 08 08 03 02 FF", "down"],
      ["81 01 06 01 08 08 01 03 FF", "left"],
      ["81 01 06 01 08 08 02 03 FF", "right"],
      ["81 01 06 01 08 08 01 01 FF", "leftup"],
      ["81 01 06 01 08 08 02 01 FF", "rightup"],
      ["81 01 06 01 08 08 01 02 FF", "leftdown"],
      ["81 01 06 01 08 08 02 02 FF", "rightdown"],
    ] as const)("drives with %s to %s and stops", async (command, direction) => {
      await exchange(command, done);
      expect(server.state().panTiltMotion).toEqual({
        kind: "moving",
        direction,
        panSpeed: 8,
        tiltSpeed: 8,
      });

      await exchange("81 01 06 01 08 08 03 03 FF", done);
      expect(server.state().panTiltMotion).toEqual(stopped);
    });

    it("saves a position as a preset and recalls it", async () => {
      await exchange("81 01 06 02 18 14 0F 06 07 00 00 05 01 00 FF", done);
      await exchange("81 01 04 47 04 00 00 00 FF", done);
      await exchange("81 01 04 3F 01 01 FF", done);
      await exchange("81 01 06 04 FF", done);
      await exchange("81 09 06 12 FF", "90500000000000000000ff");

      await exchange("81 01 04 3F 02 01 FF", done);

      await exchange("81 09 06 12 FF", "90500f06070000050100ff");
      await exchange("81 09 04 47 FF", "905004000000ff");
      await exchange("81 09 04 3F FF", "905001ff");
      const position = { pan: -0x0990, tilt: 0x0510, zoom: 0x4000 };
      expect(server.state()).toMatchObject({ position, lastPreset: 1 });
      expect(server.state().presets).toEqual(new Map([[1, position]]));
    });

    it.each([
      ["81 01 04 07 02 FF", "tele", "standard"],
      ["81 01 04 07 03 FF", "wide", "standard"],
      ["81 01 04 07 27 FF", "tele", 7],
      ["81 01 04 07 30 FF", "wide", 0],
    ] as const)("zooms with %s and stops", async (command, direction, speed) => {
      await exchange(command, done);
      expect(server.state().zoomMotion).toEqual({ kind: "moving", direction, speed });

      await exchange("81 01 04 07 00 FF", done);
      expect(server.state().zoomMotion).toEqual(stopped);
    });

    it.each([
      ["81 01 04 08 02 FF", "far", "standard"],
      ["81 01 04 08 03 FF", "near", "standard"],
      ["81 01 04 08 21 FF", "far", 1],
      ["81 01 04 08 37 FF", "near", 7],
    ] as const)("focuses with %s and stops", async (command, direction, speed) => {
      await exchange("81 01 04 38 03 FF", done);
      await exchange(command, done);
      expect(server.state().focusMotion).toEqual({ kind: "moving", direction, speed });

      await exchange("81 01 04 08 00 FF", done);
      expect(server.state().focusMotion).toEqual(stopped);
    });

    it("rejects a focus drive in auto mode", async () => {
      await exchange("81 09 04 38 FF", "905002ff");
      await exchange("81 01 04 08 02 FF", notExecutable);
      expect(server.state().focusMotion).toEqual(stopped);
    });

    it("changes the focus mode", async () => {
      await exchange("81 01 04 38 10 FF", done);
      await exchange("81 09 04 38 FF", "905003ff");
      await exchange("81 01 04 38 02 FF", done);
      expect(server.state().focusMode).toBe("auto");
    });

    it("turns the power off and on", async () => {
      await exchange("81 01 04 00 03 FF", done);
      await exchange("81 09 04 00 FF", "905003ff");
      expect(server.state().isPoweredOn).toBe(false);

      await exchange("81 01 04 00 02 FF", done);
      await exchange("81 09 04 00 FF", "905002ff");
      expect(server.state().isPoweredOn).toBe(true);
    });

    it.each([
      ["an unknown command", "81 01 7E 01 FF"],
      ["a pan speed above 0x18", "81 01 06 01 19 08 03 01 FF"],
      ["a tilt speed of 0", "81 01 06 01 08 00 03 01 FF"],
      ["a preset above 127", "81 01 04 3F 02 80 FF"],
      ["another camera address", "82 01 06 04 FF"],
      ["the Sony VISCA-over-IP header", "01 00 00 05 00 00 00 01 81 01 06 04 FF"],
    ])("answers %s with a syntax error", async (_case, command) => {
      await exchange(command, syntaxError);
      expect(server.log()).toMatchObject([{ raw: bytes(command), command: { kind: "unknown" } }]);
    });

    it("answers each command of one TCP chunk in order", async () => {
      await exchange(
        "81 01 06 04 FF 81 01 7E FF 81 09 04 47 FF",
        `${done}${syntaxError}905000000000ff`,
      );

      expect(server.log().map(({ command }) => command.kind)).toEqual([
        "home",
        "unknown",
        "zoom-position-inquiry",
      ]);
    });

    it("joins a command that arrives in two TCP chunks", async () => {
      await exchange("81 09 04 47 FF 81 01 04 3F", "905000000000ff");
      expect(server.log()).toHaveLength(1);

      await exchange("02 05 FF", done);

      expect(server.log()[1]).toMatchObject({
        transport: "tcp",
        raw: bytes("81 01 04 3F 02 05 FF"),
        command: { kind: "preset-recall", preset: 5 },
      });
    });

    it("answers raw VISCA over UDP with one datagram per reply", async () => {
      const udp = await openUdpClient(server.udpPort);
      udp.send(bytes("81 01 04 3F 02 01 FF"));
      const replies = [await udp.receive(), await udp.receive()];
      udp.send(bytes("81 01 06 04"));
      const incompleteReply = await udp.receive();
      await udp.close();

      expect(replies).toEqual([bytes("90 41 FF"), bytes("90 51 FF")]);
      expect(incompleteReply).toEqual(bytes(syntaxError));
      expect(server.state().lastPreset).toBe(1);
      expect(server.log().map(({ transport }) => transport)).toEqual(["udp", "udp"]);
    });
  });

  describe("HTTP-CGI", () => {
    it.each(["up", "down", "left", "right", "leftup", "rightup", "leftdown", "rightdown"] as const)(
      "drives %s and stops",
      async (direction) => {
        expect(await get(`ptzctrl.cgi?ptzcmd&${direction}&12&10`)).toBe(200);
        expect(server.state().panTiltMotion).toEqual({
          kind: "moving",
          direction,
          panSpeed: 12,
          tiltSpeed: 10,
        });

        expect(await get("ptzctrl.cgi?ptzcmd&ptzstop&0&0")).toBe(200);
        expect(server.state().panTiltMotion).toEqual(stopped);
      },
    );

    it("shares its camera state with VISCA", async () => {
      expect(await get("ptzctrl.cgi?ptzcmd&abs&24&20&F670&0510")).toBe(200);
      expect(await get("ptzctrl.cgi?ptzcmd&zoomto&7&4000")).toBe(200);
      expect(await get("ptzctrl.cgi?ptzcmd&posset&100")).toBe(200);
      expect(await get("ptzctrl.cgi?ptzcmd&home")).toBe(200);
      await exchange("81 09 06 12 FF", "90500000000000000000ff");

      expect(await get("ptzctrl.cgi?ptzcmd&poscall&100")).toBe(200);

      await exchange("81 09 06 12 FF", "90500f06070000050100ff");
      expect(server.state().lastPreset).toBe(100);
    });

    it.each([
      ["zoomin", "tele"],
      ["zoomout", "wide"],
    ] as const)("runs %s and zoomstop", async (action, direction) => {
      expect(await get(`ptzctrl.cgi?ptzcmd&${action}&5`)).toBe(200);
      expect(server.state().zoomMotion).toEqual({ kind: "moving", direction, speed: 5 });

      expect(await get("ptzctrl.cgi?ptzcmd&zoomstop&0")).toBe(200);
      expect(server.state().zoomMotion).toEqual(stopped);
    });

    it.each([
      ["focusin", "in"],
      ["focusout", "out"],
    ] as const)("runs %s in manual mode and focusstop", async (action, direction) => {
      await get(`ptzctrl.cgi?ptzcmd&${action}&5`);
      expect(server.state().focusMotion).toEqual(stopped);

      await exchange("81 01 04 38 03 FF", done);
      expect(await get(`ptzctrl.cgi?ptzcmd&${action}&5`)).toBe(200);
      expect(server.state().focusMotion).toEqual({ kind: "moving", direction, speed: 5 });

      expect(await get("ptzctrl.cgi?ptzcmd&focusstop&0")).toBe(200);
      expect(server.state().focusMotion).toEqual(stopped);
    });

    it.each([
      "ptzctrl.cgi?ptzcmd&spin",
      "ptzctrl.cgi?ptzcmd&left&25&10",
      "ptzctrl.cgi?ptzcmd&poscall&90",
      "other.cgi?ptzcmd&home",
    ])("rejects %s and records it", async (query) => {
      expect(await get(query)).toBe(400);
      expect(server.log()).toMatchObject([
        {
          transport: "http",
          method: "GET",
          url: `/cgi-bin/${query}`,
          command: { kind: "unknown" },
        },
      ]);
    });
  });

  it("records rising times across the transports", async () => {
    const startedAtMs = performance.now();
    await exchange("81 01 06 04 FF", done);
    await get("ptzctrl.cgi?ptzcmd&home");
    await exchange("81 01 06 04 FF", done);

    const times = [startedAtMs, ...server.log().map(({ receivedAtMs }) => receivedAtMs)];
    expect(times).toHaveLength(4);
    expect(times).toEqual(times.toSorted((left, right) => left - right));
  });

  it("clears the state and the log on reset", async () => {
    await exchange("81 01 04 3F 01 01 FF", done);

    server.reset();

    expect(server.log()).toEqual([]);
    expect(server.state().presets.size).toBe(0);
    expect(server.state().lastPreset).toBeNull();
  });

  it("keeps the state of two servers apart", async () => {
    const other = await startPtzOpticsServer();
    await exchange("81 01 04 3F 02 07 FF", done);
    const { lastPreset } = other.state();
    await other.stop();

    expect(other.tcpPort).not.toBe(server.tcpPort);
    expect(lastPreset).toBeNull();
    expect(server.state().lastPreset).toBe(7);
  });

  describe("with a preset move", () => {
    const moveMs = 200;
    const recallPreset1 = "81 01 04 3F 02 01 FF";
    const target = { pan: 18, tilt: 8, zoom: 128 };

    async function restart(options: Parameters<typeof startPtzOpticsServer>[0]): Promise<void> {
      await tcp.close();
      await server.stop();
      server = await startPtzOpticsServer(options);
      tcp = await openTcpClient(server.tcpPort);
    }

    it("changes the position in steps and sends the Completion at the end", async () => {
      await restart({ moveMs });
      await exchange(recallPreset1, "9041ff");
      expect(server.state().position.zoom).toBeLessThan(target.zoom);

      await sleep(moveMs / 2);
      const { zoom } = server.state().position;
      expect(zoom).toBeGreaterThan(0);
      expect(zoom).toBeLessThan(target.zoom);

      await exchange("", "9051ff");
      expect(server.state().position).toEqual(target);
    });

    it("sends the Completion at once while the position still changes", async () => {
      await restart({ moveMs, completion: "at-once" });
      await exchange(recallPreset1, done);
      expect(server.state().position.zoom).toBeLessThan(target.zoom);

      await sleep(moveMs * 1.5);
      expect(server.state().position).toEqual(target);
      await exchange("81 09 04 47 FF", "905000000800ff");
    });

    it("never sends the Completion", async () => {
      await restart({ moveMs, completion: "never" });
      await exchange(recallPreset1, "9041ff");

      await sleep(moveMs * 1.5);
      await exchange("81 09 04 47 FF", "905000000800ff");
    });

    it("gives no answer to a position inquiry", async () => {
      await restart({ answersPosition: false });
      await exchange("81 09 06 12 FF 81 09 04 47 FF 81 09 04 00 FF", "905002ff");
      expect(server.log()).toHaveLength(3);
    });

    it("ends the first move at a second recall", async () => {
      await restart({ moveMs });
      const second = await openTcpClient(server.tcpPort);
      await exchange(recallPreset1, "9041ff");
      await sleep(moveMs / 2);

      second.send(bytes("81 01 04 3F 02 02 FF"));
      await exchange("", "9051ff");
      expect(server.state()).toMatchObject({ lastPreset: 2 });
      expect(server.state().position.zoom).toBeLessThan(target.zoom);

      expect(await second.receive(6)).toEqual(bytes(done));
      await second.close();
      expect(server.state().position).toEqual({ pan: 27, tilt: 12, zoom: 192 });
    });
  });

  it("closes open connections and frees its ports on stop", async () => {
    const { tcpPort, udpPort, httpPort } = server;
    await get("ptzctrl.cgi?ptzcmd&home");
    await server.stop();
    await tcp.closed;

    server = await startPtzOpticsServer({ tcpPort, udpPort, httpPort });
    tcp = await openTcpClient(tcpPort);

    expect(server).toMatchObject({ tcpPort, udpPort, httpPort });
    await exchange("81 01 06 04 FF", done);
  });
});
