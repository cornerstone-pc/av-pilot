import streamDeck, { action } from "@elgato/streamdeck";
import { createX32Client } from "../devices/x32";
import { MuteAction } from "./mute-action";
import { createMuteChannelKeys } from "./mute-channel-keys";

const logger = streamDeck.logger.createScope("Mute channel");

@action({ UUID: "com.cornerstone-pc.av-pilot.mute-channel" })
export class MuteChannelAction extends MuteAction {
  constructor() {
    super(
      createMuteChannelKeys(createX32Client, (failure) =>
        logger.error("Mute channel failed", failure),
      ),
      (message, error) => logger.error(message, error),
    );
  }
}
