#!/usr/bin/env python3
"""compose.py - compose the desktop clip and the phone clip: side by side, or either one alone.

Three outputs, chosen by which inputs you pass:
  --desktop and --phone   PAIR: both on a flat background, side by side (the composition below)
  --desktop only          DESKTOP ALONE: the desktop take as the whole frame
  --phone only            PHONE ALONE: the phone screen centered on the flat background

PAIR. The composition is fixed on purpose. Flat light background (#F2F3F5 by default), the desktop
window on the left and the phone on the right, vertically centered, together filling most of
the frame. The desktop has slightly rounded corners, the phone a rounded device frame (a thin
dark bezel). NOTHING else: no card, panel, border or drop shadow around the screens, no laptop
or other device mockup.

Layout (pixels, 16:9 frame; every number scales with the frame height):

                    1920x1080 (1080p)     2560x1440 (1440p)
    desktop window  1336x835 at (50,122)  1781x1113 at (67,163)    corner radius 12 / 16
    phone screen     416x900 at (1440,90)  555x1200 at (1920,120)  corner radius 47 / 63
    phone bezel      6 px outside the screen (8 px at 1440p)
    gap between      54 px (72 px)         vertical centers: both at 540 (720)

The phone slot has the aspect of the 390x844 CSS px screen record.mjs captures (0.4621; 416x900
is 0.4622, 555x1200 is 0.4625): the clip is scaled to the slot as a whole, not cropped, so the
edges of the prototype stay visible. One phone CSS px is 1.067 slot px at 1080p (1.423 at 1440p),
so the 44 px corner radius of the prototype's safe area becomes the 47 (63) px mask below.

DESKTOP ALONE. The take fills the whole frame (1920x1080, or 2560x1440 with --height 1440): no
background margin, no rounded corners, no bezel. The input must be 16:9 (within 1%), i.e. recorded
with `record.mjs --frame 1080|1440` (or --width/--height of a 16:9 size); otherwise compose.py stops and
says so. It is cut at the marker, trimmed of the strip when the capture has one, and scaled with
lanczos to the frame (a 1080p or 1440p take is not resampled at all when its size already matches).

PHONE ALONE. The phone screen at the same size as in the pair (416x900 at 1080p, 555x1200 at 1440p),
with the same corner radius and bezel, centered horizontally and vertically on the flat background.

Inputs are the raw recordings from record.mjs (desktop: any size in a pair, 16:9 alone; phone: the exact
iframe rect, 780x1688 at scale 2). Each clip is cut at scenario time 0 (found from the red marker
record.mjs shows before the scenario starts) so the two stay in sync. The 2 px strip: Chromium leaves a
2 px strip at the right/bottom edge of an x11 capture and none in a headless screencast, so the desktop
clip is trimmed by 2 px only when it has one. How it is decided (override with --trim N): the
<clip>.json that record.mjs writes next to the clip says which capture made it (x11: 2, screencast: 0);
without that file, a pair keeps trimming 2 px as before, and a desktop alone trims 2 px only when the
input is not exactly 16:9 (a clip of exactly 1920x1080 or 2560x1440 has no strip). Then the clip is
scaled with lanczos and masked (pair); the phone clip needs no trim and is scaled to the slot as is.
Audio is not handled here; add it when assembling.

Usage:
  python3 compose.py --desktop desktop.mkv --phone phone.mkv --out demo.mp4 [--height 1080]   # pair
  python3 compose.py --desktop desktop.mkv --out demo.mp4 [--height 1080]                      # desktop alone
  python3 compose.py --phone phone.mkv --out demo.mp4 [--height 1080]                          # phone alone
  python3 compose.py ... --still 3.5 frame.png        # also save the composite frame at 3.5 s
Options:
  --height {1080,1440}   frame height (default 1080; 1440 gives 2560x1440; any multiple of 9 works)
  --bg HEX               background color (default F2F3F5); not used by a desktop alone
  --bezel N              phone bezel thickness at 1080p, 0 = none (default 6)
  --trim N               px cut from the right/bottom of the desktop clip (default: automatic, see above)
  --start S              start S seconds after scenario time 0 (default 0)
  --duration S           length in seconds (default: as long as the clips allow)
  --no-marker            clips have no red marker: start at 0
  --crf N / --preset P   x264 settings (default 14 / veryfast for reviews; the final export is --crf 16 --preset slow)
  --still T OUT.png      write the composite frame at time T (seconds) to OUT.png

Dependencies: Python 3.9+, Pillow (pip install pillow), ffmpeg + ffprobe.
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile

from PIL import Image, ImageDraw

REF_H = 1080
DESK = (50, 122, 1336, 835)    # x, y, w, h at 1080p
PHONE = (1440, 90, 416, 900)    # 390x844 CSS px screen: 0.4621 vs 0.4622
R_DESK, R_PHONE = 12, 47        # phone radius = 44 CSS px safe-area corner * 416/390
FPS = 30
TRIM = 2                        # px cut from right/bottom of the raw DESKTOP capture (none for the phone)
PHONE_ASPECT = 390 / 844


def die(msg, code=2):
    print("compose.py: " + msg, file=sys.stderr)
    sys.exit(code)


def need(tool):
    if not shutil.which(tool):
        die(f"{tool} not found. Install ffmpeg (apt-get install -y ffmpeg).", 3)


def probe_duration(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", path],
                       capture_output=True, text=True)
    if r.returncode:
        die(f"cannot read {path}: {r.stderr.strip()[-300:]}")
    return float(json.loads(r.stdout)["format"]["duration"])


def marker_end(path):
    """Seconds (30 fps grid) of the first non-red frame after the red marker; None if no marker."""
    p = subprocess.run(["ffmpeg", "-loglevel", "error", "-t", "20", "-i", path, "-vf", f"fps={FPS},scale=4:4",
                        "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True)
    b = p.stdout
    seen = False
    for i in range(len(b) // 48):
        r, g, bl = b[i * 48], b[i * 48 + 1], b[i * 48 + 2]
        if r > 200 and g < 60 and bl < 60:
            seen = True
        elif seen:
            return i / FPS
    return None


def probe_size(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                        "-of", "json", path], capture_output=True, text=True)
    if r.returncode:
        die(f"cannot read {path}: {r.stderr.strip()[-300:]}")
    st = json.loads(r.stdout)["streams"][0]
    return st["width"], st["height"]


def rounded_mask(path, w, h, r):
    ss = 4  # supersample for smooth corners
    im = Image.new("L", (w * ss, h * ss), 0)
    ImageDraw.Draw(im).rounded_rectangle((0, 0, w * ss - 1, h * ss - 1), radius=r * ss, fill=255)
    im.resize((w, h), Image.LANCZOS).save(path)


def bezel_image(path, w, h, r, color):
    ss = 4
    im = Image.new("RGBA", (w * ss, h * ss), (0, 0, 0, 0))
    ImageDraw.Draw(im).rounded_rectangle((0, 0, w * ss - 1, h * ss - 1), radius=r * ss, fill=color)
    im.resize((w, h), Image.LANCZOS).save(path)


def layout(height):
    s = height / REF_H
    sc = lambda t: tuple(int(round(v * s)) for v in t)
    return sc(DESK), sc(PHONE), int(round(R_DESK * s)), int(round(R_PHONE * s)), s


def sidecar_capture(path):
    """'x11' / 'screencast' from the <clip>.json record.mjs writes next to the clip; None if there is none."""
    try:
        with open(os.path.splitext(path)[0] + ".json", encoding="utf-8") as f:
            return json.load(f).get("capture")
    except (OSError, ValueError):
        return None


def desktop_trim(path, size, pair, forced):
    """px to cut from the right/bottom of the desktop clip (see the docstring)."""
    if forced is not None:
        return forced
    cap = sidecar_capture(path)
    if cap == "screencast":
        return 0
    if cap == "x11":
        return TRIM
    if pair:
        return TRIM
    return 0 if size[0] * 9 == size[1] * 16 else TRIM


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--desktop")
    ap.add_argument("--phone")
    ap.add_argument("--out", required=True)
    ap.add_argument("--height", type=int, default=1080)
    ap.add_argument("--bg", default="F2F3F5")
    ap.add_argument("--bezel", type=float, default=6)
    ap.add_argument("--trim", type=int, default=None)
    ap.add_argument("--start", type=float, default=0.0)
    ap.add_argument("--duration", type=float, default=None)
    ap.add_argument("--no-marker", action="store_true")
    ap.add_argument("--crf", default="14")
    ap.add_argument("--preset", default="veryfast")
    ap.add_argument("--still", nargs=2, metavar=("T", "OUT"))
    a = ap.parse_args()

    need("ffmpeg"); need("ffprobe")
    if not (a.desktop or a.phone):
        die("pass --desktop, --phone or both")
    for f in (a.desktop, a.phone):
        if f and not os.path.exists(f):
            die(f"input not found: {f}")
    if a.height % 9:
        die("--height must be a multiple of 9 so the frame is exactly 16:9")
    H = a.height
    W = H * 16 // 9
    pair = bool(a.desktop and a.phone)
    (dx, dy, dw, dh), (px, py, pw, ph), rd, rp, s = layout(H)
    bz = int(round(a.bezel * s))
    bg = a.bg.lstrip("#")
    if a.phone and not a.desktop:   # phone alone: centered on the frame, same size as in the pair
        px, py = (W - pw) // 2, (H - ph) // 2

    inputs = [f for f in (a.desktop, a.phone) if f]
    t0 = {}
    for name, f in (("desktop", a.desktop), ("phone", a.phone)):
        if not f:
            continue
        if a.no_marker:
            t0[name] = 0.0
        else:
            t = marker_end(f)
            if t is None:
                die(f"no red start marker found in the {name} clip. Record with record.mjs, or pass --no-marker.")
            t0[name] = t
        t0[name] += a.start

    trim = 0
    if a.desktop:
        size = probe_size(a.desktop)
        trim = desktop_trim(a.desktop, size, pair, a.trim)
        if not pair:
            cw_, ch_ = size[0] - trim, size[1] - trim
            if abs(cw_ / ch_ - 16 / 9) / (16 / 9) > 0.01:
                die(f"the desktop clip is {size[0]}x{size[1]}, not 16:9: a desktop alone fills the whole frame. "
                    "Record it with: node record.mjs --mode desktop --frame 1080 (or --frame 1440).")
    if a.phone:
        cw, ch = probe_size(a.phone)
        if abs(cw / ch - PHONE_ASPECT) / PHONE_ASPECT > 0.01:
            print(f"compose.py: warning: phone clip is {cw}x{ch} (aspect {cw / ch:.4f}), not 390:844 ({PHONE_ASPECT:.4f}); "
                  "it will be stretched. Record it with record.mjs --mode phone (default --device 390x844).", file=sys.stderr)
    room = min(probe_duration(f) - t0[n] for n, f in (("desktop", a.desktop), ("phone", a.phone)) if f)
    if room <= 0.1:
        die("clips are shorter than the requested start")
    dur = min(a.duration, room) if a.duration else room

    tmp = tempfile.mkdtemp(prefix="compose-")
    try:
        def head(i, t):
            return f"[{i}:v]trim=start={t:.4f}:duration={dur + 1:.4f},setpts=PTS-STARTPTS,fps={FPS},"

        def desk_clip(i, w, h):   # pair: scaled over the slot and cropped to it, ready for the rounded mask
            c = f"crop=iw-{trim}:ih-{trim}:0:0," if trim else ""
            return (head(i, t0["desktop"]) + c + f"scale={w + 4}:{h + 4}:force_original_aspect_ratio=increase:flags=lanczos,"
                    f"crop={w}:{h}:exact=1,format=yuva420p")

        def phone_clip(i):   # the clip IS the screen; scale it whole, never crop an edge off
            return head(i, t0["phone"]) + f"scale={pw}:{ph}:flags=lanczos,format=yuva420p"

        loop = ["-loop", "1", "-framerate", str(FPS)]
        base = ["ffmpeg", "-loglevel", "error", "-y"]
        tail = ["-map", "[o]", "-t", f"{dur:.3f}", "-r", str(FPS), "-c:v", "libx264", "-preset", a.preset, "-crf", a.crf,
                "-pix_fmt", "yuv420p", "-an", a.out]
        if a.desktop and not a.phone:
            # desktop alone: the whole frame, no margin, no corners, no bezel
            c = f"crop=iw-{trim}:ih-{trim}:0:0," if trim else ""
            fc = head(0, t0["desktop"]) + c + f"scale={W}:{H}:flags=lanczos,format=yuv420p[o]"
            cmd = base + ["-i", a.desktop, "-filter_complex", fc] + tail
            what = f"desktop alone {W}x{H}, trim {trim} px"
        else:
            md, mp, bzp = (os.path.join(tmp, n) for n in ("md.png", "mp.png", "bz.png"))
            rounded_mask(mp, pw, ph, rp)
            if bz:
                bezel_image(bzp, pw + 2 * bz, ph + 2 * bz, rp + bz, (22, 23, 26, 255))
            cmd = base + ["-f", "lavfi", "-i", f"color=c=0x{bg}:s={W}x{H}:r={FPS}"]          # 0 flat background
            fc, last, n = [], "[0:v]", 1
            if pair:
                rounded_mask(md, dw, dh, rd)
                cmd += ["-i", a.desktop, "-i", a.phone, *loop, "-i", md, *loop, "-i", mp]       # 1 desktop, 2 phone, 3 mask d, 4 mask p
                fc += [desk_clip(1, dw, dh) + "[dc]", phone_clip(2) + "[pc]", "[3:v]format=gray[md]", "[4:v]format=gray[mp]",
                       "[dc][md]alphamerge[dk]", "[pc][mp]alphamerge[ph]", f"[0:v][dk]overlay={dx}:{dy}:format=auto[a]"]
                last, n = "[a]", 5
            else:
                cmd += ["-i", a.phone, *loop, "-i", mp]                                          # 1 phone, 2 mask p
                fc += [phone_clip(1) + "[pc]", "[2:v]format=gray[mp]", "[pc][mp]alphamerge[ph]"]
                n = 3
            if bz:
                cmd += [*loop, "-i", bzp]
                fc += [f"{last}[{n}:v]overlay={px - bz}:{py - bz}:format=auto[b]", f"[b][ph]overlay={px}:{py}:format=auto,format=yuv420p[o]"]
            else:
                fc += [f"{last}[ph]overlay={px}:{py}:format=auto,format=yuv420p[o]"]
            cmd += ["-filter_complex", ";".join(fc)] + tail
            what = (f"desktop {dw}x{dh}@({dx},{dy}), phone {pw}x{ph}@({px},{py})" if pair
                    else f"phone alone {pw}x{ph}@({px},{py})")
        r = subprocess.run(cmd, capture_output=True, text=True)
        if r.returncode:
            die("ffmpeg failed:\n" + r.stderr[-1500:], 1)
        print(f"composed {a.out}: {W}x{H}, {dur:.2f}s, {what}")
        if a.still:
            t, outpng = float(a.still[0]), a.still[1]
            r = subprocess.run(["ffmpeg", "-loglevel", "error", "-y", "-ss", f"{t:.3f}", "-i", a.out, "-frames:v", "1", outpng],
                               capture_output=True, text=True)
            if r.returncode:
                die("could not extract still:\n" + r.stderr[-800:], 1)
            print("still", outpng)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    main()
