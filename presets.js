// Built-in 4-bar Miami Dance Lab demo clips in exact mno-dance-1.0 JSON format
// Gives instant iPad & desktop previewability before dropping a custom video clip.

(function (global) {
  const { packPose, SCHEMA_VERSION, CHANNELS } = global.DancePoseMath;

  function solve2D(rx, ry, tx, ty, l1, l2, bendSign) {
    const dx = tx - rx;
    const dy = ty - ry;
    const d = Math.max(Math.abs(l1 - l2) + 1, Math.min(l1 + l2 - 0.5, Math.hypot(dx, dy)));
    const base = Math.atan2(dy, dx);
    const cosA = Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d)));
    const ang = base + bendSign * Math.acos(cosA);
    return { x: rx + Math.cos(ang) * l1, y: ry + Math.sin(ang) * l1 };
  }

  function groove(b) {
    const p = ((b % 1) + 1) % 1;
    return Math.sin(Math.pow(p, 0.65) * Math.PI);
  }

  function buildProceduralPreset(id, name, sourceBpm, bars, generatorFn) {
    const samplesPerBeat = 16;
    const beats = bars * 4;
    const total = beats * samplesPerBeat;
    const frames = [];
    for (let i = 0; i < total; i++) {
      const b = i / samplesPerBeat;
      frames.push(packPose(generatorFn(b, beats)));
    }
    return {
      schema: SCHEMA_VERSION,
      id,
      name,
      bars,
      beats,
      samplesPerBeat,
      sourceBpm,
      isPreset: true,
      channels: CHANNELS.slice(),
      frames
    };
  }

  function createBuiltInPresets() {
    // 1. HOUSE SHUFFLE — classic Melbourne / Miami club running-man + T-step + expressive arms
    const houseShuffle = buildProceduralPreset('HOUSE_SHUFFLE', 'HOUSE SHUFFLE', 124, 4, (b) => {
      const drop = groove(b);
      const sway = Math.sin(b * Math.PI);
      const barPhase = (b % 4) / 4;
      const cx = Math.sin(barPhase * Math.PI * 2) * 34;

      const hipX = cx + sway * 16;
      const hipY = -108 + drop * 18;
      const neckX = cx + sway * 22;
      const neckY = hipY - 75 + drop * 6;
      const headX = neckX + sway * 6;
      const headY = neckY - 35 + drop * 4;

      const rShX = neckX + 26;
      const lShX = neckX - 26;
      const rShY = neckY + 6 - sway * 4;
      const lShY = neckY + 6 + sway * 4;

      const rHipX = hipX + 18;
      const lHipX = hipX - 18;
      const rHipY = hipY + sway * 3;
      const lHipY = hipY - sway * 3;

      const beatIdx = Math.floor(b) % 4;
      const beatFrac = b % 1;
      const kickLift = Math.sin(Math.min(1, beatFrac * 1.45) * Math.PI) * 26;
      const rightStep = beatIdx % 2 === 0;

      const rFoX = cx + 38 + (rightStep ? 18 * Math.sin(beatFrac * Math.PI) : -8 * beatFrac);
      const rFoY = rightStep ? -kickLift : 0;
      const lFoX = cx - 38 + (!rightStep ? -18 * Math.sin(beatFrac * Math.PI) : 8 * beatFrac);
      const lFoY = !rightStep ? -kickLift : 0;

      const rKn = solve2D(rHipX, rHipY, rFoX, rFoY, 54, 56, -1);
      const lKn = solve2D(lHipX, lHipY, lFoX, lFoY, 54, 56, 1);
      rKn.x += 6;
      lKn.x -= 6;

      // Dynamic alternating club arm pump + high sweep on bar 4
      const highBar = b >= 12 ? Math.sin(((b - 12) / 4) * Math.PI) : 0;
      const rHaX = rShX + 34 + Math.cos(b * Math.PI) * 14;
      const rHaY = rShY - 12 - Math.sin(b * Math.PI) * 34 - highBar * 42;
      const lHaX = lShX - 34 + Math.cos(b * Math.PI) * 14;
      const lHaY = lShY + 26 + Math.sin(b * Math.PI) * 26 - highBar * 42;

      const rEl = solve2D(rShX, rShY, rHaX, rHaY, 38, 38, 1);
      const lEl = solve2D(lShX, lShY, lHaX, lHaY, 38, 38, -1);

      return {
        cx, hipX, hipY, neckX, neckY, headX, headY,
        rShX, rShY, lShX, lShY,
        rElX: rEl.x, rElY: rEl.y, lElX: lEl.x, lElY: lEl.y,
        rHaX, rHaY, lHaX, lHaY,
        rHipX, rHipY, lHipX, lHipY,
        rKnX: rKn.x, rKnY: rKn.y, lKnX: lKn.x, lKnY: lKn.y,
        rFoX, rFoY, lFoX, lFoY,
        yaw: sway * 0.32,
        rArmZ: 0.4 + sway * 0.3,
        lArmZ: 0.4 - sway * 0.3
      };
    });

    // 2. SALSA SPIN — Cuban 1-2-3 / 5-6-7 hip motion + clean 360-degree turn on Bar 3
    const salsaSpin = buildProceduralPreset('SALSA_SPIN', 'SALSA SPIN', 118, 4, (b) => {
      const b8 = b % 8;
      const hipSwing = Math.sin((b8 / 4) * Math.PI * 2);
      const bounce = groove(b) * 10;

      // Full 360 spin across beats 8..12
      let yaw = hipSwing * 0.25;
      if (b >= 8 && b < 12) {
        const u = (b - 8) / 4;
        const ease = u * u * (3 - 2 * u);
        yaw = ease * Math.PI * 2;
      }
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);

      const cx = Math.sin((b / 8) * Math.PI * 2) * 28;
      const hipX = cx + hipSwing * 24 * cosY;
      const hipY = -109 + bounce;
      const neckX = cx - hipSwing * 6 * cosY;
      const neckY = hipY - 76 + bounce * 0.35;
      const headX = neckX + hipSwing * 4 * cosY;
      const headY = neckY - 36;

      const shHalf = 26 * cosY;
      const hipHalf = 18 * cosY;
      const rShX = neckX + shHalf;
      const lShX = neckX - shHalf;
      const rShY = neckY + 6 + hipSwing * 4;
      const lShY = neckY + 6 - hipSwing * 4;

      const rHipX = hipX + hipHalf;
      const lHipX = hipX - hipHalf;
      const rHipY = hipY - hipSwing * 5;
      const lHipY = hipY + hipSwing * 5;

      const stepLift = Math.max(0, Math.sin(b * Math.PI * 2)) * 16;
      const rFoX = cx + 32 * cosY + sinY * 14;
      const lFoX = cx - 32 * cosY - sinY * 14;
      const rFoY = (Math.floor(b) % 2 === 0) ? -stepLift : 0;
      const lFoY = (Math.floor(b) % 2 === 1) ? -stepLift : 0;

      const rKn = solve2D(rHipX, rHipY, rFoX, rFoY, 54, 56, cosY >= 0 ? -1 : 1);
      const lKn = solve2D(lHipX, lHipY, lFoX, lFoY, 54, 56, cosY >= 0 ? 1 : -1);

      const spinArmLift = (b >= 8 && b < 12) ? Math.sin(((b - 8) / 4) * Math.PI) : 0;
      const rHaX = rShX + (30 * cosY) + sinY * 18;
      const rHaY = rShY + 14 - spinArmLift * 54 - Math.sin(b * Math.PI) * 14;
      const lHaX = lShX - (30 * cosY) - sinY * 18;
      const lHaY = lShY + 14 - spinArmLift * 44 + Math.sin(b * Math.PI) * 14;

      const rEl = solve2D(rShX, rShY, rHaX, rHaY, 38, 38, cosY >= 0 ? 1 : -1);
      const lEl = solve2D(lShX, lShY, lHaX, lHaY, 38, 38, cosY >= 0 ? -1 : 1);

      return {
        cx, hipX, hipY, neckX, neckY, headX, headY,
        rShX, rShY, lShX, lShY,
        rElX: rEl.x, rElY: rEl.y, lElX: lEl.x, lElY: lEl.y,
        rHaX, rHaY, lHaX, lHaY,
        rHipX, rHipY, lHipX, lHipY,
        rKnX: rKn.x, rKnY: rKn.y, lKnX: lKn.x, lKnY: lKn.y,
        rFoX, rFoY, lFoX, lFoY,
        yaw,
        rArmZ: cosY * 0.5 + sinY * 0.4,
        lArmZ: cosY * 0.5 - sinY * 0.4
      };
    });

    // 3. HIP-HOP BOUNCE — heavy downbeat knee-drop, wide 2-step & snare claps
    const hipHopBounce = buildProceduralPreset('HIP_HOP_BOUNCE', 'HIP-HOP BOUNCE', 102, 4, (b) => {
      const drop = groove(b);
      const beatInBar = Math.floor(b) % 4;
      const phase = b % 1;
      const isSnare = beatInBar === 1 || beatInBar === 3;
      const clap = isSnare ? Math.pow(1 - phase, 2.8) : 0;
      const stepDir = Math.sin((b / 4) * Math.PI * 2);

      const cx = stepDir * 24;
      const hipX = cx + stepDir * 14;
      const hipY = -104 + drop * 26;
      const neckX = cx + stepDir * 22;
      const neckY = hipY - 74 + drop * 10;
      const headX = neckX + stepDir * 7;
      const headY = neckY - 34 + drop * 8;

      const rShX = neckX + 27;
      const lShX = neckX - 27;
      const rShY = neckY + 6 + (stepDir * 5);
      const lShY = neckY + 6 - (stepDir * 5);

      const rHipX = hipX + 19;
      const lHipX = hipX - 19;
      const rHipY = hipY;
      const lHipY = hipY;

      const stance = 42 + drop * 10;
      const rFoX = cx + stance;
      const lFoX = cx - stance;
      const hop = (b >= 14.5 && b < 15.5) ? Math.sin((b - 14.5) * Math.PI) * 28 : 0;
      const rFoY = -hop;
      const lFoY = -hop;

      const rKn = solve2D(rHipX, rHipY, rFoX, rFoY, 54, 56, -1);
      const lKn = solve2D(lHipX, lHipY, lFoX, lFoY, 54, 56, 1);
      rKn.x += 8;
      lKn.x -= 8;

      const openRHaX = rShX + 42;
      const openRHaY = rShY + 12 - drop * 18;
      const openLHaX = lShX - 42;
      const openLHaY = lShY + 12 - drop * 18;
      const clapX = neckX + stepDir * 14;
      const clapY = neckY + 14;

      const rHaX = openRHaX + (clapX - openRHaX) * clap;
      const rHaY = openRHaY + (clapY - openRHaY) * clap;
      const lHaX = openLHaX + (clapX - openLHaX) * clap;
      const lHaY = openLHaY + (clapY - openLHaY) * clap;

      const rEl = solve2D(rShX, rShY, rHaX, rHaY, 38, 38, 1);
      const lEl = solve2D(lShX, lShY, lHaX, lHaY, 38, 38, -1);

      return {
        cx, hipX, hipY: hipY - hop, neckX, neckY: neckY - hop, headX, headY: headY - hop,
        rShX, rShY: rShY - hop, lShX, lShY: lShY - hop,
        rElX: rEl.x, rElY: rEl.y - hop, lElX: lEl.x, lElY: lEl.y - hop,
        rHaX, rHaY: rHaY - hop, lHaX, lHaY: lHaY - hop,
        rHipX, rHipY: rHipY - hop, lHipX, lHipY: lHipY - hop,
        rKnX: rKn.x, rKnY: rKn.y - hop, lKnX: lKn.x, lKnY: lKn.y - hop,
        rFoX, rFoY, lFoX, lFoY,
        yaw: stepDir * 0.22,
        rArmZ: 0.65,
        lArmZ: 0.65
      };
    });

    return [houseShuffle, salsaSpin, hipHopBounce];
  }

  // Generate a punchy rhythmic demo waveform so the beat-grid timeline feels alive immediately
  function generateDemoWaveform(numBins = 240, seed = 1) {
    const out = new Float32Array(numBins);
    for (let i = 0; i < numBins; i++) {
      const beatPos = (i / numBins) * 16; // 4 bars = 16 beats
      const phase = beatPos % 1;
      const kick = Math.exp(-phase * 5.2) * 0.92;
      const snare = (Math.floor(beatPos) % 2 === 1) ? Math.exp(-phase * 4.0) * 0.55 : 0;
      const hat = Math.exp(-((beatPos * 2) % 1) * 7.0) * 0.28;
      const grain = 0.08 * Math.abs(Math.sin(i * 1.7 + seed * 13.3));
      out[i] = Math.min(1, kick + snare * 0.45 + hat + grain);
    }
    return out;
  }

  global.DancePresets = {
    createBuiltInPresets,
    generateDemoWaveform
  };
})(window);
