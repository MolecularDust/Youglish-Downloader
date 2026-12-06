import test from "node:test";
import assert from "node:assert/strict";
import {
  accountURL,
  commands,
  sessionSnapshot,
  trustedSender,
} from "./security.mjs";
test("only the local top-level app frame can invoke commands", () => {
  const contents = { mainFrame: { url: "youglish-app://ui/index.html" } };
  const event = { sender: contents, senderFrame: contents.mainFrame };
  assert.equal(trustedSender(event, contents, contents.mainFrame.url), true);
  assert.equal(
    trustedSender({ ...event, sender: {} }, contents, contents.mainFrame.url),
    false,
  );
  assert.equal(
    trustedSender(
      { ...event, senderFrame: { url: contents.mainFrame.url } },
      contents,
      contents.mainFrame.url,
    ),
    false,
  );
  contents.mainFrame.url = "https://www.youtube.com/";
  assert.equal(
    trustedSender(event, contents, "youglish-app://ui/index.html"),
    false,
  );
  assert.equal(commands.has("completed_path"), false);
  assert.equal(commands.has("session_snapshot"), false);
});
test("account navigation rejects arbitrary hosts, schemes and credentials", () => {
  for (const url of [
    "https://accounts.google.com/",
    "https://accounts.youtube.com/accounts/SetSID?fixture=example",
    "https://www.youtube.com/signin",
    "https://youglish.com/pronounce/hi/english",
  ])
    assert.equal(accountURL(url), true);
  for (const url of [
    "file:///etc/passwd",
    "javascript:alert(1)",
    "http://www.youtube.com/",
    "https://www.youtube.com.evil.test/",
    "https://accounts.youtube.com.evil.test/accounts/SetSID",
    "https://evil.youtube.com/",
    "https://evil@www.youtube.com/",
    "https://www.youtube.com:8443/",
  ])
    assert.equal(accountURL(url), false);
});
test("cookie snapshots filter domains/expiry and preserve Chromium domain scope", () => {
  const cookie = {
    domain: ".youtube.com",
    hostOnly: false,
    path: "/",
    name: "SAPISID",
    value: "fixture",
    secure: true,
    httpOnly: true,
    expirationDate: 2000,
  };
  const text = sessionSnapshot(
    [
      cookie,
      { ...cookie, domain: ".google.com", value: "excluded" },
      { ...cookie, name: "old", expirationDate: 10 },
      { ...cookie, name: "invalid", value: "bad\nline" },
      { ...cookie, domain: "youtube.com.evil.test", value: "excluded" },
    ],
    1000,
  );
  assert.equal(
    text,
    "# Netscape HTTP Cookie File\n#HttpOnly_.youtube.com\tTRUE\t/\tTRUE\t2000\tSAPISID\tfixture\n",
  );
  assert.throws(
    () => sessionSnapshot([{ ...cookie, expirationDate: 10 }], 1000),
    /Connect YouTube/,
  );
  assert.match(
    sessionSnapshot(
      [{ ...cookie, session: true, domain: "www.youtube.com", hostOnly: true }],
      1000,
    ),
    /www.youtube.com\tFALSE\t\/\tTRUE\t0/,
  );
});
