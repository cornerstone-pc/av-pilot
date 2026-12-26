import { expect, it } from "bun:test";
import { strips } from "../../src/actions/x32-strips";
import { startX32Server } from "../fakes/x32-server";

it("lists the channels, the aux inputs, the buses, and Main LR", () => {
  expect(strips).toHaveLength(32 + 8 + 16 + 1);
  expect(strips).toEqual(
    expect.arrayContaining([
      { address: "/ch/01", label: "Channel 1" },
      { address: "/ch/32", label: "Channel 32" },
      { address: "/auxin/01", label: "Aux In 1" },
      { address: "/auxin/08", label: "Aux In 8" },
      { address: "/bus/01", label: "Bus 1" },
      { address: "/bus/16", label: "Bus 16" },
      { address: "/main/st", label: "Main LR" },
    ]),
  );
});

it("gives each strip an address that the console has", async () => {
  const server = await startX32Server();
  const muted = strips.map(({ address }) => server.isMuted(`${address}/mix/on`));
  await server.stop();

  expect(new Set(muted)).toEqual(new Set([false]));
});
