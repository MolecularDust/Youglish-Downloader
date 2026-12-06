import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { AccountWindow, accountFailurePage } from "./account-window.mjs";
class Window {
  webContents = new EventEmitter();
  loads = [];
  stopped = 0;
  destroyed = false;
  constructor(options) {
    this.options = options;
    this.webContents.stop = () => this.stopped++;
    this.webContents.setWindowOpenHandler = (fn) => {
      this.popup = fn;
    };
  }
  isDestroyed() {
    return this.destroyed;
  }
  show() {}
  focus() {}
  loadURL(url) {
    this.loads.push(url);
    return Promise.resolve();
  }
}
function fixture() {
  const session = {};
  const account = new AccountWindow({
    session,
    createWindow: (options) => new Window(options),
  });
  account.open("https://www.youtube.com/signin");
  return { account, window: account.window, session };
}
const body = (url) => decodeURIComponent(url.split(",").slice(1).join(","));
test("Google-to-YouTube session handoff proceeds without granting app privileges", () => {
  const { window, session } = fixture();
  let blocked = false;
  for (const url of [
    "https://accounts.google.com/ServiceLogin",
    "https://accounts.youtube.com/accounts/SetSID?fixture=example",
    "https://www.youtube.com/channel_switcher",
  ]) {
    window.webContents.emit("will-redirect", {
      url,
      isMainFrame: true,
      preventDefault: () => {
        blocked = true;
      },
    });
  }
  assert.equal(blocked, false);
  assert.deepEqual(window.loads, ["https://www.youtube.com/signin"]);
  assert.deepEqual(window.options.webPreferences, {
    session,
    nodeIntegration: false,
    contextIsolation: true,
    sandbox: true,
  });
});
test("a blocked main-frame redirect shows an explanation without leaking tokens", () => {
  const { account, window } = fixture();
  let blocked = false;
  window.webContents.emit(
    "will-redirect",
    {
      preventDefault: () => {
        blocked = true;
      },
    },
    "https://untrusted.example/SetSID?token=PRIVATE_TOKEN",
    false,
    true,
  );
  assert.equal(blocked, true);
  const html = body(window.loads.at(-1));
  assert.match(html, /connection stopped/);
  assert.match(html, /untrusted.example/);
  assert.doesNotMatch(html, /PRIVATE_TOKEN|SetSID/);
  // The account session/window is reused when the user retries the step.
  account.open("https://www.youtube.com/signin");
  assert.equal(account.window, window);
  assert.equal(window.loads.at(-1), "https://www.youtube.com/signin");
});
test("subframe redirects do not cancel the top-level sign-in navigation", () => {
  const { window } = fixture();
  for (const event of [
    { isMainFrame: false, url: "https://static.example/" },
    {},
  ]) {
    window.webContents.emit(
      "will-redirect",
      {
        ...event,
        preventDefault: () => assert.fail("subframe navigation was blocked"),
      },
      "https://static.example/",
      false,
      false,
    );
  }
  assert.equal(window.loads.length, 1);
});
test("load errors render a useful page and expected navigation aborts stay silent", async () => {
  const { account, window } = fixture();
  window.webContents.emit(
    "did-fail-load",
    {},
    -3,
    "ERR_ABORTED",
    "https://www.youtube.com/signin",
    true,
  );
  window.webContents.emit(
    "did-fail-load",
    {},
    -105,
    "ERR_NAME_NOT_RESOLVED",
    "https://image.example/",
    false,
  );
  assert.equal(window.loads.length, 1);
  window.webContents.emit(
    "did-fail-load",
    {},
    -105,
    "ERR_NAME_NOT_RESOLVED",
    "https://www.youtube.com/signin?token=PRIVATE",
    true,
  );
  assert.match(body(window.loads.at(-1)), /Check your connection/);
  assert.doesNotMatch(body(window.loads.at(-1)), /PRIVATE/);
  account.open("https://www.youtube.com/signin");
  let reject;
  window.loadURL = (url) => {
    window.loads.push(url);
    return new Promise((_resolve, r) => {
      reject = r;
    });
  };
  account.open("https://accounts.google.com/");
  reject({ code: "ERR_CONNECTION_REFUSED" });
  await Promise.resolve();
  assert.match(body(window.loads.at(-1)), /connection stopped/);
});
test("failure content contains no executable script or raw redirect information", () => {
  const html = body(
    accountFailurePage(
      "blocked",
      "https://untrusted.example/%3Cscript%3E?token=PRIVATE",
    ),
  );
  assert.doesNotMatch(html, /<script|PRIVATE|%3Cscript/);
  assert.match(html, /default-src 'none'/);
});
