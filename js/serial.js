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
  async open(progress = () => {}) {
    this.port = await navigator.serial.requestPort();
    if (this.closing) throw Error("연결 취소");
    progress("포트를 여는 중입니다.");
    try {
      await this.port.open({ baudRate: 9600 });
    } catch (e) {
      throw Error("포트 열기 실패 (" + e.name + ") · 다른 로봇팔 탭과 Arduino 시리얼 모니터를 닫고 다시 시도하세요.");
    }
    if (this.closing) {
      await this.port.close();
      throw Error("연결 취소");
    }
    this.writer = this.port.writable.getWriter();
    this.starting = true;
    this.reading = this.read();
    progress("포트 열림 · Arduino 시작을 기다리는 중입니다.");
    await wait(2000);
    if (this.closing) throw Error("연결 취소");
    const values = await this.hold(15, progress);
    this.starting = false;
    return values;
  }
  async read() {
    let retries = 0;
    let reason = "USB 통신이 종료됐습니다. 케이블과 보드 전원을 확인하세요.";
    while (!this.closing && this.port.readable) {
      try {
        this.reader = this.port.readable.getReader();
        await this.readLines();
        break;
      } catch (e) {
        reason = "USB 수신 오류 (" + e.name + ") · 케이블과 보드 전원을 확인하세요.";
        // Only recover replaceable streams during boot, never during motion.
        if (!this.starting || this.closing || !this.port.readable || ++retries > 3) break;
      } finally {
        this.reader?.releaseLock();
        this.reader = null;
      }
    }
    if (!this.closing) this.lost(reason);
  }
  async readLines() {
    let buffer = "";
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await this.reader.read();
      if (done) break;
      if (value.length) this.received = true;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop().slice(-100);
      for (const l of lines) {
        const v = parse(l.trim());
        if (v) this.reply?.(v);
      }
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
  async hold(attempts = 2, progress = () => {}) {
    this.received = false;
    await this.stop();
    for (let i = 0; i < attempts; i++) {
      if (this.closing) throw Error("연결 취소");
      progress(`포트 열림 · V3 응답 확인 중 (${i + 1}/${attempts})`);
      const reply = new Promise((r) => (this.reply = r));
      await this.write("HOLD?");
      const v = await Promise.race([reply, wait(400)]);
      this.reply = null;
      if (v) return v;
    }
    throw Error(this.received
      ? "데이터를 받았지만 V3 형식이 아닙니다. 포트와 V3 스케치(9600 bps)를 확인하세요."
      : "V3 응답 없음 · 포트는 열렸지만 보드가 답하지 않았습니다. 전원, LCD 초기화와 V3 스케치를 확인하세요.");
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
