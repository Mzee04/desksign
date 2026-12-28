import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const PORT = 3079;
const CDP_PORT = 9279;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const SHOTS_DIR = "/workspace/desksign/shots";
fs.mkdirSync(SHOTS_DIR, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForHttp(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return res;
    } catch {}
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 1;
    this.pending = new Map();
    this.consoleErrors = [];
    this.pageErrors = [];
  }
  async open() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === "Runtime.exceptionThrown") {
        this.pageErrors.push(msg.params?.exceptionDetails?.text || "exception");
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
        this.consoleErrors.push(
          (msg.params.args || []).map((a) => a.value ?? a.description ?? "").join(" ")
        );
      }
    });
  }
  send(method, params = {}) {
    const id = this.id++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      returnByValue: true,
      awaitPromise: true,
    });
    if (res.exceptionDetails) throw new Error(res.exceptionDetails.text);
    return res.result?.value;
  }
  async screenshot(filename) {
    const { data } = await this.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
    });
    const out = path.join(SHOTS_DIR, filename);
    fs.writeFileSync(out, Buffer.from(data, "base64"));
    return out;
  }
  close() {
    this.ws.close();
  }
}

const server = spawn("npx", ["next", "start", "-p", String(PORT), "-H", "127.0.0.1"], {
  cwd: "/workspace/desksign",
  stdio: ["ignore", "pipe", "pipe"],
});

const chrome = spawn(
  "/usr/bin/google-chrome",
  [
    "--headless=new",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-dev-shm-usage",
    `--remote-debugging-port=${CDP_PORT}`,
    "--window-size=1440,900",
    "about:blank",
  ],
  { stdio: ["ignore", "pipe", "pipe"] }
);

try {
  const statusRes = await waitForHttp(`${BASE_URL}/api/sign-speak/status`);
  const statusJson = await statusRes.json();
  console.log("API /status:", JSON.stringify(statusJson));

  const targetsRes = await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/list`);
  const targets = await targetsRes.json();
  const pageTarget = targets.find((t) => t.type === "page");
  if (!pageTarget) throw new Error("No Chrome page target");

  const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
  await cdp.open();
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    width: 1440,
    height: 900,
    deviceScaleFactor: 1,
    mobile: false,
  });

  await cdp.send("Page.navigate", { url: BASE_URL });
  await sleep(2600);
  await cdp.screenshot("01-home-airport.png");

  // Click Airport Gate Rebooking scenario
  await cdp.eval(`
    (() => {
      const btn = [...document.querySelectorAll("button")].find(b => b.textContent?.includes("Airport Gate Rebooking"));
      if (!btn) throw new Error("Airport scenario button not found");
      btn.click();
      return true;
    })()
  `);
  await sleep(2300);
  await cdp.screenshot("02-airport-confirm-gate.png");

  // Click Fix Gate B40 -> Gate B14, then Confirm & Speak, then Rebooked Gate B14 prompt
  await cdp.eval(`
    (() => {
      const fixBtn = [...document.querySelectorAll("button")].find(b => b.textContent?.includes("Gate B14") && b.textContent?.includes("Fix"));
      if (!fixBtn) throw new Error("Fix button not found");
      fixBtn.click();
      return true;
    })()
  `);
  await sleep(250);
  await cdp.eval(`
    (() => {
      const confirmBtn = [...document.querySelectorAll("button")].find(b => b.textContent?.includes("Confirm & Speak to Staff"));
      if (!confirmBtn) throw new Error("Confirm button not found");
      confirmBtn.click();
      return true;
    })()
  `);
  await sleep(300);
  await cdp.eval(`
    (() => {
      const promptBtn = [...document.querySelectorAll("button")].find(b => b.textContent?.includes("Rebooked · Gate B14 Ready"));
      if (!promptBtn) throw new Error("Staff prompt button not found");
      promptBtn.click();
      return true;
    })()
  `);
  await sleep(900);
  await cdp.screenshot("03-airport-confirmed-and-asl.png");

  // Click Clinic Low-Confidence Catch scenario, then open Certified Interpreter modal
  await cdp.eval(`
    (() => {
      const btn = [...document.querySelectorAll("button")].find(b => b.textContent?.includes("Clinic Check-In"));
      if (!btn) throw new Error("Clinic scenario button not found");
      btn.click();
      return true;
    })()
  `);
  await sleep(1800);
  await cdp.screenshot("04-clinic-low-confidence.png");

  await cdp.eval(`
    (() => {
      const btn = [...document.querySelectorAll("button")].find(b => b.textContent?.includes("Tap Certified Interpreter"));
      if (!btn) throw new Error("VRI button not found");
      btn.click();
      return true;
    })()
  `);
  await sleep(350);
  await cdp.screenshot("05-vri-modal.png");

  console.log("consoleErrors:", cdp.consoleErrors.length, cdp.consoleErrors);
  console.log("pageErrors:", cdp.pageErrors.length, cdp.pageErrors);
  cdp.close();
  if (cdp.consoleErrors.length > 0 || cdp.pageErrors.length > 0) {
    process.exitCode = 1;
  }
} finally {
  chrome.kill("SIGTERM");
  server.kill("SIGTERM");
}
