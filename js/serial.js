import { limits } from "./controller.js";
export function parse(line) {
  if (!/^V3,\d+,\d+,\d+,\d+,\d+$/.test(line)) return null;
  const v = line.split(",").slice(1).map(Number);
  if (
    [...limits, 150].some((m, i) => v[i] < 90 || v[i] > m) ||
    ![90, 180].includes(v[4])
  )
    return null;
  v[4] = v[4] === 90 ? 5 : 175;
  return v;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export class Board {
  constructor(lost) {
    this.lost = lost;
    this.queue = Promise.resolve();
    this.last = "";
    this.at = -Infinity;
    this.rev = 0;
  }
  async open() {
    this.port = await navigator.serial.requestPort();
    if (this.closing) throw Error("연결 취소");
    await this.port.open({ baudRate: 9600 });
    if (this.closing) {
      await this.port.close();
      throw Error("연결 취소");
    }
    this.writer = this.port.writable.getWriter();
    this.reader = this.port.readable.getReader();
    this.reading = this.read();
    await wait(2000);
    return this.hold(5);
  }
  async read() {
    let buffer = "";
    const decoder = new TextDecoder();
    try {
      while (true) {
        const { done, value } = await this.reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop().slice(-100);
        for (const l of lines) {
          const v = parse(l.trim());
          if (v) this.reply?.(v);
        }
      }
    } catch (e) {
      if (!this.closing) console.warn(e);
    } finally {
      this.reader.releaseLock();
      if (!this.closing) this.lost();
    }
  }
  write(line) {
    const rev = this.rev;
    const run = this.queue.then(async () => {
      if (rev !== this.rev || !this.writer) return;
      await this.writer.write(new TextEncoder().encode(line + "\n"));
    });
    this.queue = run.catch(() => {});
    return run;
  }
  send(line, manual = false) {
    const now = performance.now();
    if (
      !manual &&
      (this.sending ||
        now - this.at < 50 ||
        (line === this.last && now - this.at < 200))
    )
      return;
    this.at = now;
    this.last = line;
    this.sending = true;
    this.write(line)
      .catch(() => this.lost())
      .finally(() => (this.sending = false));
  }
  stop() {
    this.rev++;
    this.last = "";
    return this.write("STOP");
  }
  async hold(attempts = 2) {
    await this.stop();
    for (let i = 0; i < attempts; i++) {
      const reply = new Promise((r) => (this.reply = r));
      await this.write("HOLD?");
      const v = await Promise.race([reply, wait(400)]);
      this.reply = null;
      if (v) return v;
    }
    throw Error("V3 응답 없음 · 최신 V3 스케치와 USB 케이블을 확인하세요.");
  }
  async close() {
    if (this.closing) return;
    this.closing = true;
    try {
      if (this.writer) await this.stop();
    } catch {}
    try {
      await this.reader?.cancel();
    } catch {}
    await this.reading;
    this.writer?.releaseLock();
    this.writer = null;
    try {
      await this.port?.close();
    } catch {}
  }
}
