# product-presentation-skill

[![Validate skill](https://github.com/davicostalf/product-presentation-skill/actions/workflows/validate.yml/badge.svg)](https://github.com/davicostalf/product-presentation-skill/actions/workflows/validate.yml)

An [Agent Skill](https://agentskills.io) for planning and producing presentations of a product or prototype: script, slides, storyboard, and delivery, including narrated demo videos with screen recordings of the prototype (desktop, phone or both) and a voice-over recorded by the presenter.

## What's inside

```
skills/product-presentation/
├── SKILL.md                         # workflow, script rules, slides, storyboard, sync, capture rules, common mistakes
├── references/
│   ├── presentation-model.md        # structure, three questions, dimensions and worked examples
│   ├── recorded-delivery.md         # narration, teleprompter, audio, one take to lines, capture, animated slides, assembly, verification
│   └── review-checklist.md          # final pass: contrast, fidelity, pointer, overlays, wrapping, sync, narration, loudness
├── scripts/
│   ├── check_env.sh                 # is real capture possible here? (macOS or Linux, headless by default; --x11 for the alternative)
│   ├── cursor.js                    # injected pointer (arrow / touch dot) + glide, click, type, scroll
│   ├── record.mjs                   # one scenario -> video (headless Chromium screencast by default, x11 on Linux; phone = 390x844 iframe host)
│   ├── run_pair.sh                  # desktop and phone in parallel (pair)
│   ├── phone_host.mjs               # shared helper: phone host page and init scripts
│   ├── capture_storyboard.mjs       # storyboard from the live prototype: one frame per line, one offline HTML, text check
│   ├── storyboard-example.mjs       # example storyboard scenario
│   ├── compose.py                   # pair (side by side on the flat background), desktop alone or phone alone
│   ├── scenario-example.mjs         # cue-driven example scenario
│   ├── scenario-slide-example.mjs   # live slide recording
│   ├── teleprompter.py              # script -> teleprompter page (Pace and Voice modes)
│   ├── transcribe.py                # word timestamps
│   ├── split_lines.py               # one continuous take -> one file per script line, with a report (tight, deviations, repeats, restarts, long silences)
│   ├── check_contrast.py            # contrast ratio of two colors or two points of a rendered frame (3:1 for data marks)
│   ├── cues.py                      # phrases -> cue list
│   ├── treat_audio.sh               # light voice treatment
│   ├── cut_audio.py                 # cuts at energy minima
│   └── render_slide_video.mjs       # animated slide -> video, deterministic frame capture
└── assets/
    ├── reference-frame.png          # target composition (1920x1080)
    ├── teleprompter.html            # template that teleprompter.py fills
    ├── placeholder-store.html       # neutral page to test the scripts
    ├── example-script.json          # example script for the storyboard
    └── example-*.json               # example words, phrases and cues
```

## Where to run

Plan anywhere. Record on your own computer, macOS or Linux, headless by default (`record.mjs --capture screencast`: the DevTools screencast of Playwright's Chromium, no display needed). `scripts/check_env.sh` checks the machine first (`--x11` for the Linux x11 alternative); Windows is not supported.

A remote Claude Code session or a Linux container/VM with 4+ CPUs and 8+ GB RAM is an option for a weak machine. A remote session does not notify when it finishes and can stall on a question nobody sees, and its network can block the download of the speech model (transcribe locally then). On a constrained machine, record the sides one after the other and use a small transcription model.

## Install

**Claude Code**

```
/plugin marketplace add davicostalf/product-presentation-skill
/plugin install product-presentation@product-presentation-skill
```

**Other agents that support Agent Skills**

Copy `skills/product-presentation/` into the skills directory your agent reads (for Claude Code without the plugin: `.claude/skills/` in a project or `~/.claude/skills/` for every project).

## Validation

Every push runs the official validator from the [Agent Skills specification](https://agentskills.io/specification). To run it locally:

```
uvx --from "git+https://github.com/agentskills/agentskills#subdirectory=skills-ref" skills-ref validate skills/product-presentation
```

## Also in this repo

- [IDEAS.md](IDEAS.md): proposals under consideration.
- [CHANGELOG.md](CHANGELOG.md): version history.

## License

[MIT](LICENSE)
