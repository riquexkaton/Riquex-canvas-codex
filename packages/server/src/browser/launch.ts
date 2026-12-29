import fs from "node:fs";
import path from "node:path";
import type { Browser } from "playwright-core";

export function detectInstalledBrowser(): { executablePath?: string; channel?: "chrome" | "msedge" } {
  const envPath = process.env.RIQUEX_BROWSER_PATH || process.env.CHROME_PATH;
  if (envPath && fs.existsSync(envPath)) {
    return { executablePath: envPath };
  }

  const platform = process.platform;
  const candidates: string[] = [];

  if (platform === "win32") {
    const pf = process.env.ProgramFiles || "C:\\Program Files";
    const pf86 = process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)";
    const local = process.env.LocalAppData || "";
    candidates.push(
      path.join(pf, "Google", "Chrome", "Application", "chrome.exe"),
      path.join(pf86, "Google", "Chrome", "Application", "chrome.exe"),
      ...(local ? [path.join(local, "Google", "Chrome", "Application", "chrome.exe")] : []),
      path.join(pf, "Microsoft", "Edge", "Application", "msedge.exe"),
      path.join(pf86, "Microsoft", "Edge", "Application", "msedge.exe"),
      ...(local ? [path.join(local, "Microsoft", "Edge", "Application", "msedge.exe")] : []),
      path.join(pf, "BraveSoftware", "Brave-Browser", "Application", "brave.exe"),
      ...(local ? [path.join(local, "BraveSoftware", "Brave-Browser", "Application", "brave.exe")] : [])
    );
  } else if (platform === "darwin") {
    candidates.push(
      "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
      "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
      "/Applications/Arc.app/Contents/MacOS/Arc",
      "/Applications/Chromium.app/Contents/MacOS/Chromium"
    );
  } else {
    candidates.push(
      "/usr/bin/google-chrome",
      "/usr/bin/google-chrome-stable",
      "/usr/bin/chromium",
      "/usr/bin/chromium-browser",
      "/usr/bin/brave-browser",
      "/usr/bin/microsoft-edge"
    );
  }

  for (const c of candidates) {
    if (c && fs.existsSync(c)) {
      return { executablePath: c };
    }
  }

  return { channel: "chrome" };
}

export async function launchBrowser(): Promise<Browser> {
  let chromium: (typeof import("playwright-core"))["chromium"];
  try {
    ({ chromium } = await import("playwright-core"));
  } catch {
    throw new Error(
      "La extracción de URLs y revisión visual requieren 'playwright-core'. Reinstala las dependencias de Riquex Canvas para Codex."
    );
  }

  const launchTarget = detectInstalledBrowser();
  const baseArgs = [
    "--disable-blink-features=AutomationControlled",
    "--no-sandbox",
    "--disable-dev-shm-usage"
  ];

  try {
    return await chromium.launch({
      headless: true,
      ...launchTarget,
      args: baseArgs
    });
  } catch (err) {
    if (launchTarget.channel === "chrome") {
      try {
        return await chromium.launch({
          headless: true,
          channel: "msedge",
          args: baseArgs
        });
      } catch {
        throw new Error(
          "No se encontró Google Chrome, Microsoft Edge, Brave ni Chromium instalado. Instala uno o define RIQUEX_BROWSER_PATH."
        );
      }
    }
    throw err;
  }
}
