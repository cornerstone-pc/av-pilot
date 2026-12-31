import { connectKeyPanel } from "../../../../src/panel/key-panel";

connectKeyPanel({
  deviceKind: "obs",
  fields: [],
  connectFields(_socket, sendToPlugin) {
    sendToPlugin({ event: "readSomethingNew" });
  },
  showKey: () => "",
  readSettings: () => undefined,
});
