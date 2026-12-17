import assert from "node:assert/strict";
import test from "node:test";
import { shellRevealPath } from "./reveal.mjs";

test("Reveal converts verbatim Windows drive and UNC paths for Explorer", () => {
  const local = String.raw`G:\My Drive\example, it's a clip..mp4`;
  const network = String.raw`\\server\share\clip.mp4`;
  assert.equal(
    shellRevealPath(
      String.raw`\\?\G:\My Drive\example, it's a clip..mp4`,
      "win32",
    ),
    local,
  );
  assert.equal(
    shellRevealPath(String.raw`\\?\UNC\server\share\clip.mp4`, "win32"),
    network,
  );
  assert.equal(shellRevealPath(local, "win32"), local);
  assert.equal(shellRevealPath(network, "win32"), network);
  assert.equal(
    shellRevealPath("/Volumes/Clips/clip.mp4", "darwin"),
    "/Volumes/Clips/clip.mp4",
  );
});
