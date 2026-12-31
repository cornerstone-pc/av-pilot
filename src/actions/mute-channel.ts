import streamDeck, { action } from "@elgato/streamdeck";
import { MuteAction } from "./mute-action";
import { createMuteChannelKeys } from "./mute-channel-keys";
import type { X32Clients } from "./x32-clients";

const logger = streamDeck.logger.createScope("Mute channel");

@action({ UUID: "com.cornerstone-pc.av-pilot.mute-channel" })
export class MuteChannelAction extends MuteAction {
  constructor(clients: X32Clients) {
    super(
      createMuteChannelKeys(clients, (failure) => logger.error("Mute channel failed", failure)),
      { 0: "imgs/actions/mute-channel/live.png", 1: "imgs/actions/mute-channel/muted.png" },
      (message, error) => logger.error(message, error),
    );
  }
}
