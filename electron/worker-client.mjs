import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { EventEmitter } from "node:events";

export class WorkerClient extends EventEmitter {
  #pending = new Map();
  #sequence = 0;
  #child;
  #closed = false;
  constructor(
    executable,
    { data, media, snapshot, confirm, env = process.env },
  ) {
    super();
    this.#child = spawn(executable, [], {
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      env: { ...env, YOUGLISH_WORKER_DATA: data, YOUGLISH_MEDIA_ROOT: media },
    });
    // Never echo raw media diagnostics or protocol payloads (they can contain signed URLs/cookies).
    this.#child.stderr.resume();
    this.#child.stdin.on("error", () => this.#fail("Media worker pipe closed"));
    const lines = createInterface({ input: this.#child.stdout });
    lines.on("line", async (line) => {
      let m;
      try {
        m = JSON.parse(line);
      } catch {
        return this.#fail("Invalid media worker response");
      }
      if (m.ready) return this.emit("ready");
      if (m.event === "job") return this.emit("job", m.payload);
      if (Number.isSafeInteger(m.callback)) {
        try {
          let result;
          if (m.command === "session_snapshot") result = await snapshot();
          else if (
            m.command === "confirm_overwrite" &&
            typeof m.payload === "string"
          )
            result = await confirm(m.payload);
          else throw new Error("Unsupported callback");
          this.#write({ callbackResult: m.callback, result });
        } catch {
          // Known authentication message is safe; no raw Electron/OS error crosses the pipe.
          this.#write({
            callbackResult: m.callback,
            error:
              m.command === "session_snapshot"
                ? "Connect YouTube in Account & Settings first, then select your channel. No signed-in YouTube cookies were found."
                : "Could not confirm file replacement",
          });
        }
        return;
      }
      const pending = this.#pending.get(m.id);
      if (!pending) return;
      this.#pending.delete(m.id);
      clearTimeout(pending.timer);
      if (m.error) pending.reject(new Error(m.error));
      else pending.resolve(m.result);
    });
    this.#child.on("error", () => {
      this.#closed = true;
      this.#fail("Cannot start media worker. Rebuild the desktop app.");
    });
    this.#child.on("exit", () => {
      this.#closed = true;
      this.#fail("Media worker stopped. Reopen the desktop app.");
      this.emit("stopped");
    });
  }
  #write(message) {
    if (
      this.#closed ||
      this.#child.stdin.destroyed ||
      this.#child.stdin.writableEnded
    )
      return;
    this.#child.stdin.write(JSON.stringify(message) + "\n");
  }
  #fail(message) {
    for (const p of this.#pending.values()) {
      clearTimeout(p.timer);
      p.reject(new Error(message));
    }
    this.#pending.clear();
  }
  call(command, args = {}) {
    if (this.#closed)
      return Promise.reject(new Error("Media worker is unavailable"));
    const id = ++this.#sequence;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(id);
        reject(new Error("Media operation timed out"));
      }, 180_000);
      this.#pending.set(id, { resolve, reject, timer });
      this.#write({ id, command, args });
    });
  }
  async stop() {
    if (this.#closed) return;
    await new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.#child.kill();
        resolve();
      }, 15_000);
      this.#child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      this.#child.stdin.end();
    });
  }
}
