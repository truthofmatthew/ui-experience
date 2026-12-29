# Toman send card

A "send money" card for Iranian toman. The user types an amount and the same amount of real banknotes lands beside the number: loose notes, then 100-million packs, then a tower of packs. Sending makes the money fly off to the right. A failed send brings it back.

No build step and no framework. Plain HTML, CSS and JavaScript, with three.js for the 3D.

**[Live demo](https://truthofmatthew.com/projects/ui/toman-send-card/demo/)** · [Write-up](https://truthofmatthew.com/projects/ui/toman-send-card/)

[![The card in use: notes land as an amount is typed, a pack drops, a tower builds, then the money is sent](docs/demo.gif)](https://truthofmatthew.com/projects/ui/toman-send-card/demo/)

The same recording as a [21-second video](docs/demo.mp4).

![Six states of the card: confirm, sending, sent, failed, unknown result and offline](docs/states.png)

Notes land one at a time, the lowest first:

![Twelve frames of banknotes landing beside the number](docs/frames-multi.png)

A failed send brings the same money back from the right:

![Twelve frames of a failed send](docs/frames-fail.png)

## Run it

```bash
python3 -m http.server 8080
```

Then open `http://localhost:8080`. Any static server works. Opening `index.html` straight from disk also works.

## Files

| File | What it is | Keep in production? |
| --- | --- | --- |
| `index.html` | The markup: card, hidden input, button, live region | Yes, or copy the `<main class="card">` block into your page |
| `card.css` | Tokens, layout, states, breakpoints | Yes |
| `card.js` | The amount field, the state machine, all copy | Yes |
| `money.js` | The 3D engine (three.js). Knows nothing about the form | Yes |
| `notes.js` | Banknote pictures as data URLs, front and back (1.6 MB) | Yes, see "Before you ship" |
| `three.min.js` | three.js r160, classic build | Yes |
| `demo.js` | Sample amounts and a switch that fakes the bank's answer | No. Delete it and `<section class="demo">` |
| `test/states.js` | Browser tests for every state | Dev only |

Load order matters: `card.js` runs first and works alone. The three 3D files are `defer`, so the form is usable before they arrive. If WebGL is missing the card falls back to a flat picture of the biggest note with a count.

## Connect it to your backend

Everything you replace is in one object at the top of `card.js`:

```js
const hooks = {
  transfer: async (amount) => "sent", // resolve 'sent', 'fail' or 'unknown'
  check: async () => "sent",          // asked after 'unknown': same three answers
  balance: () => Infinity,            // spendable toman
  offline: () => navigator.onLine === false,
};
```

You can also set them from outside, the way `demo.js` does:

```js
Object.assign(sendCard.hooks, {
  transfer: (amount) => api.post("/transfers", { amount }).then((r) => r.status),
  check: () => api.get("/transfers/last").then((r) => r.status),
  balance: () => account.balance,
});
```

Rules the card relies on:

- `transfer` resolves `"sent"` only when the money has moved, and `"fail"` only when you are sure it has not. Anything else, including a thrown error or a timeout, is treated as `"unknown"`.
- In `"unknown"` the amount is locked and the button becomes «بررسی نتیجه», which calls `check`. The card never offers a retry there, because a retry could pay twice. Make `transfer` idempotent on your side as well.
- `balance()` is read on every key press. Keep it synchronous and cheap.

Limits are in `CONFIG`, in whole toman:

| Key | Default | Meaning |
| --- | --- | --- |
| `min` | 1,000 | Smallest amount that can be sent |
| `max` | 100,000,000,000 | Largest amount. Also the most the 3D scene can show (1,000 packs) |
| `confirmFrom` | 100,000,000 | From this amount up, the first tap asks «مطمئنید؟» and the second sends |

The defaults are placeholders. Set them to your product's real limits.

`window.sendCard` exposes `CONFIG`, `MOTION`, `hooks`, `put(amount)`, `send()`, `render()`, and read-only `state` and `value`.

## States

`state` is one of six values. `view()` in `card.js` is the single table of what each one says.

| State | When | Line under the number | Button | Money |
| --- | --- | --- | --- | --- |
| `edit`, empty | Nothing typed | «مبلغ را به تومان بنویسید» | «ارسال», off | Dashed placeholder |
| `edit`, valid | Amount within limits | The amount in words | «ارسال ۱۰٬۰۰۰٬۰۰۰ تومان» | On the table |
| `edit`, under min | Below `min` | «کمترین مبلغ … است» | Off | On the table |
| `edit`, over limit | Above balance or `max` | The limit, with a link that fills it in. Number turns red | Off | Capped at `max` |
| `edit`, offline | `offline()` is true | «اینترنت وصل نیست» | Off | On the table |
| `sure` | First tap at or above `confirmFrom` | «… ؛ مطمئنید؟» with «ویرایش» | «تأیید و ارسال», dark | On the table |
| `busy` | Waiting for `transfer` | Amount in words. After 3 s: «کمی طول می‌کشد. صفحه را نبندید.» | Spinner | Flies right |
| `sent` | `"sent"` | «… ارسال شد، ساعت ۱۵:۴۱», green | Tick for 1.9 s, then «انتقال جدید» | Gone |
| `fail` | `"fail"` | «ارسال نشد. پولی کم نشده است.», red | «تلاش دوباره» | Flies back from the right |
| `unknown` | Anything else | «نتیجه معلوم نیست. دوباره نفرستید.» | «بررسی نتیجه» | Gone, input locked |

Two more conditions are classes on the card, not states: `loading` (3D files not here yet) and `flat` (no WebGL).

Flow: `edit → (sure) → busy → sent | fail | unknown`. `fail → busy` on retry. `unknown → busy → sent | fail | unknown` on check. `sent → edit` on «انتقال جدید» or on typing.

## Input rules

- Numbers always read left to right. Persian text reads right to left. The row is `direction: ltr` inside an RTL page, and numbers inside Persian sentences are wrapped in LTR isolates.
- Persian, Arabic and Latin digits are all accepted. Display is Persian digits with `٬` separators.
- A pasted decimal part is dropped: `1,000.50` is one thousand.
- A pasted amount that names rial is divided by ten and the hint says so.
- More than 12 digits is refused with a shake and a reason. The number is never cut short silently.
- Enter sends. Escape leaves the confirm step, or clears the amount.
- The real `<input>` is invisible (16 px so iOS does not zoom). The visible digits, cursor and selection are drawn from it, so native editing, selection and the phone keyboard all work.

## How the money is counted

`Money.breakdown(amount)` returns `{ packs, notes }`.

- A pack is 100 notes of 1,000,000 toman, so 100,000,000 toman.
- The rest is paid in the fewest notes of: 1,000,000 / 500,000 / 200,000 / 100,000 / 50,000 / 10,000 / 5,000 / 2,000 / 1,000 / 500.
- From 10 packs up the loose notes are not drawn. The camera is too far out to see them.
- Under 500 toman one 500 note is shown, so there is always money on the table.
- Packs stack on a footprint that grows with the count: 1×1 up to 12 packs, 1×2 up to 40, 2×4 up to 200, 4×7 above.

## The 3D engine

```js
const money = Money.create(canvas, scans, { still, debris, onLand });
```

| Call | What it does |
| --- | --- |
| `Money.create(canvas, scans, opts)` | `scans` maps `"<value>f"` and `"<value>b"` to loaded images. `opts.still()` returns true for reduced motion. `opts.debris` caps the loose notes a big landing throws. `opts.onLand(packs)` fires when a pack hits the table |
| `money.set(amount, back?)` | Make the table show this amount. Only the difference animates. `back = true` brings new money in from the right instead of the top |
| `money.send()` | Fly everything off to the right. Returns a promise that resolves when the card is clear |
| `money.resize(w, h, slot)` | Canvas size in CSS pixels, and the `{x, y, w, h}` box the money should fill |
| `money.theme(dark)` | Light or dark shadows and lighting |
| `money.stats()` | `{ idle, packs, notes[], debris }`, for tests |
| `Money.breakdown`, `Money.FACES`, `Money.PACK_VALUE`, `Money.MAX` | Static helpers |

How it works, briefly:

- Every loose note is one instance of a single bending sheet. The bend is done in the vertex shader as a true roll, so the paper curls without stretching.
- Notes fall with flat-plate aerodynamics at a fixed 1/120 s step: the broad face catches air, the edge slips through, and lift ahead of centre tips the note into a swoop.
- Notes do not collide with each other. Three rules keep them from passing through one another: every note in a pile takes the same curl about the same line, so the sheets nest; the lowest note lands first; the top note leaves first. A removed note slides out sideways.
- The render loop stops when nothing moves. An idle card costs no frames.
- If frames run long, the engine lowers the pixel ratio first and the debris count second.

## Motion

Durations live in two places: CSS variables at the top of `card.css`, and `MOTION` at the top of `card.js`.

| What | Value | Curve |
| --- | --- | --- |
| Digit arrives | 300 ms, from 14 px below, blurred | `cubic-bezier(.2,.8,.2,1)` |
| Digit moves when separators shift | 260 ms | same |
| Digit leaves | 160 ms, up 10 px, blurred | ease-in |
| Cursor glides to its new place | 120 ms | same as digits |
| Line under the number changes meaning | 160 ms fade, 4 px rise | same |
| Button label changes meaning | 220 ms, 8 px rise | same |
| Button press | scale 0.985, 120 ms | default |
| Label, spinner, tick hand over | Leaving part 60 ms, arriving part waits 60 ms | so they never overlap |
| Refusal shake | 320 ms, 7 px | ease-out |
| Card tap when a pack lands | 2 px, 150 ms, only up to 12 packs | ease-out |
| Tick stays on the button | 1.9 s | |
| "Taking long" notice | after 3 s | |
| Note launch spacing | 0.15 s per note, at most 1.5 s in all | |
| Send | 0.3 to 1.35 s, longer with more money | |

With `prefers-reduced-motion` the money appears in place with no flight, the digit and label animations are skipped, and the spinner slows down.

## Tokens

All colours are `light-dark()` pairs in `:root`. Force a theme with `data-theme="light"` or `"dark"` on `<html>`.

| Token | Light | Dark | Used for |
| --- | --- | --- | --- |
| `--page` | `#f3f3f4` | `#0c0e12` | Page |
| `--card` | `#fff` | `#191c23` | Card |
| `--ink` | `#0c1220` | `#f3f5f9` | The number |
| `--mute` | `#646d7c` | `#a3acbb` | Unit, hint |
| `--faint` | `#8b93a1` | `#737c8c` | Empty zero, placeholder outline |
| `--blue` | `#0b5cff` | same | Button |
| `--caret` | `#0b5cff` | `#6c9cff` | Cursor, links, focus ring |
| `--err` | `#c02626` | `#ff8f8a` | Over limit, failed |
| `--ok` | `#14743f` | `#6fd69b` | Sent |
| `--off`, `--offink` | `#dfe3ea`, `#5a6372` | `#2a2f3a`, `#a3acbb` | Disabled button |

Measured contrast, light / dark: number 18.7 / 15.6, hint 5.2 / 7.4, error 5.9 / 7.8, sent 5.8 / 9.6, button text 5.3, disabled button 4.7 / 5.9. The empty zero and dashed outline are 3.1 / 4.1, which passes for large text and graphics only.

Sizes: card 600 px max, radius 36, padding 26. Number 46 px. Button 78 px tall. At 520 px wide and below: padding 18, number 36 px, button 64 px. Long numbers shrink to fit.

## Accessibility

- One real `<input>` with an `aria-label`, described by the hint line, with `aria-invalid` when over the limit.
- The button uses `aria-disabled`, so it stays focusable and can explain itself with a shake when tapped.
- The hint is repeated into a `role="status"` region 650 ms after typing stops, so a screen reader hears the amount in words once, not on every key.
- The canvas and the drawn digits are `aria-hidden`.
- Focus rings on every control. Tap targets are 44 px or more. `forced-colors` is handled.

## Tests

```bash
npm install
```

```bash
npm test
```

`test/states.js` opens the card in a real browser and walks through 15 cases: sample amounts, typing and pasting, slow 3D load, no WebGL, minimum and balance, the 100-billion cap, offline, confirm then sent, failed, slow, unknown, dark, phone, a 320 px phone, and page-level checks. Set `BROWSER=/path/to/chrome` if Chrome is not in the default macOS location. Screenshots go to `test/shots`. One test name as an argument runs just that one.

Run it on a quiet machine. Under heavy load the page-load timeout can trip.

## Before you ship

- **Sending is a stub.** `hooks.transfer` resolves `"sent"` until you replace it.
- **Limits are placeholders.** `min`, `max`, `confirmFrom` and the demo balance are not real banking rules.
- **Font.** `index.html` loads Vazirmatn from Google Fonts, which can be slow or blocked in Iran. Self-host it (it is open source, OFL). The pack label is drawn with it too.
- **Banknote pictures.** They came from Iranian news sites and are fine for a prototype. Check the rights before public use, or replace them with your own scans. The 100,000 note's back carries a SPECIMEN stamp, so that note is never shown back side up.
- **Weight.** `notes.js` is 1.6 MB and `three.min.js` about 670 KB. Both load after the form works. Serve them compressed and cached. Splitting `notes.js` into image files is a good next step if you need a faster first load.
- **No recipient.** The card is only the amount step. Who receives the money is outside it.
- **Escape clears the amount with no undo.**
- **Not checked:** Safari, Firefox, real phones and a real screen reader. Tests ran in headless Chromium (Edge) on macOS.
