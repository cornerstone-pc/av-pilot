import { describe, expect, it } from "bun:test";
import { decodeOscMessage, encodeOscMessage } from "../../../src/devices/x32/osc";

function bytes(text: string, argumentHex = ""): Buffer {
  return Buffer.concat([Buffer.from(text.replaceAll("~", "\0")), Buffer.from(argumentHex, "hex")]);
}

const vectors = [
  {
    name: "the float parameter of the X32 document",
    packet: Buffer.from("2f63682f30312f65712f312f710000002c6600003eedfa44", "hex"),
    message: { address: "/ch/01/eq/1/q", args: [{ type: "f", value: Math.fround(0.4648) }] },
  },
  {
    name: "the /info reply of the X32 document",
    packet: bytes("/info~~~,ssss~~~V2.05~~~osc-server~~X32~2.10~~~~"),
    message: {
      address: "/info",
      args: [
        { type: "s", value: "V2.05" },
        { type: "s", value: "osc-server" },
        { type: "s", value: "X32" },
        { type: "s", value: "2.10" },
      ],
    },
  },
  {
    name: "a negative integer",
    packet: bytes("/a~~,i~~", "fffffffe"),
    message: { address: "/a", args: [{ type: "i", value: -2 }] },
  },
  {
    name: "mixed arguments with an empty string",
    packet: bytes("/abc~~~~,sif~~~~~~~~", "000000023f000000"),
    message: {
      address: "/abc",
      args: [
        { type: "s", value: "" },
        { type: "i", value: 2 },
        { type: "f", value: 0.5 },
      ],
    },
  },
] as const;

describe("OSC codec", () => {
  it.each(vectors)("encodes $name", ({ packet, message }) => {
    expect(encodeOscMessage({ ...message, args: [...message.args] })).toEqual({ ok: true, packet });
  });

  it.each(vectors)("decodes $name", ({ packet, message }) => {
    expect(decodeOscMessage(packet)).toEqual({
      ok: true,
      message: { ...message, args: [...message.args] },
    });
  });

  it("encodes a message without arguments as its address and an empty type tag", () => {
    expect(encodeOscMessage({ address: "/info", args: [] })).toEqual({
      ok: true,
      packet: bytes("/info~~~,~~~"),
    });
  });

  it.each(["/info~~~", "/info~~~,~~~"])("decodes %s without arguments", (text) => {
    expect(decodeOscMessage(bytes(text))).toEqual({
      ok: true,
      message: { address: "/info", args: [] },
    });
  });

  it.each([
    ["an address without a slash", { address: "info", args: [] }],
    ["a NUL in the address", { address: "/in\0fo", args: [] }],
    ["an integer above 32 bits", { address: "/a", args: [{ type: "i", value: 2 ** 31 }] }],
    ["a fraction as an integer", { address: "/a", args: [{ type: "i", value: 0.5 }] }],
    ["a float that is not a number", { address: "/a", args: [{ type: "f", value: Number.NaN }] }],
    ["a NUL in a string", { address: "/a", args: [{ type: "s", value: "a\0b" }] }],
  ] as const)("rejects %s", (_case, { address, args }) => {
    expect(encodeOscMessage({ address, args: [...args] })).toEqual({
      ok: false,
      error: { kind: "invalid-message" },
    });
  });

  it.each([
    ["an empty packet", bytes(""), "invalid-address"],
    ["an address without a slash", bytes("info~~~~"), "invalid-address"],
    ["an address without a terminator", bytes("/abc"), "invalid-address"],
    ["an address with incomplete padding", bytes("/info~~"), "invalid-address"],
    ["an address with text in the padding", bytes("/info~x~"), "invalid-address"],
    ["type tags without a comma", bytes("/a~~i~~~", "00000001"), "invalid-type-tags"],
    ["an unknown type", bytes("/a~~,b~~", "00000000"), "unsupported-type"],
    ["an integer of two bytes", bytes("/a~~,i~~", "0001"), "invalid-argument"],
    ["an absent float", bytes("/a~~,f~~"), "invalid-argument"],
    ["a string without a terminator", bytes("/a~~,s~~abcd"), "invalid-argument"],
    ["bytes after the last argument", bytes("/a~~,i~~", "0000000100000000"), "trailing-bytes"],
  ])("reports %s", (_case, packet, kind) => {
    expect(decodeOscMessage(packet)).toMatchObject({ ok: false, error: { kind } });
  });
});
