import * as z from "zod";
import { DomSnapshotSchema } from "../comments/anchors.js";

const prototypeId = z.string().regex(/^[a-z0-9_-]+$/i);
const position = { prototypeId, relX: z.number(), relY: z.number() };
export const InspectorEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("rq:bridge-ready"), prototypeId }),
  z.object({ type: z.literal("rq:content-height"), prototypeId, height: z.number().nonnegative() }),
  z.object({ type: z.literal("rq:artboard-clicked"), ...position }),
  z.object({ type: z.literal("rq:element-picked"), ...position, dom: DomSnapshotSchema }),
  z.object({
    type: z.literal("rq:pin-positions"), prototypeId,
    positions: z.record(z.string(), z.object({ x: z.number(), y: z.number(), visible: z.boolean() }))
  })
]);
export type InspectorEvent = z.infer<typeof InspectorEventSchema>;
