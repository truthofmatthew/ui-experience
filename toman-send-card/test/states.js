// Drives the card in a real browser through every state. Run: npm test
// BROWSER=/path/to/chrome-or-edge picks the browser. Screenshots land in test/shots.
require("fs").mkdirSync(__dirname + "/shots", { recursive: true });
const http = require("http"),
  fs = require("fs"),
  P = require("puppeteer-core"),
  A = require("assert"),
  { execSync } = require("child_process");
const D = __dirname + "/..",
  Z = (ms) => new Promise((r) => setTimeout(r, ms));
const srv = (port, delay = 0) =>
  http
    .createServer((q, r) => {
      const f = D + (q.url === "/" ? "/index.html" : q.url);
      if (!fs.existsSync(f)) {
        r.statusCode = 404;
        return r.end();
      }
      const go = () => {
        r.setHeader(
          "content-type",
          f.endsWith("js") ? "text/javascript" : f.endsWith("css") ? "text/css" : "text/html",
        );
        r.end(fs.readFileSync(f));
      };
      delay && /three|notes/.test(f) ? setTimeout(go, delay) : go();
    })
    .listen(port);
const s1 = srv(8785),
  s2 = srv(8786, 1500);
(async () => {
  const launch = (x) =>
    P.launch({
      executablePath: process.env.BROWSER || "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      headless: true,
      args: ["--use-angle=metal", "--enable-gpu", ...x],
    });
  const b = await launch([]),
    b2 = await launch(["--disable-gpu", "--disable-3d-apis"]);
  const errs = [];
  const open = async ({ w = 720, h = 560, dark, calm, port = 8785, br = b, go = true } = {}) => {
    const c = await br.createBrowserContext(),
      p = await c.newPage();
    await p.evaluateOnNewDocument(() => {
      for (const k of ["state", "value", "put", "send"])
        Object.defineProperty(window, k, { get: () => window.sendCard?.[k] });
      Object.defineProperty(window, "caret", { get: () => document.querySelector(".caret") });
    });
    p.on("pageerror", (e) => errs.push(e.message));
    p.on("console", (m) => {
      if (["error", "warn"].includes(m.type()) && !/deprecated|3D money|WebGL/.test(m.text())) errs.push(m.text());
    });
    await p.setViewport({ width: w, height: h, deviceScaleFactor: 2, isMobile: w < 500, hasTouch: w < 500 });
    await p.emulateMediaFeatures([
      { name: "prefers-color-scheme", value: dark ? "dark" : "light" },
      { name: "prefers-reduced-motion", value: calm ? "reduce" : "no-preference" },
    ]);
    const g = p.goto(`http://localhost:${port}/`);
    if (go) {
      await g;
      if (br === b) await p.waitForFunction("window.money");
    } else {
      g.catch(() => {});
      await p.waitForFunction("window.sendCard"); // the card must work before the 3D files arrive;
    }
    await p.focus("#inp");
    return p;
  };
  const S = (p) =>
    p.evaluate(() => ({
      v: value,
      num: [...num.querySelectorAll("span:not(.out)")].map((x) => x.textContent).join(""),
      hint: hint.textContent,
      lbl: lbl.textContent,
      on: btn.getAttribute("aria-disabled") === "false",
      st: state,
      cur: inp.selectionStart,
      caret: caret.style.left,
      m: window.money?.stats(),
      over: amt.getBoundingClientRect().right - card.getBoundingClientRect().right,
      sx: document.documentElement.scrollWidth - innerWidth,
      hintBottom: hint.getBoundingClientRect().bottom - btn.getBoundingClientRect().top,
    }));
  const shot = async (p, n) => (await p.$("#card")).screenshot({ path: __dirname + "/shots/" + n + ".png" });
  const type = (p, t) => p.keyboard.type(t),
    pick = (p, c) => p.click("#case-" + c);
  const paste = (p, t) =>
    p.evaluate((t) => {
      inp.focus();
      inp.select();
      document.execCommand("insertText", false, t);
    }, t);
  const tests = {
    async chips() {
      const p = await open();
      const n = await p.evaluate(() => document.querySelectorAll("#amounts button").length),
        want = [5e3, 1e6, 1e7, 1e8, 1e9, 1e11];
      A.equal(n, 6);
      for (let i = 0; i < n; i++) {
        await (await p.$$("#amounts button"))[i].click();
        const s = await S(p);
        A.equal(s.v, want[i]);
        A.ok(s.on);
      }
      await p.evaluate(() => put(5000));
      await p.focus("#inp");
      const seen = [];
      for (let i = 0; i < 4; i++) {
        seen.push(
          await p.evaluate(() => [
            document.activeElement.id || document.activeElement.className,
            getComputedStyle(document.activeElement).outlineStyle,
          ]),
        );
        await p.keyboard.press("Tab");
      }
      A.equal(seen[1][0], "btn");
      A.equal(seen[1][1], "solid");
      A.equal(seen[2][1], "solid");
    },
    async input() {
      const p = await open();
      for (const [t, v] of [
        ["1,000.50", 1000],
        ["1.000.000", 1e6],
        ["1,000,000 تومان", 1e6],
        ["۱۰٬۰۰۰٬۰۰۰ ریال", 1e6],
        ["٥٠٠٠", 5000],
        ["0007000", 7000],
      ]) {
        await paste(p, t);
        const s = await S(p);
        A.equal(s.v, v, t + " -> " + s.v);
      }
      await paste(p, "12345678901234");
      let s = await S(p);
      A.equal(s.v, 7000);
      A.ok(s.hint.includes("خیلی بزرگ"));
      await paste(p, "123456");
      await p.keyboard.press("ArrowLeft");
      await p.keyboard.press("ArrowLeft");
      await p.keyboard.press("ArrowLeft");
      await p.keyboard.press("Backspace");
      s = await S(p);
      A.equal(s.v, 12456, "edit across separator " + s.v);
      await type(p, "9");
      s = await S(p);
      A.equal(s.v, 129456);
      await p.keyboard.down("Meta");
      await p.keyboard.down("a", { commands: ["selectAll"] });
      await p.keyboard.up("a");
      await p.keyboard.up("Meta");
      A.equal(await p.evaluate(() => inp.selectionEnd - inp.selectionStart), 7);
      await shot(p, "select");
      await type(p, "8");
      A.equal((await S(p)).v, 8);
      await paste(p, "123456");
      const r = await p.evaluate(() => {
        const q = num.querySelectorAll("span:not(.out)")[1].getBoundingClientRect();
        return [q.left + 2, q.top + 20];
      });
      await p.mouse.click(...r);
      A.equal((await S(p)).cur, 1);
      await shot(p, "cursor");
      await p.keyboard.press("Escape");
      A.equal((await S(p)).v, 0);
      await Z(500);
      await shot(p, "empty");
    },
    async loading() {
      const p = await open({ port: 8786, go: false });
      await type(p, "5000");
      await Z(150);
      let s = await S(p);
      A.equal(s.num, "۵٬۰۰۰");
      A.ok(!s.m);
      await shot(p, "loading");
      await p.waitForFunction("window.money");
      await Z(2200);
      A.equal((await S(p)).m.notes[6], 1);
    },
    async flat() {
      const p = await open({ br: b2 });
      await p.waitForFunction(() => card.classList.contains("flat"));
      await type(p, "3200000");
      await Z(400);
      A.equal((await S(p)).v, 3200000);
      await shot(p, "flat");
      await pick(p, "ok");
      await p.click("#btn");
      await p.waitForFunction(() => state === "sent", { timeout: 4000 });
    },
    async low() {
      const p = await open();
      await type(p, "500");
      A.ok((await S(p)).hint.includes("کمترین"));
      await shot(p, "min");
      await pick(p, "low");
      await p.focus("#inp");
      await p.evaluate(() => put(0));
      await type(p, "9000000");
      await Z(1800);
      let s = await S(p);
      A.ok(!s.on && s.hint.includes("موجودی"));
      await shot(p, "low");
      await p.click("#btn");
      A.equal((await S(p)).st, "edit");
      await p.click("#hint button");
      s = await S(p);
      A.equal(s.v, 2500000);
      A.ok(s.on);
    },
    async max() {
      const p = await open();
      await type(p, "900000000000");
      await Z(5200);
      A.ok((await S(p)).hint.includes("سقف"));
      await shot(p, "max");
      await p.click("#hint button");
      A.equal((await S(p)).v, 1e11);
    },
    async offline() {
      const p = await open();
      await type(p, "1000000");
      await pick(p, "offline");
      await Z(1500);
      A.ok(!(await S(p)).on);
      await shot(p, "offline");
      await pick(p, "ok");
      A.ok((await S(p)).on);
      await p.setOfflineMode(true);
      await Z(100);
      A.ok(!(await S(p)).on);
      await p.setOfflineMode(false);
      await Z(100);
      A.ok((await S(p)).on);
    },
    async sureSent() {
      const p = await open();
      await type(p, "500000000");
      await Z(3400);
      await p.click("#btn");
      A.equal((await S(p)).st, "sure");
      await p.click("#btn");
      A.equal((await S(p)).st, "sure", "double tap guarded");
      await Z(300);
      await shot(p, "sure");
      await p.keyboard.press("Escape");
      A.equal((await S(p)).st, "sure");
      await p.focus("#inp");
      await p.keyboard.press("Escape");
      A.equal((await S(p)).st, "edit");
      await p.click("#btn");
      await Z(500);
      await p.click("#btn");
      A.equal((await S(p)).st, "busy");
      await Z(350);
      await shot(p, "busy");
      await p.waitForFunction(() => state === "sent", { timeout: 5000 });
      await Z(500);
      await shot(p, "sent");
      await Z(1900);
      await shot(p, "sent2");
      A.equal((await S(p)).lbl, "انتقال جدید");
      await p.focus("#inp");
      await type(p, "7");
      A.equal((await S(p)).v, 7);
    },
    async fail() {
      const p = await open();
      await type(p, "10000000");
      await Z(2600);
      await pick(p, "fail");
      await p.click("#btn");
      await p.waitForFunction(() => state === "fail", { timeout: 5000 });
      await Z(700);
      await shot(p, "failing");
      await Z(2600);
      let s = await S(p);
      A.equal(s.m.notes[0], 10);
      A.equal(s.lbl, "تلاش دوباره");
      await shot(p, "fail");
      await pick(p, "ok");
      await p.click("#btn");
      await p.waitForFunction(() => state === "sent", { timeout: 5000 });
    },
    async slow() {
      const p = await open();
      await type(p, "1000000");
      await pick(p, "slow");
      await p.click("#btn");
      await Z(3400);
      A.ok((await S(p)).hint.includes("طول"));
      await shot(p, "slow");
      await p.waitForFunction(() => state === "sent", { timeout: 6000 });
    },
    async unknown() {
      const p = await open();
      await type(p, "1000000");
      await pick(p, "unknown");
      await p.click("#btn");
      await p.waitForFunction(() => state === "unknown", { timeout: 5000 });
      await Z(200);
      await shot(p, "unknown");
      await p.focus("#inp");
      await type(p, "7");
      await p.keyboard.press("Escape");
      await p.click("#amounts button");
      A.deepEqual(await p.evaluate(() => [state, value]), ["unknown", 1000000]);
      await p.click("#btn");
      await p.waitForFunction(() => state === "sent", { timeout: 4000 });
    },
    async dark() {
      const p = await open({ dark: true });
      await type(p, "1888000");
      await Z(3400);
      await shot(p, "dark1");
      await p.evaluate(() => put(1e9));
      await Z(5200);
      await shot(p, "dark2");
      await p.evaluate(() => (document.documentElement.dataset.theme = "light"));
      await Z(300);
      A.equal(await p.evaluate(() => getComputedStyle(card).backgroundColor), "rgb(255, 255, 255)");
    },
    async phone() {
      const p = await open({ w: 375, h: 667 });
      for (const v of [99999999999, 125500000, 1e6]) {
        await p.evaluate((v) => put(v), v);
        await Z(100);
        const s = await S(p);
        A.ok(s.over < 0 && s.sx <= 0 && s.hintBottom <= 0, v + JSON.stringify(s));
      }
      await p.evaluate(() => put(99999999999));
      await Z(4500);
      await shot(p, "ph1");
      await p.evaluate(() => put(1.5e8));
      await Z(3000);
      await p.click("#btn");
      await Z(400);
      await shot(p, "ph2");
      await p.screenshot({ path: __dirname + "/shots/phone_full.png", fullPage: true });
    },
    async tiny() {
      const p = await open({ w: 320, h: 568, calm: true });
      for (const v of [99999999999, 5e11, 1e6, 99999]) {
        await p.evaluate((v) => put(v), v);
        await Z(60);
        const s = await S(p);
        A.ok(s.over < 0 && s.sx <= 0 && s.hintBottom <= 0, v + JSON.stringify(s));
      }
      await p.evaluate(() => put(5e11));
      await Z(300);
      await shot(p, "ph3");
      await p.evaluate(() => put(1e6));
      await p.click("#btn");
      await p.waitForFunction(() => state === "sent", { timeout: 3000 });
    },
    async page() {
      const p = await open({ w: 720, h: 640 });
      await p.evaluate(() => put(1e9));
      await Z(5000);
      await p.screenshot({ path: __dirname + "/shots/page.png" });
    },
  };
  const only = process.argv.slice(2),
    names = Object.keys(tests).filter((n) => !only.length || only.includes(n));
  let bad = 0;
  for (let i = 0; i < names.length; i += 5)
    await Promise.all(
      names.slice(i, i + 5).map((n) =>
        tests[n]().then(
          () => console.log("ok", n),
          (e) => {
            bad++;
            console.log("FAIL", n, e.message.slice(0, 400));
          },
        ),
      ),
    );
  console.log("errors", errs);
  await b.close();
  await b2.close();
  s1.close();
  s2.close();
  process.exit(bad ? 1 : 0);
})();
