import streamDeck, { action } from "@elgato/streamdeck";
import { createX32Client } from "../devices/x32";
import { MuteAction } from "./mute-action";
import { createMuteGroupKeys } from "./mute-group-keys";

const logger = streamDeck.logger.createScope("Mute group");

@action({ UUID: "com.cornerstone-pc.av-pilot.mute-group" })
export class MuteGroupAction extends MuteAction {
  constructor() {
    super(
      createMuteGroupKeys(createX32Client, (failure) => logger.error("Mute group failed", failure)),
      (message, error) => logger.error(message, error),
    );
  }
}
