import * as z from "zod";

const packageVersion = z.string().max(64).regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/);
const localEntry = z.string().max(180).regex(/^(?:[\w@+-][\w@.+-]*\/)*[\w@+-][\w@.+-]*$/);
const pin = {
  version: packageVersion.optional(),
  digest: z.string().regex(/^[a-f0-9]{64}$/).optional()
};
export const PackageRequirementSchema = z.object({
  name: z.string().max(160).regex(/^(?:@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/),
  global: z.string().max(64).regex(/^[A-Za-z_$][\w$]*$/).optional(),
  entry: localEntry.optional(),
  styles: z.array(localEntry).max(4).optional(),
  expect: z.string().min(1).max(160).optional(),
  ...pin
});
export const FontRequirementSchema = z.object({
  family: z.string().trim().min(1).max(90), selector: z.string().max(160).optional(),
  weight: z.number().int().min(1).max(1000).optional(),
  style: z.enum(["normal","italic"]).optional(),
  source: z.enum(["fontsource","variable","local"]).optional(),
  subsets: z.array(z.string().regex(/^[a-z][a-z0-9-]{0,29}$/)).min(1).max(6).optional(),
  ...pin
});
export const FrameRequirementsSchema = z.object({
  libraries: z.array(z.enum(["gsap","ScrollTrigger","lenis"])).max(3).optional(),
  packages: z.array(PackageRequirementSchema).max(8).optional(),
  fonts: z.array(FontRequirementSchema).max(12).optional(),
  preserveFontFamily: z.boolean().optional(),
  responsive: z.boolean().optional(),
  motionTarget: z.string().max(160).optional(),
  interactions: z.array(z.object({
    selector: z.string().min(1).max(160),
    action: z.enum(["click","focus","hover","Enter","Escape","Tab"]),
    expect: z.string().min(1).max(160), visible: z.boolean().default(true)
  })).max(6).optional(),
  goals: z.array(z.string().max(180)).max(8).optional()
});
