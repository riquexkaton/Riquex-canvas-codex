export interface PreviewOptions {
  url: string;
  outDir: string;
  filePrefix: string;
  width?: number;
  height?: number;
  multiDevice?: boolean;
  viewportPreset?: "desktop" | "tablet" | "mobile" | "custom";
  automatic?: { budget: number; width: number; region?: string; compact?: boolean; target?: string };
  signal?: AbortSignal;
  isCancelled?: () => boolean;
}

export function viewportPlan(params: PreviewOptions) {
  const baseWidth = Math.max(200, Math.min(3840, Math.round(params.width ?? 1200)));
  const baseHeight = Math.max(200, Math.min(2160, Math.round(params.height ?? 780)));
  const multiDevice = params.multiDevice ?? true;
  const isMobileOnlyFrame = params.viewportPreset === "mobile";

  const presets: Array<{
    id: string;
    label: string;
    width: number;
    height: number;
    maxCapH: number;
    captureByDefault: boolean;
    checkFold?: boolean;
  }> = multiDevice
    ? isMobileOnlyFrame
      ? [
          {
            id: "mobile",
            label: "Mobile 390×820",
            width: 390,
            height: 820,
            maxCapH: 1800,
            captureByDefault: true,
            checkFold: true
          },
          {
            id: "tablet",
            label: "Tablet 768×900",
            width: 768,
            height: 900,
            maxCapH: 1800,
            captureByDefault: true
          }
        ]
      : [
          {
            id: "mobile",
            label: "Mobile 390×820",
            width: 390,
            height: 820,
            maxCapH: 1800,
            captureByDefault: true,
            checkFold: true
          },
          {
            id: "tablet",
            label: "Tablet 768×900",
            width: 768,
            height: 900,
            maxCapH: 1800,
            captureByDefault: true
          },
          {
            id: "hd720",
            label: "HD 1280×720",
            width: 1280,
            height: 720,
            maxCapH: 1800,
            captureByDefault: true,
            checkFold: true
          },
          {
            id: "desktop",
            label: "Desktop 1200×780",
            width: 1200,
            height: 780,
            maxCapH: 1800,
            captureByDefault: false
          },
          {
            id: "2k",
            label: "2K 2560×1440",
            width: 2560,
            height: 1440,
            maxCapH: 1800,
            captureByDefault: false
          },
          {
            id: "4k",
            label: "4K 3840×2160",
            width: 3840,
            height: 2160,
            maxCapH: 2200,
            captureByDefault: true
          }
        ]
    : [
        {
          id: "current",
          label: `${baseWidth}×${baseHeight}`,
          width: baseWidth,
          height: baseHeight,
          maxCapH: 2200,
          captureByDefault: true,
          checkFold: true
        }
      ];

  const auto = params.automatic;
  if (multiDevice) {
    for (let i=presets.length-1;i>=0;i--) {
      const vp=presets[i];
      if ((vp.width===baseWidth && vp.height===baseHeight) || (auto?.compact && vp.width>768)) presets.splice(i,1);
    }
    presets.unshift({ id: "current", label: baseWidth + "×" + baseHeight, width: baseWidth, height: baseHeight, maxCapH: 2200, captureByDefault: true, checkFold:true });
  }
  return { presets, baseWidth, baseHeight, multiDevice, auto };
}
