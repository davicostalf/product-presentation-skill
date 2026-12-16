#!/usr/bin/env bash
# run_pair.sh - record the desktop and the phone take of ONE scenario in parallel.
#
# Two browsers and two capture pipelines, started together so both clips share the same scenario clock.
# Each clip starts with a red marker that compose.py uses to cut both at exactly scenario time 0.
#
# Usage:
#   bash run_pair.sh SCENARIO.mjs URL OUTDIR [CUES.json] [extra record.mjs options]
#   bash run_pair.sh scenario.mjs http://localhost:3000/ out cues.json
#   bash run_pair.sh scenario.mjs http://localhost:3000/ out cues.json --capture x11
# Produces OUTDIR/desktop.mkv, OUTDIR/phone.mkv (+ .json event logs and .log outputs).
# The phone take is the prototype in a 390x844 iframe inside a host page (see record.mjs): scenarios
# locate elements through ctx.app and open the page with ctx.open(url).
#
# Capture mode: the default is --capture screencast (headless Chromium, macOS and Linux, no display, so no
# display numbers or ports are involved). --capture x11 (Linux only) uses two Xvfb displays (:90 and :91) and
# two remote-debugging ports (9390, 9391), the record.mjs defaults; do not override --display/--port for one.
# Every extra option is passed to BOTH takes (--capture, --scale, --hide, --fps, --crf, --lead, --hold, ...),
# except --frame N, which is desktop only and is kept off the phone take.
#
# The scenario receives ctx.mode ('desktop' or 'phone') and branches where the two UIs differ.
# Dependencies: bash, node + record.mjs and its dependencies (see check_env.sh).

set -u
if [ $# -lt 3 ]; then sed -n "2,22p" "$0" | sed 's/^# \{0,1\}//'; exit 2; fi
here="$(cd "$(dirname "$0")" && pwd)"
scenario="$1"; url="$2"; outdir="$3"; shift 3
cues=()
if [ $# -gt 0 ] && [ "${1#--}" = "$1" ]; then cues=(--cues "$1"); shift; fi
mkdir -p "$outdir"

desktop_opts=("$@")
# the phone take gets every option except --frame VALUE (desktop only)
phone_opts=()
while [ $# -gt 0 ]; do
  if [ "$1" = "--frame" ]; then shift; [ $# -gt 0 ] && shift; continue; fi
  phone_opts+=("$1"); shift
done

node "$here/record.mjs" --scenario "$scenario" --url "$url" --mode desktop --out "$outdir/desktop.mkv" ${cues[@]+"${cues[@]}"} ${desktop_opts[@]+"${desktop_opts[@]}"} > "$outdir/desktop.log" 2>&1 &
pd=$!
node "$here/record.mjs" --scenario "$scenario" --url "$url" --mode phone --out "$outdir/phone.mkv" ${cues[@]+"${cues[@]}"} ${phone_opts[@]+"${phone_opts[@]}"} > "$outdir/phone.log" 2>&1 &
pp=$!

rc=0
wait $pd || { echo "desktop recording failed, see $outdir/desktop.log" >&2; rc=1; }
wait $pp || { echo "phone recording failed, see $outdir/phone.log" >&2; rc=1; }
[ $rc -eq 0 ] && echo "ok: $outdir/desktop.mkv $outdir/phone.mkv"
exit $rc
