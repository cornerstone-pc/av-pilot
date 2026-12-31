import { resolveDeviceName } from "../devices/device-name";
import type { createObsClient } from "../devices/obs";
import { describeConnection } from "./connection-test";
import type { DeviceProfile } from "./devices";
import type { ObsScenesMessage, ObsScenesRequest } from "./obs-messages";

type SceneListClient = Pick<ReturnType<typeof createObsClient>, "listScenes">;
type ListResult = Awaited<ReturnType<SceneListClient["listScenes"]>>;

type ObsScenesOptions = {
  profiles: DeviceProfile[];
  openObs: (address: { host: string; port: number; password: string }) => SceneListClient;
  reportFailure: (error: Extract<ListResult, { ok: false }>["error"]) => void;
};

export async function readObsScenes(
  { device }: ObsScenesRequest,
  { profiles, openObs, reportFailure }: ObsScenesOptions,
): Promise<ObsScenesMessage> {
  const obsNames = profiles.filter(({ kind }) => kind === "obs").map(({ name }) => name);
  const obsName = resolveDeviceName(device, obsNames);
  const profile = profiles.find(({ name }) => name === obsName);
  if (profile?.kind !== "obs") {
    const message = `The plugin has no OBS with the name ${device}. Save the device again.`;
    return { event: "obsScenes", device, ok: false, message };
  }
  const { host, port, password } = profile;
  const result = await openObs({ host, port, password }).listScenes();
  if (!result.ok) {
    reportFailure(result.error);
    return { event: "obsScenes", device, ok: false, message: describeConnection(profile, result) };
  }
  return { event: "obsScenes", device, ok: true, scenes: result.value };
}
