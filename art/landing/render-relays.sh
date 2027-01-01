#!/usr/bin/env bash
# Eight transparent machined relay faces for the browser's interactive replay.
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d "${TMPDIR:-/tmp}/matchflight-relays.XXXXXXXX")
trap 'rm -rf "$tmp"' EXIT
nvcc -std=c++17 -arch=native -O3 --use_fast_math art/landing/relays.cu -o "$tmp/relays"
for mask in brand/v2/matchflight.svg art/landing/relay-symbols.svg; do
  rsvg-convert -h 1024 "$mask" | ffmpeg -v error -i pipe:0 -vf alphaextract -pix_fmt gray -f rawvideo pipe:1
done | "$tmp/relays" | ffmpeg -v error -f rawvideo -pixel_format rgba -video_size 2048x896 -i pipe:0 \
  -frames:v 1 -c:v libwebp -quality 94 -compression_level 6 "$tmp/relays.webp"
mv "$tmp/relays.webp" public/assets/landing/relays.webp
