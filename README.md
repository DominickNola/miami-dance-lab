# Miami Dance Lab

Standalone browser & iPad-ready **video-to-dance pose extractor and beat-loop sampler** for the [Miami Night Out](https://github.com/DominickNola/miami-night-out) neon stick-figure crew.

**Live GitHub Pages Preview:** https://dominicknola.github.io/miami-dance-lab/

## What It Does
- **Drop any `.mp4` / `.mov` dance clip** (or tap **LOAD VIDEO** from iPad Photos/Files) — MediaPipe `PoseLandmarker` tracks the dancer automatically in your browser.
- **Live Camera Test (`LIVE CAM`)** — Prop your iPad up, step back, watch the 3-dancer Miami crew mirror you in real time, and tap **`● REC LOOP`** to capture a 2, 4, or 8-bar move.
- **DJ-Style Beat-Loop Trimming** — Drag the gold `IN` / `OUT` handles on the waveform, pick `2 BARS | 4 BARS | 8 BARS`, and dial in **Smoothing**, **Energy**, **Looseness**, **Floor Lock**, and **Mirror**.
- **Built-in Demo Loops** — Opens ready to play (`HOUSE SHUFFLE`, `SALSA SPIN`, `HIP-HOP BOUNCE`) so you can test the iPad stage preview right away.
- **Export `.json`** — Outputs a compact (~20 KB), beat-quantized `mno-dance-1.0` JSON file ready to load into `dancers.js` in Miami Night Out (supports Download, Copy, and iPad Share Sheet).

## Testing on iPad
1. Open **https://dominicknola.github.io/miami-dance-lab/** in Safari on your iPad (landscape gives the full split studio view; portrait stacks cleanly).
2. Try the built-in presets (`HOUSE SHUFFLE`, `SALSA SPIN`, `HIP-HOP BOUNCE`) and drag the gold `IN` / `OUT` handles and studio sliders.
3. Tap **LOAD VIDEO** to pick a short dance clip from Photos/Files, drag the `IN`/`OUT` brackets around a 4-bar phrase, and tap **SCAN LOOP**.
4. Or tap **LIVE CAM**, allow camera access, step back so your full body is in view, and tap **`● REC LOOP`**.
5. Tap **EXPORT .JSON** to download, copy, or AirDrop/save via the iPad Share Sheet.

## Exported JSON Schema (`mno-dance-1.0`)
All joint coordinates are pre-normalized to Miami Night Out's `drawStickDancer()` `s`-unit coordinate space relative to `(activeCx, activeFloorY)` (`+X` viewer right, `+Y` downward, floor = `0`, standing hip ≈ `-110`):

```json
{
  "schema": "mno-dance-1.0",
  "id": "HOUSE_SHUFFLE",
  "name": "HOUSE SHUFFLE",
  "bars": 4,
  "beats": 16,
  "samplesPerBeat": 16,
  "sourceBpm": 124,
  "channels": [
    "cx","hipX","hipY","neckX","neckY","headX","headY",
    "rShX","rShY","lShX","lShY","rElX","rElY","lElX","lElY",
    "rHaX","rHaY","lHaX","lHaY","rHipX","rHipY","lHipX","lHipY",
    "rKnX","rKnY","lKnX","lKnY","rFoX","rFoY","lFoX","lFoY",
    "yaw","rArmZ","lArmZ"
  ],
  "frames": [ /* 256 beat-quantized frames */ ]
}
```
