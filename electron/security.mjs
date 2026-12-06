export const commands = new Set([
  "installed_browsers",
  "get_settings",
  "save_settings",
  "player_origin",
  "jobs",
  "clear_completed",
  "analyze",
  "caption_track",
  "enqueue",
  "retry",
  "control",
  "reveal",
  "pick_folder",
  "pick_cookies",
  "read_clipboard",
  "copy_youtube_link",
  "open_youtube",
  "test_youglish_window",
  "youtube_sign_in_window",
  "youtube_connect_window",
  "youtube_playback_test",
  "youtube_playback_window",
]);
export function trustedSender(event, contents, appURL) {
  return (
    event.sender === contents &&
    event.senderFrame === contents.mainFrame &&
    event.senderFrame?.url === appURL
  );
}
export function accountURL(input) {
  try {
    const u = new URL(input);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      [
        "accounts.google.com",
        "accounts.youtube.com",
        "www.google.com",
        "myaccount.google.com",
        "consent.google.com",
        "consent.youtube.com",
        "www.youtube.com",
        "youtube.com",
        "youglish.com",
        "www.youglish.com",
      ].includes(u.hostname)
    );
  } catch {
    return false;
  }
}
export function sessionSnapshot(cookies, now = Date.now() / 1000) {
  let authenticated = false;
  const lines = ["# Netscape HTTP Cookie File"];
  for (const c of cookies) {
    const domain = c.domain?.replace(/^\./, "");
    if (!(domain === "youtube.com" || domain?.endsWith(".youtube.com")))
      continue;
    if (
      [c.domain, c.path || "/", c.name, c.value].some(
        (v) => typeof v !== "string" || /[\t\r\n]/.test(v),
      )
    )
      continue;
    const expiry = c.session ? 0 : Math.floor(c.expirationDate || 0);
    if (expiry && expiry <= now) continue;
    if (
      ["SID", "SAPISID", "__Secure-3PAPISID", "__Secure-1PAPISID"].includes(
        c.name,
      )
    )
      authenticated = true;
    lines.push(
      `${c.httpOnly ? "#HttpOnly_" : ""}${c.domain}\t${c.hostOnly === false || c.domain.startsWith(".") ? "TRUE" : "FALSE"}\t${c.path || "/"}\t${c.secure ? "TRUE" : "FALSE"}\t${expiry}\t${c.name}\t${c.value}`,
    );
  }
  if (!authenticated)
    throw new Error(
      "Connect YouTube in Account & Settings first, then select your channel. No signed-in YouTube cookies were found.",
    );
  return lines.join("\n") + "\n";
}
