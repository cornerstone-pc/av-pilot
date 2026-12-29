import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { once } from "node:events";
import { createObsClient } from "../../src/devices/obs";
import { fixedPorts, startFakes } from "../../verify/fakes";
import { openTcpClient, openUdpClient } from "../fakes/clients";

const anyFreePorts = {
  x32Udp: 0,
  cameraTcp: 0,
  cameraUdp: 0,
  cameraHttp: 0,
  spotifyHttp: 0,
  obsWs: 0,
};
const muteGroupQuery = Buffer.from("/config/mute/1\0\0");
const muteGroupOn = Buffer.concat([muteGroupQuery, Buffer.from(",i\0\0\0\0\0\x01")]);
const presetRecall = Buffer.from("8101043f0201ff", "hex");

describe("startFakes", () => {
  let fakes: Awaited<ReturnType<typeof startFakes>>;
  let lines: string[];

  beforeEach(async () => {
    lines = [];
    fakes = await startFakes(anyFreePorts, (line) => lines.push(line));
  });

  afterEach(async () => {
    await fakes.stop();
  });

  it("prints the ports at the start", () => {
    const { x32Udp, cameraTcp, cameraUdp, cameraHttp, spotifyHttp, obsWs } = fakes.ports;
    expect(lines).toEqual([
      `x32 udp listens on 127.0.0.1:${x32Udp}`,
      `camera tcp listens on 127.0.0.1:${cameraTcp}`,
      `camera udp listens on 127.0.0.1:${cameraUdp}`,
      `camera http listens on 127.0.0.1:${cameraHttp}`,
      `spotify http listens on 127.0.0.1:${spotifyHttp}`,
      `obs ws listens on 127.0.0.1:${obsWs}`,
    ]);
  });

  it("prints one line for each X32 packet", async () => {
    lines = [];
    const client = await openUdpClient(fakes.ports.x32Udp);
    client.send(muteGroupOn);
    client.send(Buffer.from("bad"));
    client.send(muteGroupQuery);
    await client.receive();
    await client.close();
    expect(lines).toEqual([
      "x32 udp /config/mute/1 i:1",
      "x32 udp malformed 626164",
      "x32 udp /config/mute/1",
    ]);
  });

  it("prints one line for each camera packet", async () => {
    lines = [];
    const client = await openTcpClient(fakes.ports.cameraTcp);
    client.send(presetRecall);
    await client.receive(6);
    await client.close();
    expect(lines).toEqual(["camera tcp 8101043f0201ff preset-recall 1"]);
  });

  it("prints the method and the url of a camera HTTP request", async () => {
    lines = [];
    const url = "/cgi-bin/ptzctrl.cgi?ptzcmd&poscall&1";
    await fetch(`http://127.0.0.1:${fakes.ports.cameraHttp}${url}`);
    expect(lines).toEqual([`camera http GET ${url} preset-recall 1`]);
  });

  it("prints one line for each Spotify request", async () => {
    lines = [];
    const url = `http://127.0.0.1:${fakes.ports.spotifyHttp}`;
    await fetch(`${url}/v1/me/player/play`, { method: "PUT", body: '{\n  "position_ms": 1\n}' });
    await fetch(`${url}/v1/me/player`);
    expect(lines).toEqual([
      'spotify http PUT /v1/me/player/play { "position_ms": 1 }',
      "spotify http GET /v1/me/player",
    ]);
  });

  it("prints no token of a Spotify token request", async () => {
    lines = [];
    await fetch(`http://127.0.0.1:${fakes.ports.spotifyHttp}/api/token`, {
      method: "POST",
      body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: "secret" }),
    });
    expect(lines).toEqual(["spotify http POST /api/token"]);
  });

  it("lists the scenes of the booth and prints one line for each OBS message", async () => {
    lines = [];
    const obs = createObsClient({ host: "127.0.0.1", port: fakes.ports.obsWs, password: "" });
    expect(await obs.listScenes()).toEqual({
      ok: true,
      value: [
        "intro",
        "preside",
        "silent prayer",
        "camera only",
        "praise",
        "preach",
        "PowerPoint only",
        "outro",
        "black",
      ],
    });
    expect(await obs.setScene("silent prayer")).toEqual({ ok: true });
    expect(lines).toEqual([
      'obs ws {"op":1,"d":{"rpcVersion":1,"eventSubscriptions":0}}',
      expect.stringMatching(/^obs ws \{"op":6,"d":\{"requestType":"GetSceneList",/),
      'obs ws {"op":1,"d":{"rpcVersion":1,"eventSubscriptions":0}}',
      expect.stringMatching(/^obs ws \{"op":6,.*"sceneName":"silent prayer"/),
    ]);
  });

  it.each([
    [
      "an Identify",
      '{"op":1,"d":{"rpcVersion":1,"authentication":"secret"}}',
      'obs ws {"op":1,"d":{"rpcVersion":1}}',
    ],
    ["a malformed message", '{"authentication":"secret"', "obs ws malformed"],
  ])("prints no authentication string of %s", async (_case, message, line) => {
    lines = [];
    const socket = new WebSocket(`ws://127.0.0.1:${fakes.ports.obsWs}`);
    await once(socket, "open");
    const answered = once(socket, "message");
    const closed = once(socket, "close");
    socket.send(message);
    await Promise.race([answered, closed]);
    socket.close();
    await closed;
    expect(lines).toEqual([line]);
  });

  it.each(["x32Udp", "cameraTcp", "cameraUdp", "cameraHttp", "spotifyHttp", "obsWs"] as const)(
    "names the %s port that is in use",
    async (name) => {
      const port = fakes.ports[name];
      const start = startFakes({ ...anyFreePorts, [name]: port }, () => {});
      const outcome = await start.then(() => "started", String);
      expect(outcome).toContain(`port ${port}`);
    },
  );
});

it("uses the default ports of the panel form", () => {
  expect(fixedPorts).toMatchObject({ x32Udp: 10023, cameraTcp: 5678 });
});

it("leaves the default port of OBS to a real OBS", () => {
  expect(fixedPorts.obsWs).toBe(4456);
});
