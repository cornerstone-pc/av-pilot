import streamDeck, { action } from "@elgato/streamdeck";
import { MuteAction } from "./mute-action";
import { createMuteGroupKeys } from "./mute-group-keys";
import type { X32Clients } from "./x32-clients";

const logger = streamDeck.logger.createScope("Mute group");

@action({ UUID: "com.cornerstone-pc.av-pilot.mute-group" })
export class MuteGroupAction extends MuteAction {
  constructor(clients: X32Clients) {
    super(
      createMuteGroupKeys(clients, (failure) => logger.error("Mute group failed", failure)),
      { 0: "imgs/actions/mute-group/live.png", 1: "imgs/actions/mute-group/muted.png" },
      (message, error) => logger.error(message, error),
    );
  }
}
