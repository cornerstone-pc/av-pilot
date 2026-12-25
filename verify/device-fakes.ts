import { openSilentUdpServer } from "../test/fakes/clients";
import { startX32Server } from "../test/fakes/x32-server";

export type DeviceFake = { packetLog: () => object[]; stop: () => Promise<void> };

export type X32Fake = Awaited<ReturnType<typeof startX32Fake>>;

export async function startX32Fake() {
  const server = await startX32Server();

  function writesSince(first: number): string[] {
    return server
      .packets()
      .slice(first)
      .filter(({ decoded }) => decoded.kind === "malformed" || decoded.args.length > 0)
      .map(({ raw }) => raw.toString("hex"));
  }

  return {
    port: server.port,
    packetCount: (): number => server.packets().length,
    hasSubscriber: (): boolean =>
      server
        .packets()
        .some(({ decoded }) => decoded.kind === "message" && decoded.address === "/xremote"),
    writesSince,
    isMuteGroupActive: (group: number): boolean =>
      server.isMuteGroupActive(`/config/mute/${group}`),
    packetLog: () =>
      server.packets().map(({ raw, decoded, receivedAtMs }) => ({
        atMs: receivedAtMs,
        raw: raw.toString("hex"),
        decoded,
      })),
    stop: () => server.stop(),
  };
}

export async function startSilentConsole() {
  const server = await openSilentUdpServer();
  return { port: server.port, packetLog: () => [], stop: () => server.close() };
}
