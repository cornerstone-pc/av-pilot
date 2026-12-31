import type { SentPanelRequest } from "../config/panel-requests";

export type PanelSocket = Pick<WebSocket, "addEventListener">;
export type SendToPlugin = (payload: SentPanelRequest) => void;

export function createPluginSender(
  socket: WebSocket,
  sender: { action: string; context: string },
): SendToPlugin {
  return (payload) => socket.send(JSON.stringify({ event: "sendToPlugin", ...sender, payload }));
}
