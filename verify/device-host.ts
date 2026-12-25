export const loopbackHost = "127.0.0.1";
export const malformedHost = `http://${loopbackHost}`;

export function assertLoopbackHost(host: string): void {
  if (host !== loopbackHost) {
    throw new Error(`The harness refuses the device host ${host}. It drives only ${loopbackHost}.`);
  }
}
