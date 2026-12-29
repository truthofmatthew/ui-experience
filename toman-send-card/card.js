// Send-money card: the amount field, its states and its copy.
// The 3D money is money.js; this file works without it.
{
  // Amounts are whole toman.
  const CONFIG = {
    min: 1000,
    max: 1e11, // also the most money.js can show: 1,000 packs
    confirmFrom: 1e8, // from one full pack up, sending takes a second tap
  };

  // Integration points. Replace these with real ones; demo.js overrides them for the preview.
  const hooks = {
    transfer: async (amount) => "sent", // resolve 'sent', 'fail' or 'unknown'; a throw counts as 'unknown'
    check: async () => "sent", // asked after 'unknown': same three answers
    balance: () => Infinity, // spendable toman
    offline: () => navigator.onLine === false,
  };

  // Durations in ms. The CSS half of the motion tokens is at the top of card.css.
  const MOTION = {
    digitIn: 300,
    digitMove: 260,
    digitOut: 160,
    label: 220,
    hint: 160,
    nudge: 320,
    bump: 150,
    tick: 1900, // how long «ارسال شد» stays on the button
    slow: 3000, // when a send starts to say it is taking long
    ease: "cubic-bezier(.2,.8,.2,1)",
  };

  const $ = (id) => document.getElementById(id);
  const card = $("card"),
    row = $("row"),
    amt = $("amt"),
    num = $("num"),
    inp = $("inp");
  const btn = $("btn"),
    lbl = $("lbl"),
    hint = $("hint"),
    spot = $("spot");
  const fa = new Intl.NumberFormat("fa-IR");
  const calm = matchMedia("(prefers-reduced-motion:reduce)");
  const night = matchMedia("(prefers-color-scheme:dark)");

  let value = 0;
  let state = "edit"; // edit, sure, busy, sent, fail, unknown
  let tick = false; // the check mark is on the button
  let money = null; // the 3D scene, once it has loaded
  let note = ""; // one-off line under the number
  let timer = 0;
  let askedAt = 0;

  const locked = () => state === "busy" || state === "unknown"; // an open transfer cannot be typed over
  const limit = () => Math.min(CONFIG.max, hooks.balance());
  const valid = () => value >= CONFIG.min && value <= limit();
  const isDigit = (c) => c >= "۰" && c <= "۹";

  // "1,000.50" is a thousand, "10,000 ریال" is a thousand toman, Persian and Arabic digits both count
  function parse(text) {
    text = text.replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 1776).replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 1632);
    const rial = /ریال|rial|irr/i.test(text);
    const digits = text
      .replace(/[.٫/]\d{1,2}(?!\d)/, "")
      .replace(/\D/g, "")
      .replace(/^0+/, "");
    return { rial, long: digits.length > 12 + (rial ? 1 : 0), value: rial ? Math.floor(+digits / 10) : +digits };
  }

  // 125500000 -> «۱۲۵ میلیون و ۵۰۰ هزار تومان»: a second reading that catches a missing zero
  function words(v) {
    const parts = [];
    for (const [unit, name] of [
      [1e9, " میلیارد"],
      [1e6, " میلیون"],
      [1e3, " هزار"],
      [1, ""],
    ]) {
      const q = Math.floor(v / unit);
      if (q) parts.push(fa.format(q) + name);
      v %= unit;
    }
    return parts.join(" و ") + " تومان";
  }

  // screen readers hear the line under the number once typing pauses
  function say(text) {
    clearTimeout(say.t);
    say.t = setTimeout(() => ($("say").textContent = text), 650);
  }

  function nudge() {
    if (!calm.matches)
      amt.animate(
        [0, -7, 6, -4, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })),
        { duration: MOTION.nudge, easing: "ease-out" },
      );
    navigator.vibrate?.(30);
  }

  // long amounts shrink to stay inside the card
  function fit() {
    amt.style.fontSize = "";
    const room = row.clientWidth - parseFloat(getComputedStyle(row).paddingLeft) - 6;
    const width = amt.scrollWidth;
    if (width > room) amt.style.fontSize = (parseFloat(getComputedStyle(amt).fontSize) * room) / width + "px";
  }

  // the real input is invisible, so its cursor and selection are drawn here
  const caret = document.createElement("i");
  caret.className = "caret";
  function showCaret() {
    const from = inp.selectionStart,
      to = inp.selectionEnd;
    const digits = [...num.querySelectorAll("span:not(.out)")];
    digits.forEach((d, i) => d.classList.toggle("sel", value > 0 && i >= from && i < to));
    caret.hidden = from !== to;
    const at = value ? digits[from] : null;
    caret.style.left = (at ? at.offsetLeft - 2 : num.clientWidth + (value ? 2 : 4)) + "px";
    if (!caret.isConnected) num.append(caret);
    caret.style.animation = "none"; // restart the blink so the cursor is solid right after a key
    caret.offsetWidth;
    caret.style.animation = "";
  }

  function showNumber() {
    const before = {};
    for (const el of num.children) if (el.dataset.k) before[el.dataset.k] = el.getBoundingClientRect().left;
    let d = 0;
    const next = [...fa.format(value)].map((c) => {
      const el = document.createElement("span");
      el.textContent = c;
      el.dataset.k = isDigit(c) ? "d" + d++ + c : "s" + d; // same key = same digit in the same place
      return el;
    });
    // digits that leave fade out where they stood (not the grey placeholder zero)
    const stay = new Set(next.map((el) => el.dataset.k));
    const ghosts =
      calm.matches || num.classList.contains("zero")
        ? []
        : [...num.children]
            .filter((el) => el.dataset.k && !stay.has(el.dataset.k))
            .map((el) => {
              const g = el.cloneNode(true);
              g.className = "out";
              g.style.left = el.offsetLeft + "px";
              delete g.dataset.k;
              return g;
            });
    num.replaceChildren(...next);
    num.classList.toggle("zero", !value);
    fit(); // before the ghosts: they must not count as width
    num.append(...ghosts);
    showCaret();
    if (calm.matches) return;
    for (const g of ghosts)
      g.animate([{ opacity: 1 }, { opacity: 0, filter: "blur(6px)", transform: "translateY(-10px)" }], {
        duration: MOTION.digitOut,
        easing: "ease-in",
        fill: "forwards",
      }).finished.then(() => g.remove());
    for (const el of num.children) {
      if (!el.dataset.k) continue;
      const x = before[el.dataset.k];
      if (x === undefined) {
        el.animate(
          [
            { opacity: 0, filter: "blur(9px)", transform: "translateY(14px)" },
            { opacity: 1, filter: "blur(0)", transform: "none" },
          ],
          { duration: MOTION.digitIn, easing: MOTION.ease },
        );
      } else {
        const dx = x - el.getBoundingClientRect().left;
        if (Math.abs(dx) > 0.5)
          el.animate([{ transform: `translateX(${dx}px)` }, { transform: "none" }], {
            duration: MOTION.digitMove,
            easing: MOTION.ease,
          });
      }
    }
  }

  // what each state says: [line under the number, link in that line, its action, button label, button works]
  function view() {
    const w = words(value);
    const n = `\u2066${fa.format(value)}\u2069`; // isolate so the number stays left-to-right inside Persian
    const cap = hooks.balance();
    if (state === "busy") return [note || w, "", null, "در حال ارسال", false];
    if (state === "sent") return [note, "", null, "انتقال جدید", true];
    if (state === "fail") return ["ارسال نشد. پولی کم نشده است.", "", null, "تلاش دوباره", true];
    if (state === "unknown") return ["نتیجه معلوم نیست. دوباره نفرستید.", "", null, "بررسی نتیجه", true];
    if (!value) return ["مبلغ را به تومان بنویسید", "", null, "ارسال", false];
    if (value > limit())
      return cap < CONFIG.max
        ? [`موجودی شما ${fa.format(cap)} تومان است`, "ارسال همه", () => put(cap), "ارسال", false]
        : [`سقف هر انتقال ${words(CONFIG.max)} است`, "بیشترین مبلغ", () => put(CONFIG.max), "ارسال", false];
    if (value < CONFIG.min) return [`کمترین مبلغ ${words(CONFIG.min)} است`, "", null, "ارسال", false];
    if (hooks.offline()) return ["اینترنت وصل نیست", "", null, `ارسال ${n} تومان`, false];
    if (state === "sure")
      return [
        `${w}؛ مطمئنید؟`,
        "ویرایش",
        () => {
          state = "edit";
          render();
          inp.focus();
        },
        "تأیید و ارسال",
        true,
      ];
    return [note || w, "", null, `ارسال ${n} تومان`, true];
  }

  function render() {
    const [text, link, act, label, on] = view();
    const editing = state === "edit" || state === "sure";
    const over = editing && value > limit();

    const line = document.createElement("span");
    line.textContent = text;
    hint.replaceChildren(line);
    if (link) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = link;
      b.onclick = act;
      hint.append(" ", b);
    }
    // the line fades in when its meaning changes, not on every key
    const kind = [state, !value, over, value < CONFIG.min, hooks.offline()].join();
    if (hint.dataset.k !== kind) {
      if (hint.dataset.k && !calm.matches)
        hint.animate(
          [
            { opacity: 0, transform: "translateY(4px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: MOTION.hint, easing: MOTION.ease },
        );
      hint.dataset.k = kind;
    }

    card.classList.toggle("empty", !value || state === "sent" || state === "unknown");
    card.classList.toggle("bad", over);
    card.classList.toggle("sent", state === "sent");
    card.classList.toggle("fail", state === "fail");
    card.classList.toggle("locked", locked());
    const two = hint.offsetHeight > 30;
    hint.classList.toggle("two", two);
    row.classList.toggle("has2", two);
    inp.setAttribute("aria-invalid", over);
    inp.readOnly = locked();

    // while the spinner or the check mark covers the label, it changes without a transition
    const covered = state === "busy" || tick;
    if (lbl.textContent !== label) {
      const kindOfLabel = label.replace(/[^آ-ی]/g, ""); // the same sentence with another number is not a new label
      const swap = kindOfLabel !== lbl.dataset.k;
      lbl.textContent = label;
      lbl.dataset.k = kindOfLabel;
      if (swap && !covered && !calm.matches)
        lbl.animate(
          [
            { opacity: 0, transform: "translateY(8px)" },
            { opacity: 1, transform: "none" },
          ],
          { duration: MOTION.label, easing: MOTION.ease },
        );
    }
    btn.setAttribute("aria-disabled", !on);
    btn.classList.toggle("off", !on && state !== "busy");
    btn.classList.toggle("sure", state === "sure");
    btn.dataset.s = state === "busy" ? "busy" : tick ? "sent" : "";

    say(text);
    if (card.classList.contains("flat")) flat();
  }

  // set an amount from code: links in the hint, a new transfer, the demo
  function put(v, keep) {
    if (locked()) {
      if (state === "unknown") nudge();
      return;
    }
    clearTimeout(timer);
    tick = false;
    state = "edit";
    value = v;
    note = keep || "";
    inp.value = v ? fa.format(v) : "";
    inp.setSelectionRange(inp.value.length, inp.value.length);
    showNumber();
    render();
    money?.set(Math.min(v, CONFIG.max));
  }

  inp.addEventListener("beforeinput", (e) => {
    if (locked()) {
      e.preventDefault();
      if (state === "unknown") nudge();
      return;
    }
    if (state === "sent") return put(0); // typing after a send starts a new amount
    const i = inp.selectionStart; // backspace steps over a thousands separator
    if (e.inputType === "deleteContentBackward" && i === inp.selectionEnd && i && !isDigit(inp.value[i - 1]))
      inp.setSelectionRange(i - 1, i - 1);
  });

  inp.addEventListener("input", () => {
    const old = value ? fa.format(value) : "";
    if (locked()) return (inp.value = old);
    const p = parse(inp.value);
    const digitsAfter = [...inp.value.slice(inp.selectionStart)].filter((c) => /[\d۰-۹٠-٩]/.test(c)).length;
    if (p.long) {
      // never cut a number short: refuse it and say why
      inp.value = old;
      inp.setSelectionRange(old.length, old.length);
      showCaret();
      note = "این عدد خیلی بزرگ است";
      render();
      note = "";
      return nudge();
    }
    const wasOver = value > limit();
    value = p.value;
    state = "edit";
    note = p.rial ? `از ریال تبدیل شد: ${words(value)}` : "";
    inp.value = value ? fa.format(value) : "";
    let at = inp.value.length; // keep the cursor before the same digit
    for (let k = p.rial ? 0 : digitsAfter; k > 0 && at > 0;) if (isDigit(inp.value[--at])) k--;
    inp.setSelectionRange(at, at);
    showNumber();
    render();
    money?.set(Math.min(value, CONFIG.max));
    if (value > limit() && !wasOver) nudge();
  });

  inp.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.repeat) {
      e.preventDefault();
      btn.click();
    }
    if (e.key === "Escape") {
      if (state === "sure") {
        state = "edit";
        render();
      } else if (!locked() && value) put(0);
    }
  });
  document.addEventListener("selectionchange", () => {
    if (document.activeElement === inp) showCaret();
  });
  inp.addEventListener("focus", showCaret);
  inp.addEventListener("click", (e) => {
    // put the cursor where the visible digit was tapped
    if (!value || inp.selectionStart !== inp.selectionEnd || e.detail > 1) return;
    let at = 0;
    for (const s of num.querySelectorAll("span:not(.out)")) {
      const r = s.getBoundingClientRect();
      if (e.clientX > r.left + r.width / 2) at++;
    }
    inp.setSelectionRange(at, at);
    showCaret();
  });

  async function send() {
    if (state === "busy" || !valid()) return;
    if (hooks.offline()) {
      state = "edit";
      render();
      return nudge();
    }
    state = "busy";
    note = "";
    render();
    timer = setTimeout(() => {
      note = "کمی طول می‌کشد. صفحه را نبندید.";
      render();
    }, MOTION.slow);
    // an error leaves the result unknown, and unknown must never invite a second payment
    const [result] = await Promise.all([hooks.transfer(value).catch(() => "unknown"), money?.send()]);
    finish(result);
  }

  function finish(result) {
    clearTimeout(timer);
    state = result === "sent" || result === "fail" ? result : "unknown";
    note = "";
    if (state === "sent") {
      const time = new Date().toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });
      note = `${words(value)} ارسال شد، ساعت ${time}`;
      tick = true;
      timer = setTimeout(() => {
        tick = false;
        render();
      }, MOTION.tick);
      navigator.vibrate?.(20);
    }
    render();
    if (state === "fail") {
      money?.set(value, true); // the money comes back from where it went
      nudge();
    }
  }

  btn.addEventListener("click", async () => {
    if (state === "busy") return;
    if (btn.getAttribute("aria-disabled") === "true") {
      nudge();
      if (!hooks.offline()) inp.focus();
      return;
    }
    if (state === "sent") {
      put(0);
      return inp.focus();
    }
    if (state === "unknown") {
      state = "busy";
      render();
      return finish(await hooks.check().catch(() => "unknown"));
    }
    if (value >= CONFIG.confirmFrom && state === "edit") {
      state = "sure";
      askedAt = performance.now();
      return render();
    }
    if (state === "sure" && performance.now() - askedAt < 450) return; // a double tap is not a yes
    send();
  });
  for (const ev of ["online", "offline"])
    addEventListener(ev, () => (state === "edit" || state === "sure") && render());

  // without WebGL: the biggest note as a flat picture, with how many of it
  function flat() {
    const g = window.Money?.breakdown(Math.min(value, CONFIG.max));
    if (!g || !window.NOTE_SCANS) return;
    const i = g.packs ? 0 : g.notes.findIndex((n) => n > 0);
    const n = g.packs || g.notes[i];
    if (i < 0 || !value) return;
    spot.style.backgroundImage = `url(${NOTE_SCANS[Money.FACES[i] + "f"]})`;
    const more = g.notes.filter((x) => x).length > 1 && !g.packs;
    if (n > 1 || g.packs || more)
      spot.dataset.n = (g.packs ? fa.format(n) + " بسته" : "×" + fa.format(n)) + (more ? " و بقیه" : "");
    else delete spot.dataset.n;
  }

  render();
  showCaret();
  if (matchMedia("(hover:hover)").matches) inp.focus({ preventScroll: true }); // on phones the keyboard waits for a tap

  // the 3D files load after the form already works
  addEventListener("DOMContentLoaded", async () => {
    const dark = () => ({ dark: true, light: false })[document.documentElement.dataset.theme] ?? night.matches;
    try {
      const scans = {};
      await Promise.all([
        document.fonts.load("800 54px Vazirmatn", "۱۰۰ میلیون تومان").catch(() => {}), // printed on the pack band
        ...Object.entries(NOTE_SCANS).map(async ([key, src]) => {
          const img = new Image();
          img.src = src;
          await img.decode();
          scans[key] = img;
        }),
      ]);
      let bump = null;
      money = Money.create($("fx"), scans, {
        still: () => calm.matches,
        debris: innerWidth < 520 ? 480 : 900,
        onLand: (packs) => {
          // a landing pack taps the card, while there are few enough to feel one by one
          if (packs > 12 || bump?.playState === "running") return;
          navigator.vibrate?.(8);
          bump = card.animate([{ transform: "none" }, { transform: "translateY(2px)" }, { transform: "none" }], {
            duration: MOTION.bump,
            easing: "ease-out",
          });
        },
      });
    } catch (e) {
      console.warn("3D money is off:", e.message);
      card.classList.remove("loading");
      card.classList.add("flat");
      $("fx").hidden = true;
      return render();
    }
    const size = () => {
      const pad = parseFloat(getComputedStyle(row).paddingLeft);
      money.resize(card.clientWidth, card.clientHeight, {
        // where the money sits: the slot left of the number
        x: row.offsetLeft + pad * 0.46,
        y: row.offsetTop + row.offsetHeight / 2,
        w: pad * 0.84,
        h: row.offsetHeight * 0.86,
      });
      fit();
      showCaret();
    };
    const watch = new ResizeObserver(size);
    watch.observe(card);
    size();
    const theme = () => money.theme(dark());
    theme();
    night.addEventListener("change", theme);
    new MutationObserver(theme).observe(document.documentElement, { attributeFilter: ["data-theme"] });
    card.classList.remove("loading");
    if (value && (state === "edit" || state === "sure" || state === "fail")) money.set(Math.min(value, CONFIG.max));
    window.money = money;
  });

  window.sendCard = {
    CONFIG,
    MOTION,
    hooks,
    put,
    send,
    render,
    get state() {
      return state;
    },
    get value() {
      return value;
    },
  };
}
