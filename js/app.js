import {
  Control,
  defaults,
  observe,
  valid,
  names,
  pins,
  limits,
  clamp,
  round,
} from "./controller.js";
import { Board } from "./serial.js";
import { paint } from "./overlay.js";
import { simulate } from "./simulator.js";
import {
  read,
  save,
  download,
  book,
  check,
  goal,
  resetClock,
} from "./lessons.js";
const $ = (id) => document.getElementById(id);
const video = $("video"),
  overlay = $("overlay"),
  cal = $("cal"),
  tabs = [...$("tabs").children];
let settings = read("settings", null);
if (!valid(settings)) settings = defaults();
const ctrl = new Control(settings),
  initial = [112, 110, 105, 120, 5];
ctrl.sync(initial);
let tab = 0,
  board = null,
  pending = null,
  releasing = false,
  stream = null,
  worker = null,
  ready = false,
  running = false,
  tracked = false,
  syncing = null;
let last = 0,
  count = 0,
  rateTime = 0,
  epoch = 0,
  camSession = 0;
function message(t) {
  $("message").textContent = t;
}
function usbFailure(text) {
  $("usbResult").textContent = "USB 미연결 · " + text;
  $("usbResult").hidden = false;
  message("원인을 확인한 뒤 USB 연결을 다시 누르세요.");
}
function state(t) {
  $("state").textContent = t;
}
function packet(t) {
  $("packet").textContent = t;
}
function ui() {
  $("connect").textContent = releasing ? "해제 중…" : board
    ? "연결 해제"
    : pending
      ? "연결 중…"
      : "USB 연결";
  $("connect").disabled = releasing || !!pending || (tab === 2 && !board);
  $("start").textContent = running ? "Ⅱ 일시정지" : "▶ 따라 하기";
  $("start").disabled = tab >= 2 || !!pending || !!syncing;
  $("camera").textContent = stream ? "카메라 끄기" : "카메라 켜기";
  $("settings").disabled = !!pending || !!syncing || tab >= 2;
  $("link").textContent =
    tab === 2 ? "가상 실험" : board ? "실물 · V3 연결됨" : "가상 모드";
  $("link").classList.toggle("real", !!board && tab !== 2);
  $("stage").classList.toggle("live", !!stream);
  video.hidden = overlay.hidden = !stream;
  $("view").textContent = stream
    ? "카메라 · " + (tab === 2 && !$("mirror").checked ? "원본" : "거울 화면")
    : "가상 로봇팔";
  video.style.transform = tab !== 2 || $("mirror").checked ? "scaleX(-1)" : "";
  const lock = !!board || !!pending || running;
  for (const input of sliders) input.disabled = lock;
  $("reset").disabled = lock;
  $("guide").textContent = lock
    ? running ? "D4·D8의 원은 손동작, 검은 눈금은 로봇 목표값입니다." : "USB 연결을 해제하면 수동 조작할 수 있어요."
    : "슬라이더로 가상 로봇팔을 조작하세요.";
  $("modeTag").textContent =
    tab === 2
      ? "실험값 · USB 전송 안 함"
      : board
        ? "실물 연결 · 목표각 표시"
        : "가상 모드 · USB 전송 안 함";
}
const sliders = names.map((name, i) => {
  const div = document.createElement("div");
  div.className = "joint";
  div.innerHTML = `<div class="row"><b><span class="pin">D${pins[i]}</span>${name}</b><output id="out${i}"></output></div><input type="range" aria-label="${name}" min="${i === 4 ? 5 : 90}" max="${[150, 150, 120, 150, 175][i]}" step="1">`;
  if (i >= 3) {
    const track = document.createElement("div");
    track.className = "hand-track";
    track.append(div.querySelector("input"));
    div.append(track);
  }
  $("joints").append(div);
  const input = div.querySelector("input");
  input.oninput = () => {
    if (!board && !pending && !running) {
      ctrl.v[i] = +input.value;
      ctrl.sync(ctrl.v);
      render();
    }
  };
  return input;
});
function render(raw, heightPoints) {
  if (tab === 2) return;
  simulate(ctrl.v);
  sliders.forEach((s, i) => {
    const v = ctrl.v[i];
    const x = raw?.[i];
    const target = (v - s.min) / (s.max - s.min);
    let level = target;
    if (i >= 3) {
      // Show continuous hand motion even when the servo is at a limit or binary.
      const following = running && tracked && x != null;
      const track = s.parentElement;
      track.classList.toggle("following", following);
      if (following) {
        const gap = clamp(x / 1.5, 0, 1);
        level = i === 3 ? gap : 1 - gap;
        track.style.setProperty("--target", target * 100 + "%");
      }
    }
    s.value = Math.round(+s.min + level * (s.max - s.min));
    s.style.setProperty("--level", level * 100 + "%");
    const human = heightPoints?.[i] ? "높이" : x == null ? "가려짐" : i < 3 ? Math.round(x) + "°" : x.toFixed(2);
    const targetText = i !== 4 ? v + "°"
      : v === 5 ? "열림" : v === 175 ? "닫힘"
      : "닫힘 " + clamp(Math.round((v - 5) / 1.7), 1, 99) + "%";
    s.setAttribute("aria-valuetext", i >= 3 && running && tracked && x != null
      ? "손가락 간격 " + human + ", 목표 " + targetText : targetText);
    $("out" + i).innerHTML =
      (raw ? "<small>" + human + " →</small>" : "") +
      targetText;
  });
  if (!board && !running) packet("가상 · " + ctrl.v.join(","));
}
$("reset").onclick = () => {
  ctrl.sync(initial);
  render();
};
async function disconnect(reason = "USB 연결을 해제했습니다.") {
  const b = board || pending;
  if (b) releasing = true;
  running = tracked = false;
  epoch++;
  resetClock();
  board = pending = null;
  if (cal.open) cal.close();
  state("정지");
  packet("STOP");
  message(reason);
  ui();
  if (b) {
    try {
      await b.close();
    } finally {
      releasing = false;
      ui();
    }
  }
}
async function sync() {
  if (!board) return;
  if (syncing) return syncing;
  const b = board;
  syncing = b
    .hold()
    .then((v) => {
      if (board === b) {
        ctrl.sync(v);
        render();
        packet("HOLD? → " + v.join(","));
      }
    })
    .catch((e) => {
      if (board === b) return disconnect(e.message);
    })
    .finally(() => {
      syncing = null;
      ui();
    });
  ui();
  return syncing;
}
function pause(text = "정지했습니다. 다시 시작하려면 따라 하기를 누르세요.") {
  epoch++;
  running = tracked = false;
  resetClock();
  state("정지");
  message(text);
  if (board) {
    board.stop().catch(() => disconnect());
    packet("STOP");
  }
  ui();
  render();
  return sync();
}
$("stop").onclick = () => pause();
$("connect").onclick = () => {
  if (board) return disconnect();
  if (!navigator.serial)
    return message(
      "Windows의 Chrome 또는 Edge에서 HTTPS 주소로 열고 USB 권한을 확인하세요.",
    );
  pause("포트를 선택해 주세요.");
  $("usb").showModal();
};
$("skip").onclick = () => $("usb").close();
$("choose").onclick = async () => {
  $("usb").close();
  $("usbResult").hidden = true;
  const b = new Board((reason) => {
    if (board === b || pending === b) {
      const error = reason || "USB 전송 오류 · 케이블과 보드 전원을 확인하세요.";
      disconnect(error);
      usbFailure(error);
    }
  });
  pending = b;
  ui();
  try {
    const values = await b.open((text) => {
      if (pending === b) message(text);
    });
    if (pending !== b || document.hidden || tab >= 2 || b.closing) {
      await b.close();
      if (pending === b) usbFailure("화면을 벗어나 연결을 취소했습니다. 이 탭에서 다시 연결하세요.");
      return;
    }
    board = b;
    ctrl.sync(values);
    render();
    state("대기 중");
    packet("V3 응답 확인");
    message("V3 연결 성공 · 카메라를 켜고 따라 하기를 누르세요.");
  } catch (e) {
    await b.close();
    if (pending !== b) return;
    if (e.name === "NotFoundError") message("포트 선택을 취소했습니다.");
    else usbFailure(e.name === "NetworkError"
      ? "포트 통신 실패 · USB 케이블과 보드 전원을 확인하세요."
      : e.message);
  } finally {
    if (pending === b) pending = null;
    ui();
  }
};
function closeCamera(text) {
  camSession++;
  pause(text || "카메라를 껐습니다.");
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  worker?.terminate();
  worker = null;
  ready = false;
  last = 0;
  $("fps").textContent = "V3 · 5축";
  ui();
  render();
}
async function camera() {
  if (stream) return closeCamera();
  if (!navigator.mediaDevices)
    return message("카메라는 HTTPS 또는 localhost에서 사용할 수 있습니다.");
  const id = ++camSession;
  $("camera").disabled = true;
  try {
    const media = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 } },
      audio: false,
    });
    if (id !== camSession || document.hidden || tab === 3) {
      media.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = media;
    video.srcObject = media;
    ui();
    await video.play();
    if (id !== camSession) return;
    media.getVideoTracks()[0].onended = () => {
      if (id === camSession) closeCamera("카메라 입력이 중단됐습니다.");
    };
    message("AI 모델을 준비하고 있습니다…");

    const w = (worker = new Worker(new URL("./vision.js", import.meta.url)));
    const fail = (e) => {
      if (id === camSession) {
        console.error(e);
        closeCamera("AI 실행 실패 · 오프라인 자료와 WebGL 지원을 확인하세요.");
      }
    };
    w.onerror = fail;
    function next() {
      if (id !== camSession) return;
      video.requestVideoFrameCallback(async () => {
        if (id !== camSession) return;
        if (document.hidden || cal.open) {
          next();
          return;
        }
        const t = performance.now(),
          version = epoch;
        try {
          const frame = await createImageBitmap(video);
          if (id !== camSession) {
            frame.close();
            return;
          }
          w.postMessage({ frame, t, version }, [frame]);
        } catch (e) {
          fail(e);
        }
      });
    }
    w.onmessage = ({ data }) => {
      if (id !== camSession) return;
      if (data.error) return fail(data.error);
      if (data.ready) {
        rateTime = performance.now();
        count = 0;
        message("첫 영상 처리 중…");
        next();
        return;
      }
      const now = performance.now();
      count++;

      if (now - rateTime >= 1000) {
        $("fps").textContent =
          Math.round((1000 * count) / (now - rateTime)) + " FPS";
        count = 0;
        rateTime = now;
      }
      if (!ready) {
        ready = true;
        message("인식 준비 완료 · 오른팔을 화면에 보여 주세요. 허리가 보이지 않아도 됩니다.");
      }
      if (
        data.version === epoch &&
        !document.hidden &&
        !cal.open &&
        now - data.t < 500
      ) {
        last = now;
        const o = observe(
          data.pose,
          data.hands,
          video.videoWidth,
          video.videoHeight,
        );
        paint(
          overlay,
          o,
          tab !== 2 || $("mirror").checked,
          tab === 2 && $("ids").checked,
          tab === 1 && goal(),
        );
        if (tab !== 2) {
          const names = ["왼손 회전", "오른손 집게"];
          $("modeTag").textContent = names
            .map((n, i) => n + " " + (o.raw[3 + i] == null ? "대기" : "인식"))
            .join("  ·  ");
        }
        if (tab === 2) {
          experiment(o.raw);
        } else {
          let heightPoints;
          if (running && !syncing) {
            const { visible, heightMode, line, arm } = ctrl.follow(o);
            if (!visible) {
              if (tracked) {
                tracked = false;
                resetClock();
                sync();
                if (!board) packet("가상 · STOP");
              }
              state("인식 대기");
              message(
                "오른팔이 보이면 자동으로 재개합니다. 주변을 비워 주세요.",
              );
            } else {
              if (heightMode) heightPoints = arm;
              const mode = heightMode ? "높이 제어" : o.raw.slice(0, 3).includes(null) ? "일부 인식" : "추적 중";
              if (!tracked || $("state").textContent !== mode)
                message(heightMode
                  ? "보이는 관절을 천천히 위아래로 움직이세요. 가려진 축은 멈춥니다. Esc로 정지"
                  : board ? "실물 제어 중 · 정지하려면 Esc를 누르세요."
                          : "가상 로봇팔이 따라 하는 중입니다.");
              tracked = true;
              state(mode);
              board?.send(line);
              packet((board ? "" : "가상 · ") + line);
              if (tab === 1) check(o, ctrl, now);
            }
          }
          render(o.raw, heightPoints);
        }
      }
      next();
    };
    w.postMessage({ init: true });
  } catch (e) {
    if (id === camSession)
      closeCamera(
        "카메라를 열 수 없습니다. 사용 중인 앱과 브라우저 권한을 확인하세요.",
      );
  } finally {
    $("camera").disabled = false;
  }
}
$("camera").onclick = camera;
$("start").onclick = () => {
  if (running) return pause();
  if (!stream) {
    message("카메라 준비 후 따라 하기를 다시 누르세요.");
    return camera();
  }
  if (!ready) return message("AI 모델이 준비되면 따라 하기를 다시 누르세요.");
  if (tab >= 2 || pending || syncing || document.hidden || cal.open) return;
  epoch++;
  last = performance.now();
  // Intermediate jaw positions are only for manual simulation.
  if (!board) ctrl.v[4] = ctrl.v[4] > 135 ? 175 : 5;
  ctrl.resetTracking();
  running = true;
  state("인식 대기");
  ui();
};
setInterval(() => {
  if (running && performance.now() - last > 750)
    pause("영상 지연으로 정지했습니다. 카메라와 성능을 확인하세요.");
}, 150);
function safeExit() {
  if (cal.open) cal.close();
  if ($("usb").open) $("usb").close();
  pause("화면을 벗어나 정지했습니다. 다시 시작하려면 따라 하기를 누르세요.");
}
document.onvisibilitychange = () => {
  if (document.hidden) safeExit();
};
window.addEventListener("pagehide", () => {
  safeExit();
  disconnect();
  closeCamera();
});
tabs.forEach(
  (b, i) =>
    (b.onclick = () => {
      if (i === tab || pending) return;
      if (i >= 2 || tab >= 2) pause("화면 전환으로 정지했습니다.");
      tab = i;
      tabs.forEach((el, k) => el.classList.toggle("active", k === i));
      ["free", "learn", "lab"].forEach((n, k) => ($(n).hidden = k !== i));
      $("desk").hidden = i === 3;
      $("book").hidden = i !== 3;
      $("title").textContent = [
        "로봇팔 조작실",
        "단계별 학습",
        "원리 실험실",
        "교재 보기",
      ][i];
      $("hint").textContent = [
        "슬라이더로 관절을 움직이거나 카메라를 켜고 내 팔의 움직임을 따라 하게 해 보세요.",
        "오른쪽 미션에 도전하세요. 로봇이 없어도 카메라로 실습할 수 있어요.",
        "슬라이더 또는 카메라로 필터의 효과를 비교하세요.",
        "",
      ][i];
      resetClock();
      if (i === 3) {
        if (stream) closeCamera();
        book().catch(() => {
          $("article").textContent =
            "교재를 불러오지 못했습니다. PDF를 열어 주세요.";
        });
      }
      ui();
      if (i === 2) experiment();
      else render();
    }),
);

let filtered = 90,
  grip = 5,
  history = [];
function experiment(raw) {
  if (tab !== 2) return;
  if (raw?.[1] != null) $("bend").value = round(raw[1]);
  if (raw?.[4] != null) $("ratio").value = 100 * raw[4];
  const x = +$("bend").value,
    n = 90 + (x / 135) * 30,
    a = $("smooth").value / 100,
    g = $("ratio").value / 100;
  filtered += a * (n - filtered);
  if (g < 0.22) grip = 175;
  if (g > 0.28) grip = 5;
  $("alpha").value = a.toFixed(2);
  $("formula").textContent =
    "90 + " +
    x +
    " ÷ 135 × 30 = " +
    n.toFixed(1) +
    "° → 필터 " +
    filtered.toFixed(1) +
    "°";
  $("gripInfo").textContent =
    g.toFixed(2) +
    " · " +
    (grip > 135 ? "닫힘" : "열림") +
    " (닫기 < 0.22 / 열기 > 0.28)";
  history.push([n, filtered]);
  if (history.length > 100) history.shift();
  const ctx = $("graph").getContext("2d");
  ctx.clearRect(0, 0, 600, 144);
  ["#de7b21", "#07806b"].forEach((color, i) => {
    ctx.beginPath();
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    history.forEach((row, k) => ctx.lineTo(k * 6, 130 - (row[i] - 90) * 3.8));
    ctx.stroke();
  });
  const v = [112, round(filtered), 105, 120, grip];
  simulate(v);
  packet("실험 · " + v.join(","));
}
for (const id of ["bend", "smooth", "ratio"])
  $(id).oninput = () => experiment();
$("mirror").onchange = ui;
setInterval(() => {
  if (!stream && tab === 2) experiment();
}, 80);
let edit,
  values,
  axis = 0;
function refresh() {
  const [lo, hi, rev] = edit[axis];
  $("axis").selectedIndex = axis;
  $("reverse").checked = rev;
  $("range").textContent =
    "범위 " + lo + "° ~ " + hi + "° · 상한 " + limits[axis] + "°";
  $("deg").textContent = values[axis] + "°";
  $("minus").disabled = values[axis] <= lo || !!syncing;
  $("plus").disabled = values[axis] >= hi || !!syncing;
  $("extend").disabled = hi >= limits[axis];
  $("calmode").textContent = board
    ? "실물 보정 · 선택한 축만 이동합니다."
    : "가상 보정 · USB 연결 없음";
  simulate(values);
}
$("settings").onclick = async () => {
  if (tab > 1 || pending || syncing) return;
  const before = board;
  await pause("보정 중에는 추적을 중단합니다.");
  if (document.hidden || board !== before || tab > 1 || running) return;
  edit = structuredClone(settings);
  values = ctrl.v.slice();
  axis = 0;
  $("calerror").textContent = "";
  cal.showModal();
  refresh();
};
async function holdAxis() {
  if (board) {
    const p = sync();
    refresh();
    await p;
    if (!cal.open) return;
    values = ctrl.v.slice();
  }
  refresh();
}
$("axis").onchange = () => {
  axis = $("axis").selectedIndex;
  holdAxis();
};
$("holdCal").onclick = holdAxis;
for (const [id, step] of [
  ["minus", -1],
  ["plus", 1],
]) {
  $(id).onclick = () => {
    if (syncing || $(id).disabled) return;
    values[axis] += step;
    const cmd = "T" + (axis + 5) + "," + values[axis];
    board?.send(cmd, true);
    packet(cmd);
    refresh();
  };
}
$("lo").onclick = () => {
  if (values[axis] < edit[axis][1]) edit[axis][0] = values[axis];
  refresh();
};
$("hi").onclick = () => {
  if (values[axis] > edit[axis][0]) edit[axis][1] = values[axis];
  refresh();
};
$("extend").onclick = () => {
  if (edit[axis][1] < limits[axis]) edit[axis][1]++;
  refresh();
};
$("reverse").onchange = () => (edit[axis][2] = $("reverse").checked);
$("default").onclick = () => {
  edit[axis] = defaults()[axis];
  holdAxis();
};
$("export").onclick = () =>
  download("robot_arm_v3.json", JSON.stringify(edit, null, 2));
$("import").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  try {
    const s = JSON.parse(await e.target.files[0].text());
    if (!valid(s)) throw Error();
    edit = s;
    refresh();
    $("calerror").textContent = "가져왔습니다. 적용 버튼을 눌러 저장하세요.";
  } catch {
    $("calerror").textContent = "유효한 V3 보정 JSON을 선택하세요.";
  }
  e.target.value = "";
};
$("save").onclick = () => {
  if (!valid(edit)) return;
  settings = ctrl.settings = edit;
  save("settings", edit);
  cal.close();
};
$("cancel").onclick = () => cal.close();
cal.onclose = () => {
  pause("보정을 종료했습니다.");
  render();
};
document.addEventListener("keydown", (e) => {
  if (e.repeat || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.key === "Escape") {
    pause();
    return;
  }
  if ($("usb").open) return;
  const k = e.code.startsWith("Key")
    ? e.code.slice(3).toLowerCase()
    : e.key.toLowerCase();
  if (k === "q") {
    if (cal.open) cal.close();
    closeCamera();
    disconnect("카메라와 USB 제어를 종료했습니다.");
    return;
  }
  if (cal.open) {
    if ("567".includes(k) && k.length === 1) {
      axis = +k - 5;
      $("axis").selectedIndex = axis;
      holdAxis();
    }
    const id = {
      "+": "plus",
      "=": "plus",
      "-": "minus",
      s: "save",
      c: "cancel",
      r: "reverse",
      l: "lo",
      h: "hi",
      "]": "extend",
      d: "default",
    }[k];
    if (id) $(id).click();
    return;
  }
  if (k === "c") $("settings").click();
  if (k === " " && tab < 2) {
    e.preventDefault();
    $("start").click();
  }
});
ui();
render();
async function offline() {
  try {
    if (!navigator.serviceWorker) throw Error();
    const reg = await navigator.serviceWorker.register("./service-worker.js");
    const update = () => {
      if (reg.waiting)
        $("offline").textContent =
          "업데이트 준비됨 · 모든 탭을 닫고 다시 여세요.";
    };
    reg.addEventListener("updatefound", () =>
      reg.installing?.addEventListener("statechange", update),
    );
    const sw = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((_, reject) => setTimeout(reject, 120000)),
    ]);
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => {
      $("offline").textContent = e.data
        ? "✓ 오프라인 준비 완료"
        : "일부 파일 누락 · 인터넷 연결 후 새로고침하세요.";
      update();
    };
    sw.active.postMessage("verify", [ch.port2]);
  } catch {
    $("offline").textContent =
      "오프라인 저장 불가 · HTTPS와 저장 공간을 확인하세요.";
  }
}
offline();
