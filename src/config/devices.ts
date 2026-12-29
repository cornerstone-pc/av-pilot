import { z } from "zod";
import { obsProfileSchema } from "../devices/obs";
import { ptzopticsProfileSchema } from "../devices/ptzoptics";
import { spotifyProfileSchema } from "../devices/spotify";
import { x32ProfileSchema } from "../devices/x32";

const deviceProfileSchema = z.discriminatedUnion("kind", [
  ptzopticsProfileSchema,
  x32ProfileSchema,
  spotifyProfileSchema,
  obsProfileSchema,
]);

export type DeviceProfile = z.infer<typeof deviceProfileSchema>;

const globalSettingsSchema = z.object({
  devices: z
    .array(deviceProfileSchema)
    .refine(hasUniqueNames, { error: "Each device name must be unique" })
    .default([]),
});

type DeviceProfilesResult =
  | { ok: true; profiles: DeviceProfile[] }
  | { ok: false; error: { kind: "invalid-device-profiles"; message: string; summary: string } };

function hasUniqueNames(profiles: DeviceProfile[]): boolean {
  return new Set(profiles.map(({ name }) => name)).size === profiles.length;
}

function summarize({ issues }: z.ZodError): string {
  const [issue] = issues;
  const field = issue?.path[2];
  const text = issue?.message ?? "Invalid device profiles";
  return field === undefined ? text : `Check the ${String(field)}: ${text}`;
}

export function parseDeviceProfiles(globalSettings: unknown): DeviceProfilesResult {
  const result = globalSettingsSchema.safeParse(globalSettings);
  if (result.success) {
    return { ok: true, profiles: result.data.devices };
  }
  return {
    ok: false,
    error: {
      kind: "invalid-device-profiles",
      message: z.prettifyError(result.error),
      summary: summarize(result.error),
    },
  };
}
