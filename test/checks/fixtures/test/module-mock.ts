import { mock } from "bun:test";

await mock.module("node:dgram", () => ({}));
