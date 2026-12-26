import { z } from "zod";
import { deviceName, networkHost, networkPort } from "../profile-fields";

export { createX32Client } from "./client";
export { faderLevelFromDb } from "./fader";
export type { OscMessage } from "./osc";

export const x32ProfileSchema = z.object({
  kind: z.literal("x32"),
  name: deviceName,
  host: networkHost,
  port: networkPort.default(10023),
});
