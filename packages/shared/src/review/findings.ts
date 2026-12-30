import * as z from "zod";

// Transient panel feedback. Never written to prototype metadata.
export interface ReviewFeedback {
  run?: string;
  phase: "capture" | "analysis" | "adjustment" | "finished";
  pass: number;
  incomplete?: boolean;
  finding?: Pick<VisualReviewFinding, "category" | "viewport">;
}

// ── Manual Full-Page Visual Review ──

export const VisualReviewModeSchema = z.enum(["fix", "report"]);
export type VisualReviewMode = z.infer<typeof VisualReviewModeSchema>;

// Optional on input so reports from older installations stay readable.
export interface FindingIdentity {
  code?: string;
  scope?: string;
  state?: string;
  evidence?: Record<string, unknown>;
}

export interface VisualReviewFinding extends FindingIdentity {
  severity: "error" | "warn";
  category:
    | "overflow"
    | "clipping"
    | "overlap"
    | "broken-media"
    | "hidden-section"
    | "contrast"
    | "ultrawide"
    | "integration"
    | "console"
    | "network";
  viewport?: string;
  selector?: string;
  suggestedColor?: "#000" | "#fff";
  opacityTarget?: string;
  revealTarget?: string;
  wrapTarget?: string;
  fitTarget?: string;
  verticalSpace?: { top: number; bottom: number; height: number; excess: number };
  growTarget?: string;
  message: string;
}

export interface VisualReviewReport {
  url: string;
  viewportWidth: number;
  viewportHeight: number;
  scrollWidth: number;
  scrollHeight: number;
  durationMs: number;
  testedViewports: string[];
  screenshots: Array<{
    label: string;
    region?: string;
    viewport?: string;
    path: string;
    yStart: number;
    yEnd: number;
  }>;
  findings: VisualReviewFinding[];
}
