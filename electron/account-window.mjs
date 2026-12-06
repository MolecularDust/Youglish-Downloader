import { accountURL } from "./security.mjs";

export function accountFailurePage(reason, blockedURL) {
  let host = "";
  try {
    host = new URL(blockedURL).hostname;
  } catch {
    /* No URL or invalid destination. */
  }
  const escape = (text) =>
    text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const detail =
    reason === "blocked"
      ? `This sign-in page tried to open a destination the app does not allow.${host ? ` Blocked destination: ${host}.` : ""}`
      : "The account page could not load. Check your connection, then try again.";
  // No redirect paths, query strings, cookies, or provider error messages enter this page.
  return (
    "data:text/html;charset=utf-8," +
    encodeURIComponent(
      `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'"><title>YouTube connection stopped</title><style>body{margin:0;padding:64px;max-width:680px;font:18px/1.6 system-ui;color:#262833;background:#fff}h1{font-size:28px}p{color:#555}</style></head><body><h1>YouTube connection stopped</h1><p>${escape(detail)}</p><p>Close this window and retry the sign-in or Connect YouTube button in Account &amp; Settings. Your existing sign-in is kept.</p></body></html>`,
    )
  );
}

export class AccountWindow {
  #createWindow;
  #session;
  #window;
  #generation = 0;
  #failed = false;
  constructor({ createWindow, session }) {
    this.#createWindow = createWindow;
    this.#session = session;
  }
  get window() {
    return this.#window;
  }
  open(url) {
    if (!accountURL(url)) throw new Error("Unsupported account page");
    if (!this.#window || this.#window.isDestroyed()) {
      const window = this.#createWindow({
        title: "YouGlish Downloader — YouTube",
        width: 1080,
        height: 900,
        webPreferences: {
          session: this.#session,
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      });
      this.#window = window;
      const guard = (event, legacyURL, _inPlace, legacyMainFrame) => {
        // will-redirect also fires for iframes. They have no app privileges and retain
        // Chromium's own security policy; this allowlist applies to the top-level account page.
        if ((event.isMainFrame ?? legacyMainFrame ?? true) === false) return;
        const target = event.url ?? legacyURL;
        if (accountURL(target)) return;
        event.preventDefault();
        this.#failure("blocked", target);
      };
      window.webContents.on("will-navigate", guard);
      window.webContents.on("will-redirect", guard);
      window.webContents.on(
        "did-fail-load",
        (event, code, _description, _url, isMainFrame) => {
          if ((event.isMainFrame ?? isMainFrame) && code !== -3)
            this.#failure("load");
        },
      );
      window.webContents.on("render-process-gone", () => this.#failure("load"));
      window.webContents.setWindowOpenHandler(({ url }) => {
        if (accountURL(url)) this.#load(url);
        else this.#failure("blocked", url);
        return { action: "deny" };
      });
    }
    this.#load(url);
    this.#window.show();
    this.#window.focus();
  }
  #load(url) {
    const generation = ++this.#generation;
    this.#failed = false;
    void this.#window.loadURL(url).catch((error) => {
      // Switching steps or a provider redirect can abort a previous navigation.
      if (
        generation !== this.#generation ||
        error?.errno === -3 ||
        error?.code === "ERR_ABORTED"
      )
        return;
      this.#failure("load");
    });
  }
  #failure(reason, url) {
    if (this.#failed || !this.#window || this.#window.isDestroyed()) return;
    this.#failed = true;
    ++this.#generation;
    this.#window.webContents.stop();
    void this.#window.loadURL(accountFailurePage(reason, url)).catch(() => {});
  }
}
