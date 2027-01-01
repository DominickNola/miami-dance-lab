// Miami Dance Lab — Pose Math, One-Euro Smoothing, Rig Retargeting & Beat-Loop Sampling
// Coordinates match Miami Night Out drawStickDancer() s-units relative to (activeCx, activeFloorY):
//   +X = viewer right, +Y = downward (floor = 0, standing hip ≈ -110, neck ≈ -186, head ≈ -222)

(function (global) {
  const SCHEMA_VERSION = 'mno-dance-1.0';
  const DEFAULT_SAMPLES_PER_BEAT = 16;

  // Compact channel order for exported MNO Dance Clip JSON
  const CHANNELS = [
    'cx',
    'hipX', 'hipY',
    'neckX', 'neckY',
    'headX', 'headY',
    'rShX', 'rShY', 'lShX', 'lShY',
    'rElX', 'rElY', 'lElX', 'lElY',
    'rHaX', 'rHaY', 'lHaX', 'lHaY',
    'rHipX', 'rHipY', 'lHipX', 'lHipY',
    'rKnX', 'rKnY', 'lKnX', 'lKnY',
    'rFoX', 'rFoY', 'lFoX', 'lFoY',
    'yaw', 'rArmZ', 'lArmZ'
  ];

  // Neutral standing reference pose in Miami Night Out s-units (used for energy boost & fallback)
  const NEUTRAL_POSE = {
    cx: 0,
    hipX: 0, hipY: -110,
    neckX: 0, neckY: -186,
    headX: 0, headY: -222,
    rShX: 26, rShY: -180,
    lShX: -26, lShY: -180,
    rElX: 46, rElY: -152,
    lElX: -46, lElY: -152,
    rHaX: 54, rHaY: -124,
    lHaX: -54, lHaY: -124,
    rHipX: 18, rHipY: -110,
    lHipX: -18, lHipY: -110,
    rKnX: 28, rKnY: -56,
    lKnX: -28, lKnY: -56,
    rFoX: 34, rFoY: 0,
    lFoX: -34, lFoY: 0,
    yaw: 0,
    rArmZ: 0.25,
    lArmZ: 0.25
  };

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function round1(v) {
    return Math.round(v * 10) / 10;
  }

  function round2(v) {
    return Math.round(v * 100) / 100;
  }

  function packPose(pose) {
    return CHANNELS.map((ch) => {
      const val = Number.isFinite(pose[ch]) ? pose[ch] : NEUTRAL_POSE[ch];
      return (ch === 'yaw' || ch === 'rArmZ' || ch === 'lArmZ') ? round2(val) : round1(val);
    });
  }

  function unpackPose(arr) {
    const out = {};
    for (let i = 0; i < CHANNELS.length; i++) {
      const v = arr && typeof arr[i] === 'number' && Number.isFinite(arr[i]) ? arr[i] : NEUTRAL_POSE[CHANNELS[i]];
      out[CHANNELS[i]] = v;
    }
    return out;
  }

  // Adaptive One-Euro Filter (smooths slow jitter without lagging fast snaps/claps)
  function createOneEuroFilter(minCutoff = 1.6, beta = 0.04, dCutoff = 1.0) {
    let xPrev = null;
    let dxPrev = 0;
    let tPrev = null;

    function alpha(cutoff, dt) {
      const tau = 1.0 / (2 * Math.PI * cutoff);
      return 1.0 / (1.0 + tau / Math.max(1e-4, dt));
    }

    return function filter(x, tSec) {
      if (xPrev === null || tPrev === null) {
        xPrev = x;
        tPrev = tSec;
        dxPrev = 0;
        return x;
      }
      const dt = Math.max(1 / 240, tSec - tPrev);
      const dx = (x - xPrev) / dt;
      const edx = lerp(dxPrev, dx, alpha(dCutoff, dt));
      const cutoff = minCutoff + beta * Math.abs(edx);
      const xHat = lerp(xPrev, x, alpha(cutoff, dt));
      xPrev = xHat;
      dxPrev = edx;
      tPrev = tSec;
      return xHat;
    };
  }

  // Scale a limb vector toward a target bone length while keeping perspective foreshortening natural
  function softClampBone(px, py, cx, cy, targetLen, minRatio = 0.52, maxRatio = 1.24) {
    const dx = cx - px;
    const dy = cy - py;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-4) return { x: px, y: py + targetLen * 0.6 };
    const clamped = clamp(dist, targetLen * minRatio, targetLen * maxRatio);
    const k = clamped / dist;
    return { x: px + dx * k, y: py + dy * k };
  }

  // Retarget a single MediaPipe PoseLandmarker result (2D normalized landmarks + optional 3D world landmarks)
  // into Miami Night Out s-unit coordinates.
  function retargetLandmarksToMNO(lm2d, lm3d, aspectRatio = 16 / 9) {
    if (!Array.isArray(lm2d) || lm2d.length < 29) return null;

    const pt = (idx) => {
      const p = lm2d[idx];
      return {
        x: p.x * aspectRatio,
        y: p.y,
        z: typeof p.z === 'number' ? p.z : 0,
        v: typeof p.visibility === 'number' ? p.visibility : 1
      };
    };

    // Viewer-right ("r*" in MNO) = anatomical left (MP 11,13,15,23,25,27)
    // Viewer-left  ("l*" in MNO) = anatomical right (MP 12,14,16,24,26,28)
    const nose = pt(0);
    const rSh = pt(11);
    const lSh = pt(12);
    const rEl = pt(13);
    const lEl = pt(14);
    const rHa = pt(15);
    const lHa = pt(16);
    const rHip = pt(23);
    const lHip = pt(24);
    const rKn = pt(25);
    const lKn = pt(26);
    const rFo = pt(27);
    const lFo = pt(28);

    const hipMidX = (rHip.x + lHip.x) * 0.5;
    const hipMidY = (rHip.y + lHip.y) * 0.5;
    const shMidX = (rSh.x + lSh.x) * 0.5;
    const shMidY = (rSh.y + lSh.y) * 0.5;

    // Estimate figure scale from torso + leg length (stable even if arms are raised)
    const spineLen = Math.hypot(shMidX - hipMidX, shMidY - hipMidY);
    const rLegLen = Math.hypot(rKn.x - rHip.x, rKn.y - rHip.y) + Math.hypot(rFo.x - rKn.x, rFo.y - rKn.y);
    const lLegLen = Math.hypot(lKn.x - lHip.x, lKn.y - lHip.y) + Math.hypot(lFo.x - lKn.x, lFo.y - lKn.y);
    const bodySpan = spineLen + Math.max(rLegLen, lLegLen) * 0.95;
    if (bodySpan < 0.08) return null;

    // Standing MNO hip-to-floor (110) + spine (76) = 186 s-units
    const pxToS = 186 / bodySpan;
    const floorRefY = Math.max(rFo.y, lFo.y);

    const mapX = (x) => (x - hipMidX) * pxToS;
    const mapY = (y) => (y - floorRefY) * pxToS;

    // Torso yaw from 3D world landmarks when available, otherwise 2D z depth
    let yaw = 0;
    let rArmZ = 0.25;
    let lArmZ = 0.25;
    if (Array.isArray(lm3d) && lm3d.length >= 17) {
      const wRSh = lm3d[11];
      const wLSh = lm3d[12];
      yaw = Math.atan2((wLSh.z - wRSh.z), Math.max(0.06, Math.abs(wRSh.x - wLSh.x))) * 0.9;
      const torsoZ = (wRSh.z + wLSh.z) * 0.5;
      rArmZ = clamp((torsoZ - lm3d[15].z) * 2.2, -1, 1);
      lArmZ = clamp((torsoZ - lm3d[16].z) * 2.2, -1, 1);
    } else {
      yaw = clamp((lSh.z - rSh.z) * 2.2, -Math.PI, Math.PI);
      const torsoZ = (rSh.z + lSh.z) * 0.5;
      rArmZ = clamp((torsoZ - rHa.z) * 2.2, -1, 1);
      lArmZ = clamp((torsoZ - lHa.z) * 2.2, -1, 1);
    }

    const hipX = 0;
    const hipY = clamp(mapY(hipMidY), -155, -52);
    const neckRaw = softClampBone(hipX, hipY, mapX(shMidX), mapY(shMidY), 76, 0.72, 1.18);
    const headRaw = softClampBone(neckRaw.x, neckRaw.y, mapX(nose.x), mapY(nose.y), 36, 0.72, 1.18);

    // Shoulders & hips relative to torso
    const rShPt = { x: clamp(mapX(rSh.x), neckRaw.x - 42, neckRaw.x + 42), y: mapY(rSh.y) };
    const lShPt = { x: clamp(mapX(lSh.x), neckRaw.x - 42, neckRaw.x + 42), y: mapY(lSh.y) };
    const rHipPt = { x: clamp(mapX(rHip.x), hipX - 30, hipX + 30), y: clamp(mapY(rHip.y), hipY - 16, hipY + 16) };
    const lHipPt = { x: clamp(mapX(lHip.x), hipX - 30, hipX + 30), y: clamp(mapY(lHip.y), hipY - 16, hipY + 16) };

    // Arms with gentle bone-length stabilization
    const rElPt = softClampBone(rShPt.x, rShPt.y, mapX(rEl.x), mapY(rEl.y), 38, 0.45, 1.25);
    const rHaPt = softClampBone(rElPt.x, rElPt.y, mapX(rHa.x), mapY(rHa.y), 38, 0.45, 1.25);
    const lElPt = softClampBone(lShPt.x, lShPt.y, mapX(lEl.x), mapY(lEl.y), 38, 0.45, 1.25);
    const lHaPt = softClampBone(lElPt.x, lElPt.y, mapX(lHa.x), mapY(lHa.y), 38, 0.45, 1.25);

    // Legs with gentle bone-length stabilization
    const rKnPt = softClampBone(rHipPt.x, rHipPt.y, mapX(rKn.x), mapY(rKn.y), 54, 0.48, 1.22);
    const rFoPt = softClampBone(rKnPt.x, rKnPt.y, mapX(rFo.x), mapY(rFo.y), 56, 0.48, 1.22);
    const lKnPt = softClampBone(lHipPt.x, lHipPt.y, mapX(lKn.x), mapY(lKn.y), 54, 0.48, 1.22);
    const lFoPt = softClampBone(lKnPt.x, lKnPt.y, mapX(lFo.x), mapY(lFo.y), 56, 0.48, 1.22);

    return {
      cx: 0,
      hipX, hipY,
      neckX: neckRaw.x, neckY: neckRaw.y,
      headX: headRaw.x, headY: headRaw.y,
      rShX: rShPt.x, rShY: rShPt.y,
      lShX: lShPt.x, lShY: lShPt.y,
      rElX: rElPt.x, rElY: rElPt.y,
      lElX: lElPt.x, lElY: lElPt.y,
      rHaX: rHaPt.x, rHaY: rHaPt.y,
      lHaX: lHaPt.x, lHaY: lHaPt.y,
      rHipX: rHipPt.x, rHipY: rHipPt.y,
      lHipX: lHipPt.x, lHipY: lHipPt.y,
      rKnX: rKnPt.x, rKnY: rKnPt.y,
      lKnX: lKnPt.x, lKnY: lKnPt.y,
      rFoX: rFoPt.x, rFoY: rFoPt.y,
      lFoX: lFoPt.x, lFoY: lFoPt.y,
      yaw,
      rArmZ,
      lArmZ,
      _rawHipX: hipMidX,
      _rawFloorY: floorRefY,
      _pxToS: pxToS
    };
  }

  // Convert a raw list of { t, pose } samples between inTime and outTime into a clean,
  // smoothed, floor-grounded, loop-wrapped MNO Dance Clip JSON object.
  function buildDanceClip(rawSamples, opts = {}) {
    const id = (opts.id || 'CUSTOM_CLIP').toUpperCase().replace(/[^A-Z0-9_-]/g, '_');
    const name = opts.name || id.replace(/_/g, ' ');
    const bars = opts.bars || 4;
    const beats = bars * 4;
    const samplesPerBeat = opts.samplesPerBeat || DEFAULT_SAMPLES_PER_BEAT;
    const totalOut = beats * samplesPerBeat;

    const valid = (rawSamples || []).filter((s) => s && s.pose).sort((a, b) => a.t - b.t);
    if (valid.length < 2) {
      throw new Error('Not enough tracked frames to build a dance loop.');
    }

    const tStart = typeof opts.inTime === 'number' ? opts.inTime : valid[0].t;
    const tEnd = typeof opts.outTime === 'number' ? opts.outTime : valid[valid.length - 1].t;
    const span = Math.max(0.25, tEnd - tStart);
    const sourceBpm = Math.round((beats / span) * 60);

    // Center horizontal travel around median hipX so dancer stays on stage slot
    const hipXs = valid.map((s) => s.pose._rawHipX || 0).sort((a, b) => a - b);
    const medianHipX = hipXs[Math.floor(hipXs.length * 0.5)] || 0;
    const floorYs = valid.map((s) => s.pose._rawFloorY || 0.85).sort((a, b) => a - b);
    const groundRefY = floorYs[Math.floor(floorYs.length * 0.92)] || 0.85;

    // Attach horizontal groove travel & jump lift before resampling
    const enriched = valid.map((s) => {
      const p = Object.assign({}, s.pose);
      const pxToS = p._pxToS || 220;
      p.cx = clamp(((p._rawHipX || medianHipX) - medianHipX) * pxToS * 0.85, -75, 75);
      // Preserve true vertical jump lift relative to clip's ground plane
      const jumpLift = clamp((groundRefY - (p._rawFloorY || groundRefY)) * pxToS, -14, 58);
      if (jumpLift > 4) {
        const lift = jumpLift - 4;
        for (const k of ['hipY', 'neckY', 'headY', 'rShY', 'lShY', 'rElY', 'lElY', 'rHaY', 'lHaY', 'rHipY', 'lHipY', 'rKnY', 'lKnY', 'rFoY', 'lFoY']) {
          p[k] -= lift;
        }
      }
      return { t: s.t, pose: p };
    });

    // Apply One-Euro temporal smoothing per channel
    const smoothFilters = {};
    for (const ch of CHANNELS) {
      smoothFilters[ch] = createOneEuroFilter(2.2, 0.05, 1.0);
    }
    const smoothed = enriched.map((item) => {
      const out = {};
      for (const ch of CHANNELS) {
        out[ch] = smoothFilters[ch](item.pose[ch], item.t);
      }
      return { t: item.t, pose: out };
    });

    // Resample onto uniform beat-phase grid
    const resampled = [];
    let cursor = 0;
    for (let i = 0; i < totalOut; i++) {
      const frac = i / totalOut;
      const targetT = tStart + frac * span;
      while (cursor < smoothed.length - 2 && smoothed[cursor + 1].t < targetT) {
        cursor++;
      }
      const a = smoothed[cursor];
      const b = smoothed[Math.min(smoothed.length - 1, cursor + 1)];
      const dt = Math.max(1e-5, b.t - a.t);
      const u = clamp((targetT - a.t) / dt, 0, 1);
      const pose = {};
      for (const ch of CHANNELS) {
        pose[ch] = lerp(a.pose[ch], b.pose[ch], u);
      }
      resampled.push(pose);
    }

    // Seamless circular crossfade over the final 0.35 beats into Beat 0
    const fadeFrames = Math.max(3, Math.min(Math.floor(samplesPerBeat * 0.35), Math.floor(totalOut * 0.15)));
    for (let k = 0; k < fadeFrames; k++) {
      const idx = totalOut - fadeFrames + k;
      const t = (k + 1) / (fadeFrames + 1);
      const ease = t * t * (3 - 2 * t);
      for (const ch of CHANNELS) {
        resampled[idx][ch] = lerp(resampled[idx][ch], resampled[0][ch], ease);
      }
    }

    return {
      schema: SCHEMA_VERSION,
      id,
      name,
      bars,
      beats,
      samplesPerBeat,
      sourceBpm: clamp(sourceBpm, 60, 200),
      channels: CHANNELS.slice(),
      frames: resampled.map(packPose)
    };
  }

  // Smoothly sample a Dance Clip at any continuous beat position, with live
  // Smoothing (moving-window blend), Energy amplification, Floor Lock, Mirror & Looseness
  function sampleDanceClip(clip, clipBeats, opts = {}) {
    if (!clip || !Array.isArray(clip.frames) || clip.frames.length === 0) {
      return Object.assign({}, NEUTRAL_POSE);
    }
    const n = clip.frames.length;
    const totalBeats = clip.beats || (clip.bars || 4) * 4;
    const loose = clamp(typeof opts.looseness === 'number' ? opts.looseness : 0, 0, 1);
    const seed = typeof opts.driftSeed === 'number' ? opts.driftSeed : 0;
    const energy = clamp(typeof opts.energy === 'number' ? opts.energy : 1.0, 0.6, 1.8);
    const smoothing = clamp(typeof opts.smoothing === 'number' ? opts.smoothing : 0, 0, 1);
    const floorLock = opts.floorLock !== false;
    const mirror = Boolean(opts.mirror);

    // Apply Miami Night Out progressive looseness (phase drift + subtle energy variation)
    const phaseDrift = loose * 0.18 * Math.sin(clipBeats * 0.45 + seed);
    const wrappedBeats = (((clipBeats + phaseDrift) % totalBeats) + totalBeats) % totalBeats;
    const exactIdx = (wrappedBeats / totalBeats) * n;

    const readLinear = (idxFloat) => {
      const i0 = ((Math.floor(idxFloat) % n) + n) % n;
      const i1 = (i0 + 1) % n;
      const frac = idxFloat - Math.floor(idxFloat);
      const f0 = clip.frames[i0];
      const f1 = clip.frames[i1];
      const pose = {};
      for (let c = 0; c < CHANNELS.length; c++) {
        pose[CHANNELS[c]] = lerp(f0[c], f1[c], frac);
      }
      return pose;
    };

    // Optional live smoothing via symmetric 3-tap kernel along beat loop
    let pose = readLinear(exactIdx);
    if (smoothing > 0.02) {
      const radius = 0.6 + smoothing * 2.2;
      const prev = readLinear(exactIdx - radius);
      const next = readLinear(exactIdx + radius);
      const blend = smoothing * 0.65;
      for (const ch of CHANNELS) {
        const avg = (prev[ch] + pose[ch] * 2 + next[ch]) * 0.25;
        pose[ch] = lerp(pose[ch], avg, blend);
      }
    }

    // Energy boost around neutral standing pose (amplifies silhouette expressiveness)
    const looseAmp = energy * (1.0 + loose * 0.12 * Math.cos(clipBeats * 0.35 + seed));
    if (Math.abs(looseAmp - 1.0) > 0.005) {
      for (const ch of CHANNELS) {
        if (ch === 'yaw' || ch === 'rArmZ' || ch === 'lArmZ') continue;
        pose[ch] = NEUTRAL_POSE[ch] + (pose[ch] - NEUTRAL_POSE[ch]) * looseAmp;
      }
    }

    // Optional mirror flip (flips X and swaps R/L joints)
    if (mirror) {
      const swapPair = (a, b) => {
        const tmp = pose[a];
        pose[a] = pose[b];
        pose[b] = tmp;
      };
      for (const ch of CHANNELS) {
        if (ch.endsWith('X') || ch === 'cx') pose[ch] = -pose[ch];
      }
      swapPair('rShX', 'lShX'); swapPair('rShY', 'lShY');
      swapPair('rElX', 'lElX'); swapPair('rElY', 'lElY');
      swapPair('rHaX', 'lHaX'); swapPair('rHaY', 'lHaY');
      swapPair('rHipX', 'lHipX'); swapPair('rHipY', 'lHipY');
      swapPair('rKnX', 'lKnX'); swapPair('rKnY', 'lKnY');
      swapPair('rFoX', 'lFoX'); swapPair('rFoY', 'lFoY');
      swapPair('rArmZ', 'lArmZ');
      pose.yaw = -pose.yaw;
    }

    // Floor Lock: keep lowest foot planted cleanly on floor (y = 0) unless clearly jumping
    if (floorLock) {
      const lowestFoot = Math.max(pose.rFoY, pose.lFoY);
      // If lowest foot is below floor (> 0) or hovering slightly (between -10 and 0), ground it smoothly
      if (lowestFoot > -10) {
        const shiftY = -lowestFoot;
        for (const ch of CHANNELS) {
          if (ch.endsWith('Y')) pose[ch] += shiftY;
        }
      }
    }

    return pose;
  }

  global.DancePoseMath = {
    SCHEMA_VERSION,
    CHANNELS,
    NEUTRAL_POSE,
    clamp,
    lerp,
    packPose,
    unpackPose,
    createOneEuroFilter,
    retargetLandmarksToMNO,
    buildDanceClip,
    sampleDanceClip
  };
})(window);
