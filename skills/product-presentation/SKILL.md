---
name: product-presentation
description: Plans and produces presentations of a product or prototype, from the script to the final delivery, including narrated demo videos that combine slides, continuous screen video of the live prototype (desktop, phone or both), and a voice-over recorded by the presenter. Use when asked to create, review, or re-cut a product presentation or demo video, write a presentation script, build a storyboard, generate a teleprompter, or treat and sync a recorded narration with prototype screens.
license: MIT
metadata:
  version: "0.7.0"
---

# Product presentation

A product presentation shows something built in a prototype: slides for what is not screen, and recordings of the prototype, on desktop, phone or both, for what is experience. When the presentation is recorded with voice, the presenter records their own voice and the video is assembled around it.

Terms:
- **Script:** the text to be spoken, split into sections and lines.
- **Narration:** the recording of the voice reading the script.

## Artifacts

Each artifact has a single source; the others derive from it.

| Artifact | Source | Purpose |
|---|---|---|
| Script | one text file by sections (e.g. `script.json`) | generates the teleprompter, the slide notes and the storyboard lines |
| Slides | one HTML file per slide, animations declared | blocks that are not prototype |
| Storyboard | generated from the script + captures | review: one screen per spoken line, with the exact line under it |
| Teleprompter | generated from the script (`scripts/teleprompter.py`); only when the presenter speaks | recording the narration |
| "In the prototype" script | the script plus a column with the action and the exact text to type | someone else presenting live |
| Captions | derived from the script | watching without sound, when nobody presents |
| Narration | the presenter's recording, treated and cut | timing base of the video |
| Project guidelines | a living file with the requester's decisions | reference for every round |
| Video | assembly of slides, captures and narration | delivery |

## Where to run

Record on the presenter's computer, on macOS or Linux, headless. `scripts/record.mjs` captures with `--capture screencast` by default: Playwright's Chromium in headless mode, recorded with the DevTools screencast, no display needed. `scripts/check_env.sh` checks this default; `scripts/check_env.sh --x11` checks the alternative (Linux, Xvfb and x11grab). Windows is not supported; `check_env.sh` says so.

Running remotely is an option for a weak machine, not a requirement: a remote Claude Code session (Claude Code on the web, or any cloud session) with the prototype repository attached, or a Linux container or VM with at least 4 CPUs and 8 GB of RAM. Remote limits:

- A remote session does not notify when it finishes, and can stall on a question nobody sees.
- Its network can block the download of the speech model; transcribe locally then.

On a constrained machine, record the sides one after the other and use a small transcription model (`--model small`).

Planning steps (model, script, slides, storyboard) can run anywhere.

## Workflow

1. Answer the **three questions** and set the **dimensions** of the presentation. See [references/presentation-model.md](references/presentation-model.md).
2. Write the **script** in the structure the model gives, following the script rules below.
3. **Read the script aloud**, or simulate reading it, and rewrite every sentence nobody would say.
4. Prepare **slides** and the **prototype** for each line.
5. Build the **storyboard** and iterate until approved.
6. For a recorded delivery, follow [references/recorded-delivery.md](references/recorded-delivery.md): record the narration (ask for the lossless original), treat and cut the audio, capture and assemble, verify, export. Capture the prototype with the scripts in `scripts/` and obey [Prototype capture rules](#prototype-capture-rules).

Iterate on the storyboard, not on the video: changing text, screens or order there costs minutes. Record the narration only after the storyboard is approved, so a script change never forces a re-recording.

## Script rules

These apply to every presentation:

- **Write to be spoken.** It sounds like the presenter improvising, never like polished prose. Avoid:
  - hooks, punchlines and landing-page phrases;
  - "to sum up" and forced enumerations;
  - sentences with a parenthetical pause in the middle.

  Put the main clause first and the explanation after it.
- **Write for the ear, not the page.** The viewer hears each sentence once while looking at something else. Prefer the noun to the pronoun, name what "the two" or "this" refers to, say where to look before what is there only when the screen does not make it obvious (a small detail, a number), never to name containers, and keep the connectors explicit. A few more words are fine when they save the listener from reconstructing the sentence; filler is not.
- **Narrate the intent and the result, not the click.** The screen already shows the click. Name no container ("in the list", "on the card") and use no interface-operating verb ("I tap", "I type", "I click") when the screen shows the action. Speak as the person would to a colleague.
- **Narrate an action in the order it happens on screen**, with the verb of what the person means to do, not the interface operation: first where they go, then what they ask for ("she looks for a desk chair under 200"). Never compress a step into an adverbial ("she finds the chair straight from the filter").
- **Who acts comes before what happens.** Subject and action verb first; no passive voice and no verb turned into a noun ("the shopper adds the chair to the cart", not "the addition of the chair is done"). An opening time clause is fine when it names who acts ("when the shopper opens the cart, she sees…"); an impersonal one is not ("on opening the cart, …").
- **Present tense for everything on screen,** a vision of the future included ("she opens the cart and sees when it arrives", not "she will open"). The stage appears once, in the framing ("we are exploring…"), never in the verb tense.
- **The presenter is "I" or "we" in the framing; the person in the story is a character in the third person** ("imagine a shopper who needs a desk chair; she opens the shop…"). The two never mix in one sentence.
- **Read the whole script aloud, or simulate reading it, before releasing the teleprompter,** and rewrite every sentence nobody would say.
- **No preamble before the content** ("the title says it all:", "it's worth noting that", "the interesting part is").
- **One action per clause, in sequence**, joined by "and" or "then", never one nested inside another.
- **What is already on screen comes before what is new.** The sentence starts on the element the viewer just saw and ends on the new information.
- **Explain every new term the first time it is said.** A word the audience has not heard before, or one used with a specific meaning in this proposal (a new concept, a renamed action, a label invented for the product), gets a one-sentence definition right after it, in plain words, before the video relies on it. The rule covers what is read as well as what is heard: a product term that cannot be avoided in slide text, a title or a label gets its one-sentence explanation the first time it appears, in the narration or on the slide.
- **Say what it does, not its technical name**, in everything the audience reads or hears (narration, slide text, title, subtitle, labels). "Finds chairs that fit the room" over "semantic retrieval module". A title names the thing and the subtitle says what it is. On-screen titles are self-contained: none depends on its neighbour ("do the same", "for another reason", "also").
- **No colons in narration.** A colon is a written pause; spoken, it either disappears or sounds like reading. Join with "and", "that", "because", or split into two sentences.
- **Natural connectors** between ideas, so nothing sounds cut off.
- **Claim only what the screen shows** and what has been checked. Every action shown is spoken, and everything spoken appears.
- **One sentence per screen segment.** A sentence spoken over a cover ends on the cover; the next screen starts with a new sentence.
- **Language:** in a non-English video, use the local word when it is common (in Portuguese, "usuário", not "user"; "carrinho", not "cart"). Terms with no usual equivalent stay in the original.
- **People's names** without an article when the language would add one (Portuguese: "Ana", not "a Ana").
- **Neutral words for neutral ideas**, and no exaggeration.
- **Cut to the time budget by tightening, not by removing ideas.** Count the words (about 120 per minute, so a 6-minute video is about 720 spoken words) and compare each block with the target length from the structure. When it is over, first remove what the screen already shows, then the repetition between consecutive lines, then filler; only after that a whole point.
- **After recording**, bring back into the script what the presenter improved while speaking.
- **Chapter titles, captions and on-screen descriptions** describe only what the screen shows, in the domain's words ("technical specifications", not "specs sheet"), and never narrate the pointer ("the cursor moves over…").

Narration examples:

| Avoid | Prefer |
|---|---|
| On the results page, in the second card, I click Add to cart | She picks the oak chair and adds it to her cart |
| In the list, I tap the filter and type 200 | She narrows it to chairs under 200 |
| In the search field I type "wooden desk chair" and press Search | She looks for a wooden desk chair |
| Seamlessly, effortlessly, she glides to the perfect chair | She finds a chair she likes in two steps |
| Chairs, filtered, under 200, oak, done | She narrows it to oak chairs under 200 and gets six results |

## Storyboard

- One frame per spoken line (or per element of its `parts`), with the exact line under it and a label describing the screen.
- Frames follow the layout: one screen for `desktop` or `phone`, both side by side for `pair`.
- Animated slides get one frame per animation state, on the line where that state enters.
- Automatic check: the text of all frames, concatenated, equals the script.
- Images embedded, in a single file that opens offline.

`scripts/capture_storyboard.mjs` builds it from the live prototype or HTML experiment in headless Chromium. It takes the script (`--script`), a scenario whose `frame(ctx, info)` brings the prototype to the state of each frame (`--scenario`), the prototype (`--url`) and the output (`--out`), with `--layout desktop|phone|pair` and `--frame 1080|1440`. The worked example, with its command, is `scripts/storyboard-example.mjs` on `assets/example-script.json`. It also:

- reads the written HTML back and compares the concatenated captions with the script word for word, exiting 1 on a difference; `--check-html FILE --script script.json` rechecks an edited HTML;
- hides the prototype's own tools (`--hide`);
- holds a transient state (a loading skeleton, a typing indicator) for the shot: `--clock` plus `ctx.hold(ms)` right after the action and `ctx.release()`;
- scrolls with `ctx.scrollTo(locator)` so the element rests below a sticky header, and `--css` pins a header that collapses on scroll;
- checks the size of every image.

## Slides

- **Illustrations come from the prototype.** Slide illustrations of the product are built from the prototype's real components or CSS, or from screenshots of it, never redrawn from memory (a circle around an icon that has none, a button centered where the prototype bottom-aligns it). Before rendering, put each illustration side by side with the prototype at the same scale and compare. Any UI change in the prototype means re-rendering and checking every slide that depicts it; a slide that disagrees with the screen is a visible error.
- **Contrast for data marks.** Data marks and meaningful shapes (bars, lines, icons, chart segments, scale steps) meet at least 3:1 against the surface they sit on (WCAG 1.4.11, non-text contrast). Check the light end of a scale in a frame of the rendered video, not only in the source: gradients, noise and compression change what the viewer sees. `scripts/check_contrast.py frame.png --mark X,Y --surface X,Y` prints the ratio and fails below 3:1; `--colors A B` compares two colors.
- **One pointer vocabulary.** The whole video uses one pointer: a slide that shows a tap or a click draws the same `cursor.js` arrow and touch dot as the captures, not a different cursor.
- **No single-word last lines.** No line of slide text ends with a single word. Use `text-wrap: pretty` for body text and `text-wrap: balance` for titles, and check every build state of the slide, since a line added later can leave a stray word.
- **Short entrances.** A slide's illustration enters complete within about 1 s. Build steps exist only for a change that is the point of the slide, and come after a short natural beat, never held back for a distant word in the narration.
- **Same title size on every slide** (covers, content slides, section covers).
- **Optical centering.** A block centered on a slide sits slightly above the mathematical center.
- **Soft gradients get a noise layer**, or the video bands them (see [references/recorded-delivery.md](references/recorded-delivery.md), "Animated slides as video").
- **Small UI drawings use whole pixels.** Half-pixel lines blur.
- **Contrast on translucent surfaces.** A button or fill on a frosted card needs enough contrast to stay visible (a light gray fill vanishes on frosted white). Floating menus stay solid over translucent cards.
- **Final resolution.** Render slides at the video's resolution (for 1440p, a 1920 layout at device scale factor 4/3), not at 1080p scaled up.

## Sync and pacing

These apply to the storyboard and to any recorded or rehearsed delivery.

- **The screen shows the thing 0.3–0.8 s before the words name it.** Never during, never after, never while the page is still loading.
- **Between the end of a line and a slide or section change, a 2–3 s pause.** The change never happens mid-sentence.
- Nothing stays on screen for less than 3 s.
- **Slide elements:** the illustration is on screen, complete, within about 1 s of the slide appearing (see "Short entrances" in Slides); only a build step that is the point of the slide waits, and then for a short beat, not for a distant word.
- **The screen never moves on before the line ends.** A scroll, an opening or a click that leads to the next point starts about 0.3 s after the last word of the current line. If it does not fit, lengthen the gap between the lines; never advance the action into the line.
- **Multi-step actions follow the words.** Each step lands on the word that names it: the filter panel opens on "under 200", the option is chosen on "oak". Time the steps from word timestamps inside each line (transcribe each per-line file). A popover stays open until the word that resolves it.
- **Realistic processing.** Search results or a recommendation load for a believable time (seconds), never instantly. Start it early enough, in the tail of the previous line, that the result is on screen when the narration describes it.
- **Scroll targets clear sticky headers.** A heading scrolled into view rests below the sticky header and any gradient or fade under it, never beneath.
- With a field filled in, a short pause before submitting.
- **Attachments** (photo, document) appear once, centered over the screen or screens, blurred and frozen. The image is the same one shown in the field and in the result.
- **Frozen under overlays.** While an overlay or preview covers the screen, the screens behind it are frozen. No action happens underneath: actions wait until it lifts, or happen before it appears.
- **Pointer:**
  - takes the shape the page would show under it: the hand over a clickable element, the I-beam over a text field, the arrow elsewhere (`cursor.js` reads the element's computed `cursor`);
  - glides, never jumps;
  - to point at something, rests near it, never on top of an element with a hover action;
  - paths go around such elements, and targets are chosen so that no tooltip or hover preview appears by accident (click the chevron, not the truncated text that shows a tooltip on hover);
  - on the phone, a touch dot;
  - rests fully inside the screen, clear of the edges (pointer radius plus 8 px), the rounded corners and the safe areas.
- No conspicuous focus ring, tooltip or hover state that is not part of the narration. A tooltip never shows while a popover is open.
- **On the phone, touch only.** No hover state ever shows: a tap presses (`:active`), nothing else. `record.mjs --mode phone` strips the prototype's `:hover` rules.
- **Reading beats.** On a screen dense with information (a product page, a confirmation with suggestions), the pointer passes over each piece the viewer should notice (the price, the delivery, each suggestion) and rests a beat on it, as someone reading would. Scroll the phone far enough to show it.
- **With `pair`, the two sides mirror each other.** Both make the same choices (the same product, the same answer) and end on the same action; neither does a step the other skips.

## Prototype capture rules

Non-negotiable for every video that shows a prototype. Use the scripts; do not improvise a capture pipeline. The phone rules (4, 5 and "On the phone, touch only" in Sync and pacing) apply when the layout includes the phone: `phone` or `pair`.

1. **Continuous video of the real interaction.** The prototype segments are screen video of the live prototype running: typing, clicks, scrolls, page transitions, loading states, all happening in real time. Never build them from screenshots or storyboard frames, and never as a slideshow or pan-and-zoom over stills. The storyboard's still frames are for review only.
2. **A visible pointer, injected into the page.** Scripted and headless browsers draw no cursor, and the capture draws none either, so the pointer must be part of the page: `scripts/cursor.js` injects a small arrow on desktop and a translucent touch dot on the phone. It glides on eased curves (never jumps) and plays a press animation on every click. Point near a target, never resting on an element with a hover action.
3. **Composition by layout.** The layout is `desktop` (default), `phone` or `pair`. The background, when there is one, is flat light (`#F2F3F5` by default). **No** extra container, card, border or drop shadow around the screens, and no device mockup beyond the phone frame, in any layout.

   | Layout | Frame | Record | Compose |
   |---|---|---|---|
   | `desktop` | the desktop take fills the frame, 1920x1080 or 2560x1440: no background margin, no rounded corners, no frame | `record.mjs --mode desktop --frame 1080` (or `1440`) | `compose.py --desktop`, which cuts at the marker the raw take starts with |
   | `phone` | the phone screen, 416x900 at 1080p or 555x1200 at 1440p, with its rounded corners and bezel, centered on the flat background | `record.mjs --mode phone` | `compose.py --phone` |
   | `pair` | desktop window and phone side by side, vertically centered, filling most of the frame with even margins; the phone has a rounded device frame | `run_pair.sh` | `compose.py --desktop --phone` |

   Exact proportions of `pair`:

   | Frame | Desktop window | Phone screen |
   |---|---|---|
   | 1920x1080 | 1336x835 at (50, 122) | 416x900 at (1440, 90) |
   | 2560x1440 | 1781x1113 at (67, 163) | 555x1200 at (1920, 120) |

   The phone slot has the aspect of a 390x844 CSS px screen, so the phone clip is scaled whole, never cropped or stretched. The phone screen's corner radius is 47 px at 1080p (63 at 1440p), the 44 px safe-area corner of the prototype. `scripts/compose.py` produces exactly this. [assets/reference-frame.png](assets/reference-frame.png) is the `pair` look, rendered from a neutral placeholder page: match it.
4. **The phone is a real phone width.** The phone take shows the prototype in an iframe of exactly 390x844 CSS px (configurable) inside a host page, so it lays out as on a real phone, not at the 500 px Chromium minimum window width. Only the iframe rect is captured. Scenarios drive the prototype through `ctx.app` (a frame locator on the phone), never through `page` (the host).
5. **Phone safe areas.** The composition rounds the phone screen's corners and draws a bezel, and real phones have a status area and a home indicator. On the phone, keep interactive elements and key content out of the rounded corners (44 px radius) and out of the top (47 px) and bottom (34 px) safe areas. The prototype should honor `env(safe-area-inset-top/bottom)` or the `--safe-area-inset-top` / `--safe-area-inset-bottom` custom properties that the host page sets. `scripts/record.mjs` logs a `SAFE-AREA` warning for every interactive element that touches those zones; fix the prototype (or the scenario) and record again.
6. **Stop if the environment cannot capture.** Run `scripts/check_env.sh` first (`--x11` for the x11 capture). If Node, Playwright with its Chromium or ffmpeg with libx264 is missing (and, for `--capture x11` only, Xvfb or x11grab), stop and tell the user exactly what is missing and how to install it. Never fall back to stills silently, and never deliver a slideshow as if it were a demo.
7. **The prototype's own tools never show.** A state panel, a debug or settings button, a native tooltip from the capture's own markup: hide them with `record.mjs --hide '<selectors>'`.
8. **Words never come before the screen** and the prototype never acts while an attachment preview is up (see Sync and pacing).
9. **The browser is headless Playwright Chromium.** The automated browser is always headless and always Playwright's test Chromium (`CHROME_PATH`, or Playwright's default), never an installed desktop Chrome. Capture is `--capture screencast` by default; `--capture x11` (Xvfb + headed Chromium + x11grab, Linux only) is the alternative for what must render in a real window. `record.mjs` checks the final pixel size and logs it.

| Script | Does |
|---|---|
| `scripts/check_env.sh` | verifies what the default headless capture needs (macOS or Linux, Node, Playwright and its Chromium, ffmpeg with libx264, Pillow); `--x11` adds Xvfb and x11grab; lists what is missing |
| `scripts/cursor.js` | injectable pointer overlay (arrow, or touch dot inside the phone iframe) and a Node API: glide, click, type, scroll |
| `scripts/record.mjs` | records one scenario as continuous video, headless by default (`--capture screencast`; `x11` on Linux), `--mode desktop` (`--frame 1080\|1440` for a full-screen take) or `phone` through a 390x844 iframe host page with safe-area insets and a safe-area check; verifies the final pixel size |
| `scripts/run_pair.sh` | records desktop and phone in parallel on the same clock, for `pair` |
| `scripts/compose.py` | cuts the clips at time zero and composes them for the layout: `pair` (both, side by side on the flat background), `desktop` alone (full frame) or `phone` alone (centered), at 1080p or 1440p |
| `scripts/phone_host.mjs` | shared helper of `record.mjs` and `capture_storyboard.mjs`: the phone host page and the init scripts (not run on its own) |
| `scripts/capture_storyboard.mjs` | builds the storyboard from the live prototype: one frame per line, one offline HTML, with the text check |
| `scripts/storyboard-example.mjs` | example storyboard scenario, with `assets/example-script.json` |
| `scripts/scenario-example.mjs` | cue-driven example scenario: open, glide, type, click, wait for load, scroll |
| `scripts/scenario-slide-example.mjs` | records an animated slide live |
| `scripts/teleprompter.py` | builds the teleprompter page from the script (`assets/teleprompter.html`): Pace and Voice modes, countdown, mirror |
| `scripts/transcribe.py` | word timestamps of the narration (faster-whisper) |
| `scripts/split_lines.py` | splits one continuous narration take into one file per script line and reports tight cuts, deviations, repeats, restarts and long silences inside a line |
| `scripts/check_contrast.py` | contrast ratio between two colors or two points of a rendered frame; fails below 3:1 |
| `scripts/cues.py` | turns word timestamps and named phrases into the cue list that drives a scenario |
| `scripts/treat_audio.sh` | light voice treatment and loudness normalization |
| `scripts/cut_audio.py` | cuts at energy minima with short fades; remaps timings |
| `scripts/render_slide_video.mjs` | renders an animated slide as video, frame by frame on the absolute video clock, in headless Playwright Chromium |

`assets/placeholder-store.html` is a neutral page to try the scripts on before touching the real prototype.

## What the prototype needs before capture

Fix these in the prototype, not in the edit:

- **A solid band under the phone's status area**, as an installed web app has, so content scrolls beneath it instead of under the clock and battery.
- **Visible in-between states.** Loading results, applying a filter, a suggestion being typed: each shows a brief, readable state (a progress line, dimmed results, a typing indicator). A screen that swaps instantly reads as a cut in the video.
- **Custom dropdowns and date pickers.** Headless capture does not render native `<select>` lists or date pickers; use custom ones, or record with `--capture x11` on Linux.

## Common mistakes

- **Stills instead of video:** screenshots strung together, with no transitions or loading states. Record the live interaction.
- **No cursor:** the pointer was never injected. Use `scripts/cursor.js`.
- **Phone at the wrong width:** the phone recorded as a 500 px window and downscaled. Use the iframe host that `record.mjs --mode phone` builds.
- **Content in the safe area:** a button under the status bar or in a rounded corner, cut by the phone frame. Heed the `SAFE-AREA` warnings.
- **Decorative frames:** a big box, card, border or drop shadow around the screens, or a device mockup; a margin, rounded corners or bezel around a lone desktop take. Flat background only, and only where the layout has one.
- **Cursor jumping:** teleporting between targets instead of gliding, or no press animation on clicks.
- **Resting on hover targets:** the pointer parked on an element that reveals actions, or a path that crosses truncated text and raises a tooltip, or a tooltip over an open popover.
- **Moving before the line ends:** the screen scrolls, opens or clicks into the next point while the current line is still being said.
- **Steps all on one beat:** a multi-step action done before its words, instead of each step on the word that names it.
- **Instant loading:** results that appear with no processing time, or that are still loading when the narration describes it.
- **Heading under the header:** a scroll target that rests beneath the sticky header or its fade.
- **Stale illustration:** a slide that still shows the interface as it was before a prototype change.
- **Technical names on screen:** a title or label with the internal name of the thing, or a title that only makes sense next to the previous slide.
- **Over time:** a script cut by deleting ideas that the screen already carried, instead of tightening the words.
- **Acting while the attachment preview is up:** the prototype must wait until it leaves.
- **Words before the screen:** the sentence names something that is not visible yet.
- **Arrow over a button:** the desktop pointer never turning into the hand over clickable elements.
- **Hover on the phone:** a hover highlight or a hovering pointer on a touch screen.
- **Tools on screen:** the prototype's state panel or debug button recorded with the product.
- **Skimming dense screens:** the pointer rushing past prices and details instead of reading them.
- **Illegible data marks:** a bar, line or scale step that disappears into the slide background (under 3:1), especially the light end of a scale.
- **Redrawn illustrations:** a slide drawing of the product that differs from the prototype in a detail (an extra circle, a centered button).
- **Two pointers:** a slide that shows a tap or click with a different cursor from the captures.
- **Actions under an overlay:** the prototype changing behind an attachment preview or other overlay.
- **Single-word last lines:** a line of slide text that ends with one word, in any build state.
- **Held-back illustrations:** a slide illustration built piece by piece to wait for distant words, instead of entering complete within about 1 s.
- **Narration left rough:** a false start, a restart with slightly different words or a long silence inside a line, left in the video because only a contact sheet of line starts was reviewed. Run `split_lines.py` and watch the video at 1x.
- **Mismatched sides (`pair`):** desktop picks one thing and the phone another, or one side does an extra step.
- **Narrating the click:** "in the list", "on the card", "I tap", "I click", over an action the screen already shows.
- **Mixed tenses:** "she will open the cart" beside "she opens", or the stage ("we could", "this would") in the verb instead of once in the framing.
- **Presenter and character mixed:** "I add it to my cart" inside the story, or "she" in the framing.
- **Script never read aloud:** sentences that read well on the page and that nobody would say.
- **Headed or desktop browser:** automation run in a visible window or in the installed Chrome instead of headless Playwright Chromium.
- **Silent fallback:** capture tooling missing and the video built from stills anyway. Stop and report instead.

## Watch before handing off

Before handing off, review the full video at 1x, with sound, from start to end, and again as a frame every second (a contact sheet of line starts misses what happens between them). Work through the checklist in [references/review-checklist.md](references/review-checklist.md): contrast, fidelity to the prototype, pointer and touch, overlays, text wrapping, sync, layout, narration and loudness. Fix at the root (the slide, the prototype, the take), then review again.

## Working mode

- **Project guidelines as the fixed reference:**
  - read them before every round and include them in the instructions of whoever executes;
  - update them on every new direction;
  - record the rule, not the reasoning behind it.
- **Screenshots** of what is ready, so the requester validates with their own eyes.
- **Questions** with full context and a recommendation. For visual decisions, an experiment with the options side by side.
- **Automatic meeting transcripts** do not attribute speakers reliably. Do not attribute points to people based on them.
