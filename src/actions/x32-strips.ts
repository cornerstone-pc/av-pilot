import { z } from "zod";

type Strip = { address: string; label: string };

function numbered(prefix: string, name: string, count: number): Strip[] {
  return Array.from({ length: count }, (_, index) => ({
    address: `${prefix}/${String(index + 1).padStart(2, "0")}`,
    label: `${name} ${index + 1}`,
  }));
}

export const strips: readonly Strip[] = [
  ...numbered("/ch", "Channel", 32),
  ...numbered("/auxin", "Aux In", 8),
  ...numbered("/bus", "Bus", 16),
  { address: "/main/st", label: "Main LR" },
];

export const stripAddress = z.enum(strips.map(({ address }) => address));
