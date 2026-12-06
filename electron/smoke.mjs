import { writeFileSync } from "node:fs";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export async function smoke(main) {
  const result = await main.webContents.executeJavaScript(
    `(async () => ({ bridge: !!window.youglishDesktop, nodeExposed: typeof process !== 'undefined', origin: await window.youglishDesktop.invoke('player_origin'), settings: await window.youglishDesktop.invoke('get_settings'), jobs: await window.youglishDesktop.invoke('jobs'), text: document.body.innerText.includes('YouGlish'), denied: await window.youglishDesktop.invoke('session_snapshot').then(() => false, () => true) }))()`,
  );
  if (
    !result.bridge ||
    result.nodeExposed ||
    !result.text ||
    !result.denied ||
    !/^http:\/\/127\.0\.0\.1:\d+$/.test(result.origin) ||
    result.jobs.length
  )
    throw new Error("Desktop smoke check failed");
  console.log(
    "ELECTRON_SMOKE_OK: isolated renderer, preload bridge, settings, player origin, queue, IPC allowlist",
  );
  if (process.env.YOUGLISH_ELECTRON_NETWORK_SMOKE) {
    await main.webContents.executeJavaScript(
      "document.getElementById('phrase').focus()",
    );
    await main.webContents.insertText("hello");
    await main.webContents.executeJavaScript(
      "document.querySelector('.search-row').requestSubmit()",
      true,
    );
    let loaded = false,
      selected = false,
      playing = false;
    for (let i = 0; i < 45; i++) {
      await wait(1000);
      const frame = main.webContents.mainFrame.framesInSubtree.find((f) =>
        f.url.startsWith(result.origin + "/youglish.html?"),
      );
      if (!frame) continue;
      try {
        const state = await frame.executeJavaScript(
          "({ loaded: typeof widget !== 'undefined' && !!widget, selected: typeof videoId !== 'undefined' && videoId.length === 11, playing: typeof playerState !== 'undefined' && playerState === 1 })",
        );
        loaded ||= state.loaded;
        selected ||= state.selected;
        playing ||= state.playing;
        if (playing) break;
      } catch {
        /* iframe navigation can replace a frame between checks */
      }
    }
    console.log(
      `ELECTRON_NETWORK_SMOKE: widget=${loaded} selected=${selected} playing=${playing}`,
    );
    if (!loaded || !selected || !playing) process.exitCode = 2;
  }
  if (process.env.YOUGLISH_ELECTRON_SCREENSHOT)
    writeFileSync(
      process.env.YOUGLISH_ELECTRON_SCREENSHOT,
      (await main.webContents.capturePage()).toPNG(),
    );
}
