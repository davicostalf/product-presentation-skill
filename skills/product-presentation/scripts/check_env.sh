#!/usr/bin/env bash
# check_env.sh - verify the machine can do REAL screen capture of a prototype.
#
# Default (headless screencast, what record.mjs does by default): macOS or Linux, CPUs and RAM (warns
# below 4 CPUs / 8 GB), Node 18+, Playwright and a Chromium binary (CHROME_PATH or Playwright's own),
# ffmpeg with libx264, Python 3 with Pillow (compose.py), numpy and faster-whisper (optional, audio).
# --x11: additionally the x11 capture mode (record.mjs --capture x11): Linux, Xvfb (virtual display) and
# ffmpeg with x11grab.
# Exits 0 when everything needed for capture is present, 1 otherwise, and prints what is missing.
# Windows and other systems are not supported: run the pipeline on macOS or Linux.
#
# If this fails, STOP and tell the user what is missing. Do not fall back to screenshots: the prototype
# segments are continuous screen video, never stills.
#
# Usage: bash check_env.sh [--x11]
# Dependencies: bash, coreutils.

x11=0
for a in "$@"; do
  case "$a" in
    --x11) x11=1 ;;
    -h|--help) sed -n '2,17p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
    *) echo "check_env.sh: unknown option $a (use --x11)"; exit 2 ;;
  esac
done

missing=0
ok()   { printf '  ok       %s\n' "$1"; }
miss() { printf '  MISSING  %s\n           fix: %s\n' "$1" "$2"; missing=1; }
warn() { printf '  optional %s\n           %s\n' "$1" "$2"; }

echo "Machine"
os=$(uname -s)
case "$os" in
  Linux)
    cpus=$(nproc 2>/dev/null || echo 0)
    mem_gb=$(awk '/MemTotal/{printf "%d", $2/1048576}' /proc/meminfo 2>/dev/null || echo 0)
    ;;
  Darwin)
    cpus=$(sysctl -n hw.ncpu 2>/dev/null || echo 0)
    mem_gb=$(( $(sysctl -n hw.memsize 2>/dev/null || echo 0) / 1073741824 ))
    ;;
  *)
    miss "macOS or Linux ($os found)" "run the recorded pipeline on macOS or Linux (a remote Claude Code session or a Linux container works); this system is not supported"
    cpus=""
    ;;
esac
if [ -n "${cpus:-}" ]; then
  ok "$os"
  [ "$cpus" -ge 4 ] && ok "$cpus CPUs" || warn "$cpus CPUs" "4+ recommended; record desktop and phone one after the other"
  [ "$mem_gb" -ge 8 ] && ok "${mem_gb} GB RAM" || warn "${mem_gb} GB RAM" "8+ GB recommended; use a small transcription model"
fi

echo "Capture requirements"
if [ "$x11" -eq 1 ]; then
  [ "$os" = "Linux" ] && ok "Linux (x11 capture)" || miss "Linux for --capture x11 ($os found)" "use the default screencast capture, or run the x11 capture on Linux"
  command -v Xvfb >/dev/null && ok "Xvfb" || miss "Xvfb (virtual display)" "apt-get install -y xvfb"
fi

if command -v ffmpeg >/dev/null; then
  ok "ffmpeg"
  ffmpeg -hide_banner -encoders 2>/dev/null | grep -q libx264 && ok "ffmpeg libx264" || miss "ffmpeg libx264 encoder" "install an ffmpeg build with libx264 (macOS: brew install ffmpeg; Linux: apt-get install -y ffmpeg)"
  if [ "$x11" -eq 1 ]; then
    ffmpeg -hide_banner -devices 2>/dev/null | grep -q x11grab && ok "ffmpeg x11grab" || miss "ffmpeg x11grab device" "install an ffmpeg build with x11grab (apt-get install -y ffmpeg)"
  fi
else
  miss "ffmpeg" "macOS: brew install ffmpeg; Linux: apt-get install -y ffmpeg"
fi

if command -v node >/dev/null; then
  major=$(node -p 'process.versions.node.split(".")[0]')
  [ "$major" -ge 18 ] && ok "node $(node -v)" || miss "Node 18+ (found $(node -v))" "install a current Node.js"
  pw=$(node -e "
    const {execSync}=require('child_process');
    let p;try{p=require('playwright')}catch(e){try{p=require('playwright-core')}catch(e2){
      try{p=require(require('path').join(execSync('npm root -g').toString().trim(),'playwright'))}catch(e3){}}}
    if(!p){console.log('NOPW');process.exit(0)}
    const c=process.env.CHROME_PATH||p.chromium.executablePath();
    console.log(require('fs').existsSync(c)?'OK '+c:'NOCHROME '+c);" 2>/dev/null)
  case "$pw" in
    OK*)       ok "playwright + Chromium (${pw#OK })" ;;
    NOCHROME*) miss "Chromium binary (${pw#NOCHROME })" "npx playwright install chromium   (or set CHROME_PATH)" ;;
    *)         miss "playwright (Node package)" "npm install playwright && npx playwright install chromium" ;;
  esac
else
  miss "node" "install Node.js 18+"
fi

echo "Composition and audio"
if command -v python3 >/dev/null; then
  ok "python3 $(python3 -V 2>&1 | cut -d' ' -f2)"
  python3 -c "import PIL" 2>/dev/null && ok "Pillow (compose.py)" || miss "Pillow (compose.py)" "pip install pillow"
  python3 -c "import numpy" 2>/dev/null && ok "numpy (cut_audio.py)" || warn "numpy (cut_audio.py)" "pip install numpy"
  python3 -c "import faster_whisper" 2>/dev/null && ok "faster-whisper (transcribe.py)" || warn "faster-whisper (transcribe.py)" "pip install faster-whisper, or bring your own word-timestamp JSON"
else
  miss "python3" "install Python 3.9+"
fi

echo
if [ "$missing" -eq 0 ]; then echo "READY: real capture is possible$([ "$x11" -eq 1 ] && echo ' (x11 mode)')."; exit 0; fi
echo "NOT READY: the items above are missing. Tell the user. Do NOT substitute screenshots for video."
exit 1
