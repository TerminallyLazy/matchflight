#!/usr/bin/env bash
# Build both public media files from the same, non-duplicated loop frames.
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/matchflight-art.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT

nvcc -std=c++17 -arch=native -O3 --use_fast_math art/landing/recorder.cu -o "$tmp/recorder"
rsvg-convert -w 1024 brand/v2/matchflight.svg | ffmpeg -hide_banner -loglevel error \
  -i pipe:0 -vf alphaextract -pix_fmt gray -f rawvideo "$tmp/badge.raw"
"$tmp/recorder" 1440 0 240 4 < "$tmp/badge.raw" | ffmpeg -hide_banner -loglevel error \
  -f rawvideo -pixel_format rgb24 -video_size 1440x1080 -framerate 30 -i pipe:0 \
  -map 0:v -frames:v 1 -c:v libwebp -pix_fmt bgra -quality 92 "$tmp/hero.webp" \
  -map 0:v -c:v libvpx-vp9 -row-mt 1 -tile-columns 2 -threads 8 -cpu-used 2 \
  -vf 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p' \
  -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -b:v 0 -crf 31 -g 240 "$tmp/hero.webm"

mkdir -p public/assets/landing
mv "$tmp/hero.webp" "$tmp/hero.webm" public/assets/landing/
