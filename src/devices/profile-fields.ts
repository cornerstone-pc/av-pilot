import { z } from "zod";

export const deviceName = z.string().trim().min(1);
export const networkHost = z.hostname();
export const networkPort = z.int().min(1).max(65535);
