// Miami Dance Lab — Client-Side MediaPipe Pose Landmarker + iPad-Safe Video Scanner & Live Camera
// Uses an offscreen canvas bridge to avoid iOS/iPadOS Safari WebGL video-texture bugs.

(function (global) {
  const MEDIAPIPE_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/+esm';
  const MEDIAPIPE_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
  const MODEL_URLS = {
    lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
    full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/1/pose_landmarker_full.task'
  };

  let visionModule = null;
  let filesetResolver = null;
  const cachedLandmarkers = {};

  async function loadVisionModule() {
    if (!visionModule) {
      visionModule = await import(MEDIAPIPE_CDN);
    }
    if (!filesetResolver) {
      filesetResolver = await visionModule.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM);
    }
    return { vision: visionModule, fileset: filesetResolver };
  }

  async function getLandmarker(quality = 'lite', runningMode = 'IMAGE') {
    const key = `${quality}:${runningMode}`;
    if (cachedLandmarkers[key]) return cachedLandmarkers[key];

    const { vision, fileset } = await loadVisionModule();
    const modelAssetPath = MODEL_URLS[quality] || MODEL_URLS.lite;

    const createWithDelegate = async (delegate) => {
      return await vision.PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath, delegate },
        runningMode,
        numPoses: 3,
        minPoseDetectionConfidence: 0.42,
        minPosePresenceConfidence: 0.42,
        minTrackingConfidence: 0.42
      });
    };

    let instance;
    try {
      instance = await createWithDelegate('GPU');
    } catch (gpuErr) {
      console.warn('[DanceExtractor] GPU delegate unavailable, falling back to CPU:', gpuErr);
      instance = await createWithDelegate('CPU');
    }
    cachedLandmarkers[key] = instance;
    return instance;
  }

  // Pick the dancer closest to the user's tap lock (or previous tracked hip center)
  function pickTrackedPose(result, prevAnchorNorm) {
    if (!result || !Array.isArray(result.landmarks) || result.landmarks.length === 0) {
      return null;
    }
    if (result.landmarks.length === 1 || !prevAnchorNorm) {
      const lm2d = result.landmarks[0];
      const lm3d = result.worldLandmarks ? result.worldLandmarks[0] : null;
      const hipX = (lm2d[23].x + lm2d[24].x) * 0.5;
      const hipY = (lm2d[23].y + lm2d[24].y) * 0.5;
      return { lm2d, lm3d, anchor: { x: hipX, y: hipY } };
    }

    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < result.landmarks.length; i++) {
      const lm = result.landmarks[i];
      const hx = (lm[23].x + lm[24].x) * 0.5;
      const hy = (lm[23].y + lm[24].y) * 0.5;
      const d = Math.hypot(hx - prevAnchorNorm.x, hy - prevAnchorNorm.y);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    const lm2d = result.landmarks[bestIdx];
    const lm3d = result.worldLandmarks ? result.worldLandmarks[bestIdx] : null;
    return {
      lm2d,
      lm3d,
      anchor: {
        x: (lm2d[23].x + lm2d[24].x) * 0.5,
        y: (lm2d[23].y + lm2d[24].y) * 0.5
      }
    };
  }

  function seekVideoSafe(video, targetSec, timeoutMs = 1500) {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        video.removeEventListener('seeked', onSeeked);
        clearTimeout(timer);
        resolve();
      };
      const onSeeked = () => finish();
      const timer = setTimeout(finish, timeoutMs);
      video.addEventListener('seeked', onSeeked, { once: true });
      try {
        video.currentTime = Math.max(0, Math.min(video.duration || targetSec, targetSec));
      } catch (_) {
        finish();
      }
    });
  }

  // Deterministically scan video frames between inTime and outTime using MediaPipe IMAGE mode
  // via an offscreen canvas (reliable on iPad Safari & Desktop Chrome/Firefox/Safari).
  async function scanVideoLoop(videoEl, options) {
    const {
      inTime,
      outTime,
      bars = 4,
      quality = 'lite',
      targetLockNorm = null,
      clipName = 'EXTRACTED_LOOP',
      onProgress,
      onFramePreview,
      shouldCancel
    } = options;

    if (onProgress) onProgress(0.02, 'LOADING MEDIAPIPE AI...', `Loading ${quality.toUpperCase()} pose model`);
    const landmarker = await getLandmarker(quality, 'IMAGE');
    if (shouldCancel && shouldCancel()) return null;

    const wasPlaying = !videoEl.paused;
    videoEl.pause();

    const vw = videoEl.videoWidth || 640;
    const vh = videoEl.videoHeight || 360;
    const aspect = vw / Math.max(1, vh);
    const maxDim = quality === 'full' ? 640 : 480;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    const offCanvas = document.createElement('canvas');
    offCanvas.width = Math.max(64, Math.round(vw * scale));
    offCanvas.height = Math.max(64, Math.round(vh * scale));
    const offCtx = offCanvas.getContext('2d', { willReadFrequently: true });

    // Sample ~24 fps across the loop window (capped reasonably for fast iPad extraction)
    const span = Math.max(0.4, outTime - inTime);
    const targetFps = 22;
    const totalFrames = Math.max(24, Math.min(240, Math.round(span * targetFps)));

    const rawSamples = [];
    let anchor = targetLockNorm ? { x: targetLockNorm.x, y: targetLockNorm.y } : null;

    for (let i = 0; i <= totalFrames; i++) {
      if (shouldCancel && shouldCancel()) return null;
      const frac = i / totalFrames;
      const t = inTime + frac * span;

      await seekVideoSafe(videoEl, t);
      offCtx.drawImage(videoEl, 0, 0, offCanvas.width, offCanvas.height);

      const res = landmarker.detect(offCanvas);
      const picked = pickTrackedPose(res, anchor);
      if (picked) {
        anchor = picked.anchor;
        const mnoPose = global.DancePoseMath.retargetLandmarksToMNO(picked.lm2d, picked.lm3d, aspect);
        if (mnoPose) {
          rawSamples.push({ t, pose: mnoPose });
          if (onFramePreview) onFramePreview(picked.lm2d, mnoPose, t);
        }
      }

      if (onProgress) {
        const pct = 0.08 + frac * 0.88;
        onProgress(pct, 'EXTRACTING DANCE MOTION...', `Frame ${i + 1} / ${totalFrames + 1} (${rawSamples.length} tracked)`);
      }

      // Yield briefly to keep iPad UI responsive
      if (i % 3 === 0) {
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    if (rawSamples.length < 4) {
      throw new Error('Could not detect a full dancer in that slice. Try a clip with the full body visible.');
    }

    if (onProgress) onProgress(0.98, 'QUANTIZING TO BEAT GRID...', `Building ${bars}-bar Miami Night Out loop`);
    const clip = global.DancePoseMath.buildDanceClip(rawSamples, {
      id: clipName,
      name: clipName.replace(/_/g, ' '),
      bars,
      inTime,
      outTime,
      samplesPerBeat: 16
    });

    if (wasPlaying) {
      videoEl.currentTime = inTime;
      videoEl.play().catch(() => {});
    }
    return clip;
  }

  // Extract a visual audio waveform envelope from a local video File using Web Audio API
  async function extractAudioWaveform(file, numBins = 240) {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx || file.size > 90 * 1024 * 1024) return null;
      const buf = await file.arrayBuffer();
      const ctx = new AudioCtx();
      const audio = await ctx.decodeAudioData(buf.slice(0));
      const chan = audio.getChannelData(0);
      const step = Math.max(1, Math.floor(chan.length / numBins));
      const out = new Float32Array(numBins);
      let maxVal = 0.001;
      for (let i = 0; i < numBins; i++) {
        const start = i * step;
        const end = Math.min(chan.length, start + step);
        let peak = 0;
        const stride = Math.max(1, Math.floor((end - start) / 64));
        for (let j = start; j < end; j += stride) {
          const a = Math.abs(chan[j]);
          if (a > peak) peak = a;
        }
        out[i] = peak;
        if (peak > maxVal) maxVal = peak;
      }
      for (let i = 0; i < numBins; i++) {
        out[i] = Math.pow(out[i] / maxVal, 0.78);
      }
      ctx.close().catch(() => {});
      return out;
    } catch (err) {
      console.warn('[DanceExtractor] Audio waveform decode fallback:', err);
      return null;
    }
  }

  global.DancePoseExtractor = {
    getLandmarker,
    pickTrackedPose,
    scanVideoLoop,
    extractAudioWaveform
  };
})(window);
