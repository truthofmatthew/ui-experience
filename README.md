# UI experience

Small interface ideas by [Matthew Truth](https://truthofmatthew.com), each built to the end: a working demo, every state designed, and code a developer can pick up.

Each experience lives in its own folder with its own README. None of them needs a build step unless its README says so.

## Experiences

| Experience | What it is | Try it |
| --- | --- | --- |
| [Toman send card](toman-send-card/) | Type an amount in Iranian toman and the same amount of real banknotes lands beside the number: loose notes, then packs, then a tower. Sending makes the money fly away. | [Live demo](https://truthofmatthew.com/projects/ui/toman-send-card/demo/) · [Write-up](https://truthofmatthew.com/projects/ui/toman-send-card/) |

[![Toman send card in use: notes land as an amount is typed, a pack drops, a tower builds, then the money is sent](toman-send-card/docs/demo.gif)](toman-send-card/)

## Run one locally

```bash
git clone https://github.com/truthofmatthew/ui-experience.git
```

```bash
cd ui-experience/toman-send-card && python3 -m http.server 8080
```

Then open `http://localhost:8080`.

## How each folder is laid out

- `README.md`: what it does, how to run it, how to connect it to a real backend, and what to check before shipping.
- `index.html` and the files it loads: the experience itself.
- `docs/`: pictures used by the README.
- `test/`: browser tests, where there are any.

All of them are listed with write-ups at [truthofmatthew.com/projects/ui](https://truthofmatthew.com/projects/ui/).

## Using the code

No licence file is here yet, so ask before reusing the code. Pictures inside an experience may belong to someone else; each README says where they came from.
