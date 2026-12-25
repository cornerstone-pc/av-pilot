import { describe, expect, it } from "bun:test";
import { assertLoopbackHost } from "../../verify/device-host";

describe("assertLoopbackHost", () => {
  it("accepts 127.0.0.1", () => {
    expect(() => assertLoopbackHost("127.0.0.1")).not.toThrow();
  });

  it.each(["192.0.2.20", "x32.local", "localhost", "0.0.0.0", ""])("refuses %j", (host) => {
    expect(() => assertLoopbackHost(host)).toThrow("The harness refuses the device host");
  });
});
