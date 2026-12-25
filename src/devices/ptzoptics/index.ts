import { z } from "zod";
import { deviceName, networkHost, networkPort } from "../profile-fields";

export const ptzopticsProfileSchema = z.object({
  kind: z.literal("ptzoptics"),
  name: deviceName,
  host: networkHost,
  protocol: z.enum(["visca-tcp", "visca-udp", "http"]),
  port: networkPort,
});
