// storyboard-example.mjs - storyboard scenario for capture_storyboard.mjs, on the placeholder store page.
//
// One frame() call per spoken line (or part of a line), in order. Each call brings the page to the state that
// frame shows; the shot is taken when it returns. The state carries over, so this is the same journey as a
// recording: type, press Search, wait, scroll.
//
// Run it (from the skill folder; the script is assets/example-script.json):
//   S=skills/product-presentation
//   node $S/scripts/capture_storyboard.mjs --script $S/assets/example-script.json \
//        --scenario $S/scripts/storyboard-example.mjs --url file://$PWD/$S/assets/placeholder-store.html \
//        --out storyboard.html --layout pair --clock
//   (--layout desktop | phone | pair; --frame 1080 for a 1920x1080 desktop; --clock is needed by hold() below)
//
// Patterns shown here, the ones every storyboard needs:
//   - Hold a transient state with the clock. The "Searching..." skeleton lives 1.2 s (a setTimeout in the page),
//     too short to shoot reliably. With --clock, ctx.hold(ms) freezes the page's time `ms` after the click, so the
//     skeleton stays up for the shot. ctx.release() lets time flow again; the results then arrive on their own.
//     Hold right after the action, not before it.
//   - Wait for the page, never for time: after release(), wait for the element that proves the state (#results.in).
//   - Scroll with ctx.scrollTo(locator): instant, and the element rests below the sticky header. If a header
//     collapses on scroll, pin it with --css 'header{position:sticky!important;transform:none!important}'.
//   - Hide the prototype's own tools with --hide '<selectors>' (this page has none).
//   - Locate through ctx.app (Page on desktop, iframe locator on the phone); ctx.mode says which pass this is.
//   - Several frames of one line: the script's "parts". The first part's frame() runs for the first image,
//     the second part's for the next one: info.part tells which.
//
// Contract: export setup(ctx) (optional) and frame(ctx, info); see the header of capture_storyboard.mjs.
// Dependencies: none beyond capture_storyboard.mjs.

export async function setup({ app, open, url }) {
  await open(url);
  await app.locator('input[type=search]').waitFor();
}

export async function frame(ctx, info) {
  const { app } = ctx;
  const field = app.locator('input[type=search]');
  const key = `${info.section}:${info.line}:${info.part}`;

  switch (key) {
    case 'intro:0:0':                     // the home page, as it opens
    case 'intro:0:1':                     // second part of the line: the same screen, nothing to change
      break;

    case 'intro:1:0':                     // the field with the words typed
      await field.click();
      await field.fill('wooden desk chair');
      break;

    case 'search:0:0': {                  // the skeleton: press Search, then freeze the page's time
      await app.getByRole('button', { name: 'Search' }).click();
      await ctx.hold(400);                // 400 ms of fake time after the click: the 1.2 s timer has not fired
      await app.locator('#loading').waitFor({ state: 'visible' });
      break;
    }

    case 'search:1:0':                    // let time flow: the timer fires and the results come in
      await ctx.release();
      await app.locator('#results.in').waitFor();
      break;

    case 'search:2:0':                    // scroll so the second row of results rests under the header
      await ctx.scrollTo(app.locator('#resgrid .card').nth(4), { offset: 24 });
      break;

    default:
      throw new Error('no state defined for frame ' + key);
  }
}
