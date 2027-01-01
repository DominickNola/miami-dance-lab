// Miami Dance Lab — Dual Canvas 2D Renderers
// 1) Left Pane: Source Video + Glowing Cyan/Magenta Tracked Skeleton Overlay (or Studio Demo Silhouette)
// 2) Right Pane: Miami Night Out Club Stage + 3-Dancer Neon Stick-Figure Crew Preview
// 3) Bottom Timeline: Dual-Color DJ Waveform + Beat Grid + Draggable Gold IN/OUT Loop Handles

(function (global) {
  const { sampleDanceClip, clamp } = global.DancePoseMath;

  const CREW_SLOTS = [
    { id: 0, xFrac: 0.23, scale: 0.85, color: '#00f0ff', glow: 'rgba(0, 240, 255, 0.55)', driftSeed: 0.0 },
    { id: 1, xFrac: 0.50, scale: 1.06, color: '#ffc323', glow: 'rgba(255, 195, 35, 0.65)', driftSeed: 2.1 },
    { id: 2, xFrac: 0.77, scale: 0.85, color: '#00f0ff', glow: 'rgba(0, 240, 255, 0.55)', driftSeed: 4.2 }
  ];

  // MediaPipe 33-landmark bone pairs for raw video overlay
  const MP_RIGHT_BONES = [[11, 13], [13, 15], [11, 23], [23, 25], [25, 27], [27, 31]];
  const MP_LEFT_BONES = [[12, 14], [14, 16], [12, 24], [24, 26], [26, 28], [28, 32]];
  const MP_CORE_BONES = [[11, 12], [23, 24]];

  function syncCanvasSize(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(2, Math.floor(rect.width * dpr));
    const h = Math.max(2, Math.floor(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    return { w: rect.width, h: rect.height, dpr };
  }

  // Compute the letterboxed video drawing rectangle inside the container
  function getVideoFitRect(containerW, containerH, videoW, videoH) {
    if (!videoW || !videoH) return { x: 0, y: 0, w: containerW, h: containerH };
    const scale = Math.min(containerW / videoW, containerH / videoH);
    const w = videoW * scale;
    const h = videoH * scale;
    return { x: (containerW - w) * 0.5, y: (containerH - h) * 0.5, w, h };
  }

  // Render Left Pane: Either live video + MediaPipe skeleton overlay, or stylized studio demo tracker
  function renderTrackerPane(canvas, state) {
    const { w, h, dpr } = syncCanvasSize(canvas);
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const hasVideo = state.sourceMode === 'video' || state.sourceMode === 'camera';

    if (!hasVideo) {
      // Stylized moody dark studio room backdrop matching the Miami Dance Lab visual aesthetic
      const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.35, 16, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
      bgGrad.addColorStop(0, '#1a2333');
      bgGrad.addColorStop(0.55, '#0d131f');
      bgGrad.addColorStop(1, '#060910');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Subtle studio wall & floor horizon
      const floorY = h * 0.84;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
      ctx.fillRect(0, floorY, w, h - floorY);
      ctx.strokeStyle = 'rgba(132, 166, 214, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, floorY);
      ctx.lineTo(w, floorY);
      ctx.stroke();

      // Render demo pose with glowing cyan (left) & hot-pink (right) AI tracker skeleton
      const pose = state.currentDemoPose;
      if (pose) {
        const s = Math.min(w / 320, h / 310);
        const cx = w * 0.5;
        drawTrackedPoseOverlay(ctx, pose, cx, floorY, s, state.showNodeLabels);
      }
      ctx.restore();
      return;
    }

    // Video or Camera active: draw live tracked MediaPipe landmarks cleanly aligned with video frame
    const vid = state.videoEl;
    const fit = getVideoFitRect(w, h, vid.videoWidth || 1280, vid.videoHeight || 720);

    // Draw subtle corner viewfinder brackets
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.32)';
    ctx.lineWidth = 1.5;
    const br = 14;
    const corners = [
      [fit.x + 8, fit.y + 8, 1, 1],
      [fit.x + fit.w - 8, fit.y + 8, -1, 1],
      [fit.x + 8, fit.y + fit.h - 8, 1, -1],
      [fit.x + fit.w - 8, fit.y + fit.h - 8, -1, -1]
    ];
    for (const [cx, cy, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(cx, cy + sy * br);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx + sx * br, cy);
      ctx.stroke();
    }

    // Draw live MediaPipe landmarks if present
    if (Array.isArray(state.liveLandmarks) && state.liveLandmarks.length >= 29) {
      const lm = state.liveLandmarks;
      const toScreen = (idx) => {
        const p = lm[idx];
        const nx = state.sourceMode === 'camera' && state.mirror ? (1 - p.x) : p.x;
        return { x: fit.x + nx * fit.w, y: fit.y + p.y * fit.h, v: p.visibility ?? 1 };
      };

      const drawBoneSet = (pairs, color, glow) => {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.shadowColor = glow;
        ctx.shadowBlur = 12;
        for (const [a, b] of pairs) {
          const pa = toScreen(a);
          const pb = toScreen(b);
          if (pa.v < 0.2 || pb.v < 0.2) continue;
          ctx.beginPath();
          ctx.moveTo(pa.x, pa.y);
          ctx.lineTo(pb.x, pb.y);
          ctx.stroke();
        }
        ctx.restore();
      };

      drawBoneSet(MP_CORE_BONES, '#8be9ff', 'rgba(0, 240, 255, 0.5)');
      drawBoneSet(MP_LEFT_BONES, '#00f0ff', 'rgba(0, 240, 255, 0.85)');
      drawBoneSet(MP_RIGHT_BONES, '#ff2e88', 'rgba(255, 46, 136, 0.85)');

      const keyJoints = [0, 11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];
      for (const idx of keyJoints) {
        const p = toScreen(idx);
        if (p.v < 0.2) continue;
        const isRight = idx % 2 === 1 && idx !== 0;
        ctx.save();
        ctx.fillStyle = '#ffffff';
        ctx.strokeStyle = isRight ? '#ff2e88' : '#00f0ff';
        ctx.lineWidth = 2;
        ctx.shadowColor = isRight ? '#ff2e88' : '#00f0ff';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }

      if (state.showNodeLabels) {
        const head = toScreen(0);
        const rHand = toScreen(15);
        const lHand = toScreen(16);
        drawMicroTag(ctx, head.x + 12, head.y - 10, `HD ${Math.round(head.x)},${Math.round(head.y)}`, '#00f0ff');
        drawMicroTag(ctx, rHand.x + 10, rHand.y, `R-H ${Math.round(rHand.v * 100)}%`, '#ff2e88');
        drawMicroTag(ctx, lHand.x - 62, lHand.y, `L-H ${Math.round(lHand.v * 100)}%`, '#00f0ff');
      }
    } else if (state.sourceMode === 'video' && state.currentDemoPose) {
      // When playing an already-extracted clip on top of the source video
      const s = Math.min(fit.w / 320, fit.h / 310);
      drawTrackedPoseOverlay(ctx, state.currentDemoPose, fit.x + fit.w * 0.5, fit.y + fit.h * 0.88, s, state.showNodeLabels);
    }

    // Target lock reticle if user tapped to pick a dancer in a crowd
    if (state.targetLockNorm) {
      const lx = fit.x + state.targetLockNorm.x * fit.w;
      const ly = fit.y + state.targetLockNorm.y * fit.h;
      ctx.save();
      ctx.strokeStyle = '#ffc323';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(lx, ly, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  }

  function drawMicroTag(ctx, x, y, text, color) {
    ctx.save();
    ctx.font = '700 9px "JetBrains Mono", monospace';
    const padX = 5;
    const tw = ctx.measureText(text).width + padX * 2;
    ctx.fillStyle = 'rgba(6, 10, 18, 0.78)';
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y - 9, tw, 15, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(text, x + padX, y + 2);
    ctx.restore();
  }

  function drawTrackedPoseOverlay(ctx, p, cx, floorY, s, showLabels) {
    const px = (x) => cx + x * s;
    const py = (y) => floorY + y * s;

    // Subtle human-ish dark silhouette aura behind the tracker bones so left pane reads as "tracked subject"
    ctx.save();
    ctx.strokeStyle = 'rgba(200, 220, 255, 0.10)';
    ctx.lineWidth = 18 * s;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(px(p.hipX), py(p.hipY));
    ctx.lineTo(px(p.neckX), py(p.neckY));
    ctx.moveTo(px(p.rShX), py(p.rShY));
    ctx.lineTo(px(p.rElX), py(p.rElY));
    ctx.lineTo(px(p.rHaX), py(p.rHaY));
    ctx.moveTo(px(p.lShX), py(p.lShY));
    ctx.lineTo(px(p.lElX), py(p.lElY));
    ctx.lineTo(px(p.lHaX), py(p.lHaY));
    ctx.moveTo(px(p.rHipX), py(p.rHipY));
    ctx.lineTo(px(p.rKnX), py(p.rKnY));
    ctx.lineTo(px(p.rFoX), py(p.rFoY));
    ctx.moveTo(px(p.lHipX), py(p.lHipY));
    ctx.lineTo(px(p.lKnX), py(p.lKnY));
    ctx.lineTo(px(p.lFoX), py(p.lFoY));
    ctx.stroke();
    ctx.fillStyle = 'rgba(200, 220, 255, 0.12)';
    ctx.beginPath();
    ctx.arc(px(p.headX), py(p.headY), 19 * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const drawSeg = (x1, y1, x2, y2, color) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 2.8;
      ctx.lineCap = 'round';
      ctx.shadowColor = color;
      ctx.shadowBlur = 11;
      ctx.beginPath();
      ctx.moveTo(px(x1), py(y1));
      ctx.lineTo(px(x2), py(y2));
      ctx.stroke();
      ctx.restore();
    };

    // Cyan viewer-left side, hot-pink viewer-right side (just like the Dance Lab mockup)
    drawSeg(p.lShX, p.lShY, p.rShX, p.rShY, '#00f0ff');
    drawSeg(p.lHipX, p.lHipY, p.rHipX, p.rHipY, '#ff2e88');
    drawSeg(p.neckX, p.neckY, p.hipX, p.hipY, '#7ce8ff');
    drawSeg(p.headX, p.headY, p.neckX, p.neckY, '#00f0ff');

    drawSeg(p.lShX, p.lShY, p.lElX, p.lElY, '#00f0ff');
    drawSeg(p.lElX, p.lElY, p.lHaX, p.lHaY, '#00f0ff');
    drawSeg(p.lHipX, p.lHipY, p.lKnX, p.lKnY, '#00f0ff');
    drawSeg(p.lKnX, p.lKnY, p.lFoX, p.lFoY, '#00f0ff');

    drawSeg(p.rShX, p.rShY, p.rElX, p.rElY, '#ff2e88');
    drawSeg(p.rElX, p.rElY, p.rHaX, p.rHaY, '#ff2e88');
    drawSeg(p.rHipX, p.rHipY, p.rKnX, p.rKnY, '#ff2e88');
    drawSeg(p.rKnX, p.rKnY, p.rFoX, p.rFoY, '#ff2e88');

    const nodes = [
      [p.headX, p.headY, '#00f0ff'],
      [p.lShX, p.lShY, '#00f0ff'], [p.lElX, p.lElY, '#00f0ff'], [p.lHaX, p.lHaY, '#00f0ff'],
      [p.lHipX, p.lHipY, '#00f0ff'], [p.lKnX, p.lKnY, '#00f0ff'], [p.lFoX, p.lFoY, '#00f0ff'],
      [p.rShX, p.rShY, '#ff2e88'], [p.rElX, p.rElY, '#ff2e88'], [p.rHaX, p.rHaY, '#ff2e88'],
      [p.rHipX, p.rHipY, '#ff2e88'], [p.rKnX, p.rKnY, '#ff2e88'], [p.rFoX, p.rFoY, '#ff2e88']
    ];
    for (const [nx, ny, col] of nodes) {
      ctx.save();
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = col;
      ctx.lineWidth = 2;
      ctx.shadowColor = col;
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.arc(px(nx), py(ny), 3.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (showLabels) {
      drawMicroTag(ctx, px(p.headX) + 14, py(p.headY) - 6, `YAW ${Math.round((p.yaw || 0) * 57.3)}°`, '#00f0ff');
      drawMicroTag(ctx, px(p.rHaX) + 10, py(p.rHaY), `RH ${Math.round(p.rHaX)},${Math.round(p.rHaY)}`, '#ff2e88');
      drawMicroTag(ctx, px(p.lHaX) - 68, py(p.lHaY), `LH ${Math.round(p.lHaX)},${Math.round(p.lHaY)}`, '#00f0ff');
    }
  }

  // Render Right Pane: Authentic Miami Night Out Neon Club Stage + 3-Dancer Crew
  function renderMiamiCrewStage(canvas, state) {
    const { w, h, dpr } = syncCanvasSize(canvas);
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    const beatFloat = state.danceBeats || 0;
    const beatPhase = ((beatFloat % 1) + 1) % 1;
    const beatInBar = ((Math.floor(beatFloat) % 4) + 4) % 4;
    const beatPulse = Math.pow(1 - beatPhase, 2.4);

    // 1. Club backdrop gradient
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#040812');
    bg.addColorStop(0.68, '#081022');
    bg.addColorStop(1, '#050914');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // 2. Beat-reactive volumetric Miami club light beams
    const floorY = h * 0.84;
    if (state.clubFx) {
      const beams = [
        { sx: w * 0.14, tx: w * 0.30, col: '0, 240, 255', phase: 0 },
        { sx: w * 0.34, tx: w * 0.50, col: '0, 240, 255', phase: 1.2 },
        { sx: w * 0.66, tx: w * 0.50, col: '255, 46, 136', phase: 2.3 },
        { sx: w * 0.86, tx: w * 0.72, col: '255, 46, 136', phase: 3.1 }
      ];
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const bm of beams) {
        const sweep = Math.sin(beatFloat * 0.7 + bm.phase) * w * 0.06;
        const alpha = 0.09 + beatPulse * 0.09;
        const grad = ctx.createLinearGradient(bm.sx, 0, bm.tx + sweep, floorY);
        grad.addColorStop(0, `rgba(${bm.col}, ${alpha * 1.9})`);
        grad.addColorStop(1, `rgba(${bm.col}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(bm.sx - 10, 0);
        ctx.lineTo(bm.sx + 10, 0);
        ctx.lineTo(bm.tx + sweep + w * 0.13, floorY + 20);
        ctx.lineTo(bm.tx + sweep - w * 0.13, floorY + 20);
        ctx.closePath();
        ctx.fill();

        // Ceiling lamp source dot
        ctx.fillStyle = `rgba(${bm.col}, 0.9)`;
        ctx.beginPath();
        ctx.arc(bm.sx, 12, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 3. Perspective neon dance-floor grid
    ctx.save();
    ctx.strokeStyle = `rgba(0, 240, 255, ${0.14 + beatPulse * 0.08})`;
    ctx.lineWidth = 1;
    const horizonY = floorY - h * 0.11;
    for (let i = 0; i <= 5; i++) {
      const t = i / 5;
      const y = horizonY + (h - horizonY) * (t * t);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    for (let i = -5; i <= 5; i++) {
      const topX = w * 0.5 + i * (w * 0.08);
      const botX = w * 0.5 + i * (w * 0.22);
      ctx.beginPath();
      ctx.moveTo(topX, horizonY);
      ctx.lineTo(botX, h);
      ctx.stroke();
    }
    ctx.restore();

    // 4. Draw Miami Night Out Stick-Figure Crew (3 dancers or Solo lead)
    const stageScale = Math.min(w / 540, h / 330);
    const activeSlots = state.crewMode ? CREW_SLOTS : [CREW_SLOTS[1]];

    for (const slot of activeSlots) {
      let pose;
      if (state.liveCameraPose) {
        // Real-time live camera mirroring onto all 3 crew members!
        pose = sampleDanceClip(
          { bars: 1, beats: 1, frames: [global.DancePoseMath.packPose(state.liveCameraPose)] },
          0,
          {
            energy: state.energy,
            looseness: slot.id === 1 ? state.looseness * 0.35 : state.looseness,
            driftSeed: slot.driftSeed,
            floorLock: state.floorLock,
            mirror: state.mirror,
            smoothing: 0
          }
        );
      } else {
        pose = sampleDanceClip(state.activeClip, beatFloat, {
          energy: state.energy,
          smoothing: state.smoothing,
          looseness: slot.id === 1 ? state.looseness * 0.45 : state.looseness,
          driftSeed: slot.driftSeed,
          floorLock: state.floorLock,
          mirror: state.mirror
        });
      }

      const s = slot.scale * stageScale;
      const baseCx = w * slot.xFrac;
      drawNeonStickDancer(ctx, pose, baseCx, floorY, s, slot, beatPhase, beatInBar);
    }

    ctx.restore();
  }

  function drawNeonStickDancer(ctx, p, baseCx, floorY, s, slot, beatPhase, beatInBar) {
    const px = (x) => baseCx + x * s;
    const py = (y) => floorY + y * s;

    const kickPunch = Math.pow(1 - beatPhase, 2.8);
    const handFlash = beatInBar === 0 ? kickPunch : kickPunch * 0.55;
    const showFace = Math.cos(p.yaw || 0) >= -0.15;
    const spinSin = Math.sin(p.yaw || 0);
    const spinCos = Math.cos(p.yaw || 0);

    // Soft neon ground reflection halo under feet
    ctx.save();
    const refl = ctx.createRadialGradient(px(p.hipX), floorY + 2 * s, 2, px(p.hipX), floorY + 2 * s, 54 * s);
    refl.addColorStop(0, slot.glow.replace(/[\d.]+\)$/, '0.32)'));
    refl.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = refl;
    ctx.beginPath();
    ctx.ellipse(px(p.hipX), floorY + 2 * s, 54 * s, 11 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const drawArm = (shX, shY, elX, elY, haX, haY) => {
      ctx.save();
      ctx.strokeStyle = '#f5f8ff';
      ctx.lineWidth = 4.6 * s;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = slot.glow;
      ctx.shadowBlur = 12 * s;
      ctx.beginPath();
      ctx.moveTo(px(shX), py(shY));
      ctx.lineTo(px(elX), py(elY));
      ctx.lineTo(px(haX), py(haY));
      ctx.stroke();

      // Beat-flashing hand orb (signature Miami Night Out detail)
      const handR = (5.4 + handFlash * 3.6) * s;
      ctx.fillStyle = beatInBar === 0 ? '#ffc323' : slot.color;
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = (1.6 + handFlash * 1.1) * s;
      ctx.shadowColor = beatInBar === 0 ? 'rgba(255, 195, 35, 0.9)' : slot.glow;
      ctx.shadowBlur = (10 + handFlash * 12) * s;
      ctx.beginPath();
      ctx.arc(px(haX), py(haY), handR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const drawBehindR = (p.rArmZ ?? 0.25) < -0.15;
    const drawBehindL = (p.lArmZ ?? 0.25) < -0.15;
    if (drawBehindR) drawArm(p.rShX, p.rShY, p.rElX, p.rElY, p.rHaX, p.rHaY);
    if (drawBehindL) drawArm(p.lShX, p.lShY, p.lElX, p.lElY, p.lHaX, p.lHaY);

    // Core Neon Stick Body (spine, shoulders, hips, legs & stylized neon shoes)
    ctx.save();
    ctx.strokeStyle = slot.color;
    ctx.lineWidth = 5.2 * s;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = slot.glow;
    ctx.shadowBlur = 15 * s;

    ctx.beginPath();
    // Spine + neck
    ctx.moveTo(px(p.hipX), py(p.hipY));
    ctx.lineTo(px(p.neckX), py(p.neckY));
    // Shoulders
    ctx.moveTo(px(p.lShX), py(p.lShY));
    ctx.lineTo(px(p.rShX), py(p.rShY));
    // Pelvis bar
    ctx.moveTo(px(p.lHipX), py(p.lHipY));
    ctx.lineTo(px(p.rHipX), py(p.rHipY));
    // Legs
    ctx.moveTo(px(p.rHipX), py(p.rHipY));
    ctx.lineTo(px(p.rKnX), py(p.rKnY));
    ctx.lineTo(px(p.rFoX), py(p.rFoY));
    ctx.moveTo(px(p.lHipX), py(p.lHipY));
    ctx.lineTo(px(p.lKnX), py(p.lKnY));
    ctx.lineTo(px(p.lFoX), py(p.lFoY));
    ctx.stroke();

    // Stylized neon sneaker foot accents
    ctx.lineWidth = 3.8 * s;
    ctx.beginPath();
    ctx.moveTo(px(p.rFoX) - 4 * s, py(p.rFoY));
    ctx.lineTo(px(p.rFoX) + 12 * s, py(p.rFoY));
    ctx.moveTo(px(p.lFoX) + 4 * s, py(p.lFoY));
    ctx.lineTo(px(p.lFoX) - 12 * s, py(p.lFoY));
    ctx.stroke();
    ctx.restore();

    if (!drawBehindR) drawArm(p.rShX, p.rShY, p.rElX, p.rElY, p.rHaX, p.rHaY);
    if (!drawBehindL) drawArm(p.lShX, p.lShY, p.lElX, p.lElY, p.lHaX, p.lHaY);

    // Smiling Head (matches drawStickDancer gold face + neon stroke + spin facing)
    const headR = 21.5 * s;
    const hx = px(p.headX);
    const hy = py(p.headY);

    ctx.save();
    ctx.fillStyle = slot.id === 1 ? '#ffc323' : '#131d2f';
    ctx.strokeStyle = slot.color;
    ctx.lineWidth = 3.2 * s;
    ctx.shadowColor = slot.glow;
    ctx.shadowBlur = 14 * s;
    ctx.beginPath();
    ctx.arc(hx, hy, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    if (showFace) {
      const faceCol = slot.id === 1 ? '#141822' : slot.color;
      const shiftX = clamp(spinSin * 11, -9, 9) * s;
      const eyeSpread = 7.2 * s * Math.max(0.28, Math.abs(spinCos));
      ctx.save();
      ctx.fillStyle = faceCol;
      ctx.beginPath();
      ctx.arc(hx + shiftX - eyeSpread, hy - 4 * s, 2.5 * s, 0, Math.PI * 2);
      ctx.arc(hx + shiftX + eyeSpread, hy - 4 * s, 2.5 * s, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = faceCol;
      ctx.lineWidth = 2.4 * s;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(hx + shiftX, hy + 2.5 * s, 8.8 * s * Math.max(0.4, Math.abs(spinCos)), 0.16 * Math.PI, 0.84 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }
  }

  // Render Bottom DJ Waveform + Beat Grid + Draggable Gold IN/OUT Brackets
  function renderWaveformTimeline(canvas, state) {
    const { w, h, dpr } = syncCanvasSize(canvas);
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    ctx.fillStyle = '#060a11';
    ctx.fillRect(0, 0, w, h);

    const wave = state.waveform;
    const midY = h * 0.56;
    const maxAmp = h * 0.38;
    const inX = state.inFrac * w;
    const outX = state.outFrac * w;

    // Subtle highlighted loop region
    ctx.fillStyle = 'rgba(0, 240, 255, 0.06)';
    ctx.fillRect(inX, 0, Math.max(2, outX - inX), h);

    // Draw dual-color cyan / pink DJ waveform bars
    if (wave && wave.length > 0) {
      const barCount = Math.min(wave.length, Math.floor(w / 3));
      const step = w / barCount;
      for (let i = 0; i < barCount; i++) {
        const idx = Math.floor((i / barCount) * wave.length);
        const amp = wave[idx];
        const x = i * step + step * 0.5;
        const inside = x >= inX && x <= outX;
        const barH = Math.max(3, amp * maxAmp);

        ctx.strokeStyle = inside
          ? (i % 2 === 0 ? 'rgba(0, 240, 255, 0.88)' : 'rgba(255, 46, 136, 0.85)')
          : 'rgba(110, 134, 168, 0.28)';
        ctx.lineWidth = Math.max(1.5, step * 0.58);
        ctx.beginPath();
        ctx.moveTo(x, midY - barH);
        ctx.lineTo(x, midY + barH);
        ctx.stroke();
      }
    }

    // Center axis hairline
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, midY);
    ctx.lineTo(w, midY);
    ctx.stroke();

    // Beat grid lines inside the IN..OUT loop region
    const bars = state.bars || 4;
    const totalBeats = bars * 4;
    const loopW = Math.max(10, outX - inX);
    ctx.font = '700 10px "JetBrains Mono", monospace';
    for (let b = 0; b <= totalBeats; b++) {
      const x = inX + (b / totalBeats) * loopW;
      const isBar = b % 4 === 0;
      ctx.strokeStyle = isBar ? 'rgba(255, 255, 255, 0.36)' : 'rgba(255, 255, 255, 0.10)';
      ctx.lineWidth = isBar ? 1.2 : 1;
      ctx.beginPath();
      ctx.moveTo(x, isBar ? 0 : 18);
      ctx.lineTo(x, h);
      ctx.stroke();

      if (isBar && b < totalBeats) {
        ctx.fillStyle = 'rgba(220, 236, 255, 0.82)';
        ctx.fillText(`BAR ${b / 4 + 1}`, x + 5, 13);
      }
    }

    // Dim out-of-loop regions cleanly
    ctx.fillStyle = 'rgba(4, 7, 13, 0.55)';
    ctx.fillRect(0, 0, inX, h);
    ctx.fillRect(outX, 0, w - outX, h);

    // Draggable Gold IN / OUT bracket handles (generous touch size for iPad!)
    const drawHandle = (x, label, isLeft) => {
      ctx.save();
      ctx.strokeStyle = '#ffc323';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();

      const hw = 16;
      const hh = 34;
      const hx = isLeft ? x : x - hw;
      const hy = (h - hh) * 0.5;
      ctx.fillStyle = '#ffc323';
      ctx.shadowColor = 'rgba(255, 195, 35, 0.55)';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.roundRect(hx, hy, hw, hh, 4);
      ctx.fill();

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#10141f';
      ctx.font = '800 10px "JetBrains Mono", monospace';
      ctx.fillText(label, hx + 4, hy + 21);
      ctx.restore();
    };

    drawHandle(inX, '‹', true);
    drawHandle(outX, '›', false);

    // Live Playhead Needle
    const playFrac = inX + (state.loopProgress || 0) * loopW;
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.shadowColor = 'rgba(255, 255, 255, 0.85)';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.moveTo(playFrac, 0);
    ctx.lineTo(playFrac, h);
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }

  global.DanceStagePreview = {
    renderTrackerPane,
    renderMiamiCrewStage,
    renderWaveformTimeline,
    getVideoFitRect
  };
})(window);
