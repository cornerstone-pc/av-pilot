import { z } from "zod";
import { saveDevicesMessageSchema, testConnectionRequestSchema } from "./device-messages";
import { obsScenesRequestSchema } from "./obs-messages";
import {
  playbackDevicesRequestSchema,
  playlistSongsRequestSchema,
  playlistsRequestSchema,
  spotifyRequestSchema,
} from "./spotify-messages";

const panelRequestSchema = z.discriminatedUnion("event", [
  spotifyRequestSchema,
  playbackDevicesRequestSchema,
  playlistsRequestSchema,
  playlistSongsRequestSchema,
  obsScenesRequestSchema,
  testConnectionRequestSchema,
  z.looseObject({ event: saveDevicesMessageSchema.shape.event }),
]);
const namedEventSchema = z.object({ event: z.string() });

export type SentPanelRequest = z.input<typeof panelRequestSchema>;
type PanelRequest = z.infer<typeof panelRequestSchema>;
type UnknownRequest = { event: "unknown"; sentEvent: string | undefined };

export function readPanelRequest(payload: unknown): PanelRequest | UnknownRequest {
  const request = panelRequestSchema.safeParse(payload);
  if (request.success) {
    return request.data;
  }
  return { event: "unknown", sentEvent: namedEventSchema.safeParse(payload).data?.event };
}
