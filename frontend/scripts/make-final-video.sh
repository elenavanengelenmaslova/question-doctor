#!/usr/bin/env bash
# Converts the recorded live walkthrough (Playwright WebM) into a YouTube-ready MP4 (H.264, 1080p,
# faststart) and a contact sheet (one frame every 6 s) for a quick visual secret check.
set -euo pipefail
cd "$(dirname "$0")/../artifacts/demos"
ffmpeg -y -loglevel error -i final-walkthrough.webm -c:v libx264 -pix_fmt yuv420p -preset medium -crf 20 \
  -movflags +faststart -r 30 final-walkthrough.mp4
ffmpeg -y -loglevel error -i final-walkthrough.mp4 -vf "fps=1/6,scale=480:-1,tile=4x4" -frames:v 1 contact-sheet.png
ffprobe -v error -show_entries format=duration -of csv=p=0 final-walkthrough.mp4 | awk '{printf "final-walkthrough.mp4: %.0f s\n", $1}'
echo "Review contact-sheet.png for credentials, account ids, ARNs or hostnames before upload."
