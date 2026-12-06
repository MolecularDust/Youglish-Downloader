// Real Chromium navigation against an entirely synthetic HTTPS provider chain.
// This fixture has no external network requests, credentials or user profile access.
import { app, BrowserWindow, session } from "electron";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { setTimeout as delay } from "node:timers/promises";
import { AccountWindow } from "../account-window.mjs";
const profile = mkdtempSync(join(tmpdir(), "youglish-account-fixture-"));
app.setPath("userData", profile);
app.setPath("sessionData", join(profile, "Chromium"));
const watchdog = setTimeout(() => app.exit(1), 20_000);
process.on("exit", () => {
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    /* OS locks release on process exit. */
  }
});
void app
  .whenReady()
  .then(async () => {
    const ses = session.fromPartition("persist:account-fixture");
    const visited = [];
    ses.protocol.handle("https", (request) => {
      const u = new URL(request.url);
      visited.push(u.hostname);
      const redirect = (url) =>
        new Response(null, { status: 302, headers: { Location: url } });
      if (u.searchParams.get("scenario") === "blocked")
        return redirect(
          "https://untrusted.example/SetSID?token=PRIVATE_FIXTURE",
        );
      if (u.searchParams.get("scenario") === "failed") return Response.error();
      if (u.hostname === "www.youtube.com" && u.pathname === "/signin")
        return redirect("https://accounts.google.com/ServiceLogin");
      if (u.hostname === "accounts.google.com")
        return redirect(
          "https://accounts.youtube.com/accounts/SetSID?fixture=example",
        );
      if (u.hostname === "accounts.youtube.com")
        return redirect("https://www.youtube.com/channel_switcher");
      return new Response("<h1>Fixture YouTube channel picker</h1>", {
        headers: { "content-type": "text/html" },
      });
    });
    const account = new AccountWindow({
      session: ses,
      createWindow: (options) => {
        const window = new BrowserWindow({ ...options, show: false });
        window.show = () => {}; // Keep the automated account fixture off the user's desktop.
        return window;
      },
    });
    async function loaded(predicate) {
      for (let i = 0; i < 100; i++) {
        await delay(50);
        if (
          !account.window.webContents.isLoading() &&
          predicate(account.window.webContents.getURL())
        )
          return;
      }
      throw new Error("Account fixture navigation did not finish");
    }
    account.open("https://www.youtube.com/signin");
    await loaded((url) => url === "https://www.youtube.com/channel_switcher");
    assert.ok(visited.includes("accounts.youtube.com"));
    assert.equal(account.window.webContents.session, ses);
    assert.deepEqual(
      await account.window.webContents.executeJavaScript(
        "({text:document.body.innerText.trim(),privileged:typeof window.youglishDesktop !== 'undefined' || typeof require !== 'undefined' || typeof process !== 'undefined'})",
      ),
      { text: "Fixture YouTube channel picker", privileged: false },
    );
    account.open("https://www.youtube.com/signin?scenario=blocked");
    await loaded((url) => url.startsWith("data:text/html"));
    const blocked = await account.window.webContents.executeJavaScript(
      "document.body.innerText",
    );
    assert.match(blocked, /YouTube connection stopped/);
    assert.match(blocked, /untrusted.example/);
    assert.doesNotMatch(blocked, /PRIVATE_FIXTURE|SetSID/);
    account.open("https://www.youtube.com/signin?scenario=failed");
    await loaded((url) => url.startsWith("data:text/html"));
    assert.match(
      await account.window.webContents.executeJavaScript(
        "document.body.innerText",
      ),
      /Check your connection/,
    );
    console.log(
      "ACCOUNT_NAVIGATION_OK: Google/YouTube handoff, persistent session, isolation, blocked redirect and network error pages",
    );
    account.window.destroy();
    clearTimeout(watchdog);
    app.quit();
  })
  .catch(() => {
    console.error("Account navigation fixture failed");
    app.exit(1);
  });
