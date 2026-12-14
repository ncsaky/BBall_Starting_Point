// morph.js in a real browser (pass 2, 2026-12-13): a panel updated in place keeps its unchanged elements (pictures,
// scroll, focus, the page's own "wired" marks), moves rows matched by id, and adds or removes only what changed.
// Runs headless Chrome over its debugging protocol; skips when no Chrome is installed.
const assert = require("node:assert");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {spawn} = require("node:child_process");

const CANDIDATES = [process.env.NBA_GM_TEST_CHROME, "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser"].filter(Boolean);
const chromePath = CANDIDATES.find((file) => { try { return fs.statSync(file).isFile(); } catch { return false; } });
if (!chromePath || typeof WebSocket !== "function") {
  console.log("morph_dom: skipped (no Chrome or no WebSocket in this Node)");
  process.exit(0);
}
const source = fs.readFileSync(path.join(__dirname, "..", "src", "nba_gm_data", "gui", "morph.js"), "utf8");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Each case runs in the page and returns a list of [label, actual, expected].
const CASES = String.raw`
(() => {
  const out = [];
  const check = (label, actual, expected) => out.push([label, actual, expected]);
  const host = document.createElement("div");
  document.body.append(host);

  // Unchanged markup: nothing changes, every element is the same one.
  host.innerHTML = '<ul><li data-key="a"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><b>A</b></li><li data-key="b"><b>B</b></li></ul>';
  const img = host.querySelector("img"), firstLi = host.querySelector("li");
  check("unchanged returns false", Morph.update(host, host.innerHTML), false);
  check("unchanged keeps the picture", host.querySelector("img") === img, true);

  // A text change edits the text only.
  const changed = Morph.update(host, '<ul><li data-key="a"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><b>A2</b></li><li data-key="b"><b>B</b></li></ul>');
  check("text change returns true", changed, true);
  check("text changed", host.querySelector("li b").textContent, "A2");
  check("row kept", host.querySelector("li") === firstLi, true);
  check("picture kept", host.querySelector("img") === img, true);

  // Rows matched by key move; a removed row goes, a new one comes.
  const liB = host.querySelector('[data-key="b"]');
  Morph.update(host, '<ul><li data-key="c"><b>C</b></li><li data-key="b"><b>B</b></li><li data-key="a"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw="><b>A2</b></li></ul>');
  check("order", [...host.querySelectorAll("li")].map((li) => li.dataset.key).join(""), "cba");
  check("moved row is the same element", host.querySelector('[data-key="b"]') === liB, true);
  check("moved row keeps its picture", host.querySelector('[data-key="a"] img') === img, true);
  Morph.update(host, '<ul><li data-key="b"><b>B</b></li></ul>');
  check("removed rows", host.querySelectorAll("li").length, 1);
  check("survivor kept", host.querySelector("li") === liB, true);

  // The page's own wiring mark survives; other attributes follow the markup.
  host.innerHTML = '<button data-player="1" class="x">P</button>';
  const button = host.querySelector("button");
  button.dataset.playerCardWired = "1";
  let clicks = 0;
  button.addEventListener("click", () => { clicks += 1; });
  Morph.update(host, '<button data-player="1" class="y" title="t">P</button>');
  check("button kept", host.querySelector("button") === button, true);
  check("wired mark kept", button.dataset.playerCardWired, "1");
  check("class follows markup", button.className, "y");
  check("new attribute", button.title, "t");
  button.click();
  check("listener still there, once", clicks, 1);

  // A field the user is typing in keeps its value; a field not in use takes the new one.
  host.innerHTML = '<input id="typing" value="1"><input id="idle" value="1"><input id="box" type="checkbox">';
  const typing = host.querySelector("#typing");
  typing.focus(); typing.value = "17";
  Morph.update(host, '<input id="typing" value="2"><input id="idle" value="2"><input id="box" type="checkbox" checked>');
  check("focused field keeps the typing", typing.value, "17");
  check("focused field keeps focus", document.activeElement === typing, true);
  check("idle field updated", host.querySelector("#idle").value, "2");
  check("checkbox follows markup", host.querySelector("#box").checked, true);

  // A list keeps its scroll.
  host.innerHTML = '<div class="list" style="height:40px;overflow:auto"><p style="height:200px">x</p></div>';
  const list = host.querySelector(".list");
  list.scrollTop = 60;
  Morph.update(host, '<div class="list" style="height:40px;overflow:auto"><p style="height:200px">y</p></div>');
  check("list kept", host.querySelector(".list") === list, true);
  check("scroll kept", list.scrollTop, 60);

  // A different tag in the same place is replaced.
  host.innerHTML = '<span>a</span>';
  Morph.update(host, '<em>a</em>');
  check("tag change", host.firstElementChild.nodeName, "EM");

  // element(): the element itself, attributes included.
  host.innerHTML = '<section class="old" data-x="1"><i>1</i></section>';
  const section = host.firstElementChild;
  const next = document.createElement("section");
  next.className = "new"; next.innerHTML = "<i>2</i>";
  Morph.element(section, next);
  check("element kept", host.firstElementChild === section, true);
  check("element class", section.className, "new");
  check("element attribute removed", section.hasAttribute("data-x"), false);
  check("element text", section.textContent, "2");
  return out;
})()`;

(async () => {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "morph-test-"));
  const chrome = spawn(chromePath, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run",
    "--no-default-browser-check", "--disable-gpu", ...(process.platform === "linux" ? ["--no-sandbox"] : []), "about:blank"], {stdio: "ignore"});
  const done = (code) => { try { chrome.kill("SIGKILL"); } catch { /* gone */ } setTimeout(() => { try { fs.rmSync(profile, {recursive: true, force: true}); } catch { /* busy */ } process.exit(code); }, 200); };
  try {
    let port = 0;
    for (let i = 0; i < 200 && !port; i++) {
      try { port = Number(fs.readFileSync(path.join(profile, "DevToolsActivePort"), "utf8").split("\n")[0]); } catch { await sleep(100); }
    }
    // A Chrome that is installed but will not start here (GitHub's runner, 2026-12-14) is the machine, not the code:
    // skipped like a missing Chrome.
    if (!port) { console.log("morph_dom: skipped (Chrome did not start within 20 s)"); done(0); return; }
    let target = null;
    for (let i = 0; i < 50 && !target; i++) {
      try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === "page"); } catch { /* starting */ }
      if (!target) await sleep(100);
    }
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let next = 0;
    const waiting = new Map();
    socket.onmessage = (event) => { const message = JSON.parse(event.data); if (waiting.has(message.id)) { waiting.get(message.id)(message); waiting.delete(message.id); } };
    const send = (method, params = {}) => new Promise((resolve) => { const id = ++next; waiting.set(id, resolve); socket.send(JSON.stringify({id, method, params})); });
    const evaluate = async (expression) => {
      const reply = await send("Runtime.evaluate", {expression, returnByValue: true});
      if (reply.result?.exceptionDetails) throw new Error(reply.result.exceptionDetails.exception?.description || reply.result.exceptionDetails.text);
      return reply.result?.result?.value;
    };
    await evaluate(source);
    const results = await evaluate(CASES);
    for (const [label, actual, expected] of results) assert.deepStrictEqual(actual, expected, label);
    console.log(`morph_dom: ${results.length} checks passed`);
    socket.close();
    done(0);
  } catch (error) {
    console.error(error);
    done(1);
  }
})();
