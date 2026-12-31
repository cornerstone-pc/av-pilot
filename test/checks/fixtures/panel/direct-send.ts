import { connectKeyPanel } from "../../../../src/panel/key-panel";

connectKeyPanel({
  deviceKind: "obs",
  fields: [],
  connectFields(socket) {
    socket.send(JSON.stringify({ event: "sendToPlugin" }));
  },
  showKey: () => "",
  readSettings: () => undefined,
});
