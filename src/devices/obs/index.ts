import { z } from "zod";
import { deviceName, networkHost, networkPort } from "../profile-fields";

export { createObsClient } from "./client";

export const obsProfileSchema = z.object({
  kind: z.literal("obs"),
  name: deviceName,
  host: networkHost,
  port: networkPort,
  password: z.string(),
});
