# MatchFlight hero

The exploded recorder is an illustration, not a playback of live evidence. A correction sweeps across three linked glass layers, one per retracted output in the sample. The orange falcon on the lid uses the alpha mask of `brand/v2/matchflight.svg`. No external models or fonts are needed.

## Regenerate

Run `art/landing/render.sh` from the repository root. This is **offline artwork tooling only**; serving and viewing the checked-in files needs neither CUDA nor FFmpeg. Rendering requires an NVIDIA GPU, a compatible CUDA toolkit (`nvcc` with `-arch=native` and C++17), Bash, `rsvg-convert`, and FFmpeg with `libwebp` and `libvpx-vp9`. The script writes both `public/assets/landing/hero.webp` and `public/assets/landing/hero.webm` only after a successful encode.

- Edit `assemble()` in `recorder.cu` for parts, orbit and plate spacing, `body()` for the housing and badge, and `studio()`, `signal()` and `conduit()` for lighting and timing. `trace()` follows reflection, refraction and shadow rays; `scatter()` adds lens bloom.
- The renderer reads a 1024 × 1024 grayscale alpha mask from stdin and writes raw RGB24 to stdout. Its arguments are `width firstFrame frameCount samplesPerAxis`. The 4:3 production render uses 1440 × 1080, 4 × 4 samples per pixel, and frames 0–239 at 30 fps. Frame 240 equals frame 0 and is deliberately omitted. The WebP comes from the same first frame as the silent eight-second VP9 loop.
- When changing duration, keep `loop` and the frame count in `render.sh` in sync. Check both files with `ffmpeg -v error -xerror -i FILE -f null -` and `ffprobe -v error -count_frames -show_streams FILE`. Target under 500 KB for the poster and 4 MB for the video. Keep the full 4:3 frame on `#080a0c` without cropping the highlights.

## Replay relays

Run `art/landing/render-relays.sh` with the same tools to rebuild `public/assets/landing/relays.webp`. `relays.cu` ray marches an orthographic, machined glass-and-metal relay using the falcon inlay and the four masks in `relay-symbols.svg`. The 4 × 2 transparent atlas has 512 × 448 cells: recorder, goal, alert, note, digest, then the three retracted agent outputs. The browser draws the signal paths and times the retraction wave from the validated replay, not a looping video. The expanded dependency list retains the full source, internal receipt and agent edges.
