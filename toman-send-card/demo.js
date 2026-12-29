// Preview only: sample amounts, and a switch that fakes each answer of the bank.
// For production delete this file and <section class="demo"> in index.html.
{
  const CASES = {
    ok: "عادی",
    slow: "کند",
    fail: "ناموفق",
    unknown: "نامشخص",
    offline: "بدون اینترنت",
    low: "موجودی کم",
  };
  const BALANCE = 2500000;
  const DELAY = { slow: 6500, fail: 1500, unknown: 2600 };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const picked = () => document.querySelector("[name=case]:checked")?.value || "ok";

  Object.assign(sendCard.hooks, {
    transfer: async () => {
      const c = picked();
      await wait(DELAY[c] || 900);
      return c === "fail" || c === "unknown" ? c : "sent";
    },
    check: async () => {
      await wait(1200);
      return "sent";
    },
    balance: () => (picked() === "low" ? BALANCE : Infinity),
    offline: () => navigator.onLine === false || picked() === "offline",
  });

  const amounts = document.getElementById("amounts");
  for (const [v, name] of [
    [5e3, "۵ هزار"],
    [1e6, "۱ میلیون"],
    [1e7, "۱۰ میلیون"],
    [1e8, "۱۰۰ میلیون"],
    [1e9, "۱ میلیارد"],
    [1e11, "۱۰۰ میلیارد"],
  ]) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "chip";
    b.textContent = name;
    b.onclick = () => sendCard.put(v);
    amounts.append(b);
  }

  const cases = document.getElementById("cases");
  for (const [key, name] of Object.entries(CASES)) {
    const label = document.createElement("label");
    const radio = document.createElement("input");
    label.className = "chip";
    radio.type = "radio";
    radio.name = "case";
    radio.id = "case-" + key;
    radio.value = key;
    radio.checked = key === "ok";
    radio.onchange = () => {
      // a changed answer re-reads the amount in hand; a transfer in flight keeps its answer
      if (["edit", "sure"].includes(sendCard.state)) sendCard.put(sendCard.value);
    };
    label.append(radio, name);
    cases.append(label);
  }
}
