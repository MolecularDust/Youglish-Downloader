import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  session,
  shell,
  protocol,
  net,
} from "electron";
import { join, dirname, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { existsSync, mkdirSync } from "node:fs";
import { WorkerClient } from "./worker-client.mjs";
import {
  commands,
  trustedSender,
  accountURL,
  sessionSnapshot,
} from "./security.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// Separate app identity/profile during migration: never open or import the Tauri WebView profile.
app.setName("YouGlish Downloader Electron");
const portable =
  process.platform === "win32" &&
  existsSync(join(dirname(app.getPath("exe")), "portable.marker"));
const profile =
  process.env.YOUGLISH_ELECTRON_PROFILE ||
  (portable
    ? join(dirname(app.getPath("exe")), "Data", "Electron")
    : join(app.getPath("appData"), "com.mike.phoneticcutter.electron"));
mkdirSync(profile, { recursive: true, mode: 0o700 });
app.setPath("userData", profile);
app.setPath("sessionData", join(profile, "Chromium"));
if (!app.requestSingleInstanceLock()) app.quit();
else
  void start().catch(() => {
    console.error("Electron initialization failed.");
    app.exit(1);
  });

async function start() {
  if (process.env.YOUGLISH_ELECTRON_SMOKE)
    setTimeout(() => {
      console.error("Electron smoke test timed out");
      app.exit(1);
    }, 70_000).unref();
  let main,
    account,
    worker,
    closing = false,
    quitReady = false;
  const appURL = "youglish-app://ui/index.html";
  // Register before ready so the packaged renderer has a secure origin, never file:// privileges.
  protocol.registerSchemesAsPrivileged([
    {
      scheme: "youglish-app",
      privileges: { standard: true, secure: true, supportFetchAPI: true },
    },
  ]);
  await app.whenReady();
  const browserSession = session.fromPartition("persist:youglish");
  for (const ses of [session.defaultSession, browserSession]) {
    ses.setPermissionRequestHandler((_contents, _permission, callback) =>
      callback(false),
    );
    ses.setPermissionCheckHandler(() => false);
  }
  browserSession.protocol.handle("youglish-app", (request) => {
    const u = new URL(request.url);
    const path = resolve(root, "dist", "." + decodeURIComponent(u.pathname));
    if (u.hostname !== "ui" || !path.startsWith(resolve(root, "dist") + sep))
      return new Response("Not found", { status: 404 });
    return net.fetch(pathToFileURL(path).href);
  });
  browserSession.webRequest.onHeadersReceived((details, callback) => {
    if (!details.url.startsWith("youglish-app://"))
      return callback({ responseHeaders: details.responseHeaders });
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        "Content-Security-Policy": [
          "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https://i.ytimg.com; frame-src http://127.0.0.1:*; connect-src 'self'; object-src 'none'; base-uri 'none'",
        ],
      },
    });
  });
  const media = app.isPackaged
    ? join(process.resourcesPath, "media")
    : join(root, ".tools/electron/media");
  const executable = app.isPackaged
    ? join(
        process.resourcesPath,
        "worker",
        process.platform === "win32"
          ? "youglish-worker.exe"
          : "youglish-worker",
      )
    : join(
        root,
        "src-tauri/target/debug",
        process.platform === "win32"
          ? "youglish-worker.exe"
          : "youglish-worker",
      );
  const workerEnv = { ...process.env };
  if (portable) {
    const temp = join(profile, "Temp");
    mkdirSync(temp, { recursive: true });
    Object.assign(workerEnv, {
      TEMP: temp,
      TMP: temp,
      DENO_DIR: join(profile, "Deno"),
    });
  }
  worker = new WorkerClient(executable, {
    env: workerEnv,
    data: join(profile, "Backend"),
    media,
    snapshot: async () => sessionSnapshot(await browserSession.cookies.get({})),
    confirm: async (name) => {
      if (closing || !main || main.isDestroyed()) return "cancel";
      const { response } = await dialog.showMessageBox(main, {
        type: "warning",
        title: "File already exists",
        message: `“${name}” already exists in this folder.`,
        detail:
          "Replace the existing file, keep both files, or discard the new clip.",
        buttons: ["Replace", "Keep both", "Cancel"],
        defaultId: 2,
        cancelId: 2,
      });
      return ["replace", "keep", "cancel"][response] || "cancel";
    },
  });
  worker.on("job", (job) => {
    if (main && !main.isDestroyed()) main.webContents.send("desktop:job", job);
  });
  function sessionWindow(url) {
    if (!accountURL(url)) throw new Error("Unsupported account page");
    if (!account || account.isDestroyed()) {
      account = new BrowserWindow({
        title: "YouGlish Downloader — YouTube",
        width: 1080,
        height: 900,
        webPreferences: {
          session: browserSession,
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
        },
      });
      account.webContents.on("will-navigate", (event, url) => {
        if (!accountURL(url)) event.preventDefault();
      });
      account.webContents.on("will-redirect", (event, url) => {
        if (!accountURL(url)) event.preventDefault();
      });
      account.webContents.setWindowOpenHandler(({ url }) => {
        if (accountURL(url)) void account.loadURL(url);
        return { action: "deny" };
      });
    }
    void account.loadURL(url);
    account.show();
    account.focus();
  }
  ipcMain.handle("desktop:invoke", async (event, command, args = {}) => {
    if (
      !main ||
      !trustedSender(event, main.webContents, appURL) ||
      !commands.has(command) ||
      closing
    )
      throw new Error("Unsupported desktop request");
    if (!args || typeof args !== "object" || Array.isArray(args))
      throw new Error("Invalid desktop arguments");
    switch (command) {
      case "pick_folder": {
        const r = await dialog.showOpenDialog(main, {
          properties: ["openDirectory"],
        });
        return r.canceled ? null : r.filePaths[0];
      }
      case "pick_cookies": {
        const r = await dialog.showOpenDialog(main, {
          properties: ["openFile"],
          filters: [{ name: "Netscape cookies", extensions: ["txt"] }],
        });
        return r.canceled ? null : r.filePaths[0];
      }
      case "read_clipboard": {
        const text = clipboard.readText().trim();
        if (!text)
          throw new Error(
            "The clipboard contains no text. Copy a video link first.",
          );
        return text;
      }
      case "copy_youtube_link":
        clipboard.writeText(await worker.call("normalize_url", args));
        return;
      case "open_youtube":
        return shell.openExternal(await worker.call("normalize_url", args));
      case "reveal":
        shell.showItemInFolder(await worker.call("completed_path", args));
        return;
      case "youtube_sign_in_window":
        sessionWindow("https://accounts.google.com/");
        return;
      case "youtube_connect_window":
        sessionWindow("https://www.youtube.com/signin");
        return;
      case "youtube_playback_test":
        sessionWindow("https://www.youtube.com/watch?v=I2xDZlpInik&t=1034s");
        return;
      case "youtube_playback_window":
        sessionWindow(await worker.call("playback_url", args));
        return;
      case "test_youglish_window":
        sessionWindow(await worker.call("youglish_url", args));
        return;
      default:
        return worker.call(command, args);
    }
  });
  async function createWindow() {
    main = new BrowserWindow({
      title: "YouGlish Downloader — Electron",
      width: 1080,
      height: 900,
      minWidth: 760,
      minHeight: 650,
      show: !process.env.YOUGLISH_ELECTRON_SMOKE,
      webPreferences: {
        session: browserSession,
        preload: join(root, "electron/preload.cjs"),
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
      },
    });
    main.webContents.on("will-navigate", (e, url) => {
      if (url !== appURL) e.preventDefault();
    });
    main.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    await main.loadURL(appURL);
    if (process.env.YOUGLISH_ELECTRON_SMOKE) {
      const { smoke } = await import("./smoke.mjs");
      await smoke(main);
      app.quit();
    }
  }
  app.on("second-instance", () => {
    main?.show();
    main?.focus();
  });
  app.on("activate", () => {
    if (main && !main.isDestroyed()) {
      main.show();
      main.focus();
    }
  });
  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", (event) => {
    if (quitReady) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    void worker.stop().finally(() => {
      quitReady = true;
      app.quit();
    });
  });
  try {
    await createWindow();
  } catch {
    console.error(
      "Desktop startup failed. Rebuild the Electron app and media worker.",
    );
    process.exitCode = 1;
    app.quit();
  }
}
