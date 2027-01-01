// Miami Dance Lab — Main Controller (Beat Clock, iPad Touch Timeline, Video/Camera Pipeline & Export)

(function () {
  const { sampleDanceClip, buildDanceClip, retargetLandmarksToMNO, clamp } = window.DancePoseMath;
  const { createBuiltInPresets, generateDemoWaveform } = window.DancePresets;
  const { renderTrackerPane, renderMiamiCrewStage, renderWaveformTimeline, getVideoFitRect } = window.DanceStagePreview;
  const { getLandmarker, pickTrackedPose, scanVideoLoop, extractAudioWaveform } = window.DancePoseExtractor;

  const STORAGE_KEY = 'miami_dance_lab_saved_clips_v1';

  // DOM References
  const el = {
    video: document.getElementById('source-video'),
    trackerCanvas: document.getElementById('tracker-overlay'),
    stageCanvas: document.getElementById('stage-preview'),
    waveCanvas: document.getElementById('waveform-canvas'),
    dropZone: document.getElementById('video-drop-zone'),
    dropHint: document.getElementById('drop-hint-banner'),
    btnDropBrowse: document.getElementById('btn-drop-browse'),
    fileInput: document.getElementById('video-file-input'),
    jsonFileInput: document.getElementById('json-file-input'),
    clipNameLabel: document.getElementById('clip-name-label'),
    bpmValue: document.getElementById('bpm-value'),
    btnBpmDown: document.getElementById('btn-bpm-down'),
    btnBpmUp: document.getElementById('btn-bpm-up'),
    btnBpmTap: document.getElementById('btn-bpm-tap'),
    barBtns: Array.from(document.querySelectorAll('.bar-btn')),
    btnExtractLoop: document.getElementById('btn-extract-loop'),
    btnExportJson: document.getElementById('btn-export-json'),
    btnLiveCamera: document.getElementById('btn-live-camera'),
    btnModelQuality: document.getElementById('btn-model-quality'),
    btnToggleLabels: document.getElementById('btn-toggle-labels'),
    btnCrewMode: document.getElementById('btn-crew-mode'),
    btnStageLights: document.getElementById('btn-stage-lights'),
    trackerModeBadge: document.getElementById('tracker-mode-badge'),
    stageClipTag: document.getElementById('stage-clip-tag'),
    beatLeds: Array.from(document.querySelectorAll('.beat-led')),
    loopTimeReadout: document.getElementById('loop-time-readout'),
    btnPlayToggle: document.getElementById('btn-play-toggle'),
    playIcon: document.getElementById('play-icon'),
    btnJumpStart: document.getElementById('btn-jump-start'),
    btnStepBack: document.getElementById('btn-step-back'),
    btnStepFwd: document.getElementById('btn-step-fwd'),
    sliderSmoothing: document.getElementById('slider-smoothing'),
    sliderEnergy: document.getElementById('slider-energy'),
    sliderLooseness: document.getElementById('slider-looseness'),
    valSmoothing: document.getElementById('val-smoothing'),
    valEnergy: document.getElementById('val-energy'),
    valLooseness: document.getElementById('val-looseness'),
    btnFloorLock: document.getElementById('btn-floor-lock'),
    btnMirror: document.getElementById('btn-mirror'),
    presetChips: document.getElementById('preset-chips'),
    statusReadout: document.getElementById('status-readout'),
    btnImportJson: document.getElementById('btn-import-json'),
    scanOverlay: document.getElementById('scan-progress-overlay'),
    scanTitle: document.getElementById('scan-status-title'),
    scanSub: document.getElementById('scan-status-sub'),
    scanBarFill: document.getElementById('scan-bar-fill'),
    scanPercent: document.getElementById('scan-percent'),
    btnCancelScan: document.getElementById('btn-cancel-scan'),
    cameraHud: document.getElementById('camera-hud'),
    cameraStatusText: document.getElementById('camera-status-text'),
    btnRecordCam: document.getElementById('btn-record-cam'),
    btnStopCam: document.getElementById('btn-stop-cam'),
    exportModal: document.getElementById('export-modal'),
    btnCloseModal: document.getElementById('btn-close-modal'),
    exportClipName: document.getElementById('export-clip-name'),
    exportStatsBox: document.getElementById('export-stats-box'),
    jsonPreviewCode: document.getElementById('json-preview-code'),
    btnSavePreset: document.getElementById('btn-save-preset'),
    btnCopyJson: document.getElementById('btn-copy-json'),
    btnShareJson: document.getElementById('btn-share-json'),
    btnDownloadJson: document.getElementById('btn-download-json'),
    toast: document.getElementById('toast')
  };

  // Core Application State
  const presets = createBuiltInPresets();
  const savedClips = loadSavedClipsFromStorage();

  const state = {
    sourceMode: 'demo', // 'demo' | 'video' | 'camera'
    videoEl: el.video,
    videoUrl: null,
    videoDuration: 7.74,
    clipFileName: 'shuffle_demo.clip',
    activeClip: presets[0],
    bpm: presets[0].sourceBpm,
    bars: presets[0].bars,
    isPlaying: true,
    danceBeats: 0,
    lastFrameMs: performance.now(),
    inFrac: 0.0,
    outFrac: 1.0,
    waveform: generateDemoWaveform(240, 1),
    smoothing: 0.42,
    energy: 1.15,
    looseness: 0.35,
    floorLock: true,
    mirror: false,
    crewMode: true,
    clubFx: true,
    showNodeLabels: true,
    modelQuality: 'lite',
    liveLandmarks: null,
    liveCameraPose: null,
    currentDemoPose: null,
    targetLockNorm: null,
    isScanning: false,
    cancelScanFlag: false,
    // Live Camera Recording
    camStream: null,
    camLandmarker: null,
    camCanvas: document.createElement('canvas'),
    camLastTs: 0,
    camRecording: false,
    camRecStartMs: 0,
    camRecSamples: [],
    // Tap Tempo
    tapTimes: []
  };

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.add('hidden'), 2600);
  }

  function loadSavedClipsFromStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((c) => c && Array.isArray(c.frames)) : [];
    } catch (_) {
      return [];
    }
  }

  function persistSavedClips() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedClips.slice(0, 12)));
    } catch (_) {
      // Ignore storage quota errors on private browsing
    }
  }

  function getAllClips() {
    return presets.concat(savedClips);
  }

  function renderPresetChips() {
    el.presetChips.innerHTML = '';
    for (const clip of getAllClips()) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'preset-chip' + (state.activeClip && state.activeClip.id === clip.id ? ' active' : '');
      btn.textContent = clip.name;
      btn.addEventListener('click', () => {
        stopCameraIfActive();
        state.sourceMode = 'demo';
        el.video.classList.remove('visible');
        el.video.pause();
        el.btnExtractLoop.classList.add('hidden');
        el.dropHint.classList.remove('hidden');
        state.liveLandmarks = null;
        state.liveCameraPose = null;
        selectClip(clip, true);
      });
      el.presetChips.appendChild(btn);
    }
  }

  function selectClip(clip, resetLoopBounds = false) {
    state.activeClip = clip;
    state.bars = clip.bars || 4;
    state.bpm = clip.sourceBpm || 124;
    state.danceBeats = 0;
    if (resetLoopBounds) {
      state.inFrac = 0;
      state.outFrac = 1;
      state.videoDuration = ((state.bars * 4) / state.bpm) * 60;
      state.waveform = generateDemoWaveform(240, clip.id.length + state.bpm);
      state.clipFileName = `${clip.id.toLowerCase()}.clip`;
    }
    syncUI();
  }

  function syncUI() {
    el.clipNameLabel.textContent = state.clipFileName;
    el.bpmValue.textContent = String(Math.round(state.bpm));
    el.barBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.bars) === state.bars));
    el.btnPlayToggle.classList.toggle('playing', state.isPlaying);
    el.playIcon.textContent = state.isPlaying ? '❚❚' : '▶';
    el.valSmoothing.textContent = `${Math.round(state.smoothing * 100)}%`;
    el.valEnergy.textContent = `${state.energy.toFixed(2)}x`;
    el.valLooseness.textContent = `${Math.round(state.looseness * 100)}%`;
    el.btnFloorLock.classList.toggle('active', state.floorLock);
    el.btnFloorLock.setAttribute('aria-checked', String(state.floorLock));
    el.btnMirror.classList.toggle('active', state.mirror);
    el.btnMirror.setAttribute('aria-checked', String(state.mirror));
    el.btnCrewMode.classList.toggle('active', state.crewMode);
    el.btnCrewMode.textContent = state.crewMode ? 'CREW ×3' : 'SOLO ×1';
    el.btnStageLights.classList.toggle('active', state.clubFx);
    el.btnToggleLabels.classList.toggle('active', state.showNodeLabels);
    el.btnModelQuality.textContent = state.modelQuality === 'full' ? 'FULL AI' : 'LITE AI';
    el.btnModelQuality.classList.toggle('active', state.modelQuality === 'full');
    el.btnLiveCamera.classList.toggle('active', state.sourceMode === 'camera');

    if (state.isScanning) {
      el.trackerModeBadge.textContent = 'SCANNING AI';
      el.trackerModeBadge.classList.add('scanning');
    } else if (state.sourceMode === 'camera') {
      el.trackerModeBadge.textContent = state.camRecording ? '● REC LIVE' : 'LIVE CAMERA';
      el.trackerModeBadge.classList.toggle('scanning', state.camRecording);
    } else if (state.sourceMode === 'video') {
      el.trackerModeBadge.textContent = 'VIDEO READY';
      el.trackerModeBadge.classList.remove('scanning');
    } else {
      el.trackerModeBadge.textContent = 'DEMO LOOP';
      el.trackerModeBadge.classList.remove('scanning');
    }

    const clip = state.activeClip;
    const frameCount = clip && clip.frames ? clip.frames.length : 0;
    const spb = clip && clip.samplesPerBeat ? clip.samplesPerBeat : 16;
    el.stageClipTag.textContent = `${clip ? clip.name : 'CUSTOM'} • ${state.bars} BARS`;
    el.statusReadout.textContent = `OUTPUT: MNO DANCE JSON v1 • ${spb} SAMPLES/BEAT • ${frameCount} FRAMES • ${Math.round(state.bpm)} BPM`;

    const dur = state.videoDuration || ((state.bars * 4) / state.bpm) * 60;
    const inSec = state.inFrac * dur;
    const outSec = state.outFrac * dur;
    el.loopTimeReadout.textContent = `IN ${inSec.toFixed(2)}s — OUT ${outSec.toFixed(2)}s (${state.bars} BARS)`;

    renderPresetChips();
  }

  // Video File Loader (supports iPad Photos/Files + Drag-and-Drop)
  async function handleVideoFile(file) {
    if (!file) return;
    stopCameraIfActive();

    if (state.videoUrl) URL.revokeObjectURL(state.videoUrl);
    state.videoUrl = URL.createObjectURL(file);
    state.clipFileName = file.name;
    state.sourceMode = 'video';
    state.liveLandmarks = null;
    state.liveCameraPose = null;
    state.targetLockNorm = null;

    el.video.src = state.videoUrl;
    el.video.classList.add('visible');
    el.dropHint.classList.add('hidden');
    el.btnExtractLoop.classList.remove('hidden');

    el.video.onloadedmetadata = async () => {
      const dur = Number.isFinite(el.video.duration) && el.video.duration > 0 ? el.video.duration : 8.0;
      state.videoDuration = dur;
      // Default slice: up to ~8 seconds (4 bars @ 120 BPM) from start
      const defaultSpan = Math.min(dur, ((state.bars * 4) / state.bpm) * 60);
      state.inFrac = 0;
      state.outFrac = clamp(defaultSpan / dur, 0.15, 1.0);
      el.video.currentTime = 0;
      el.video.play().catch(() => {});
      state.isPlaying = true;
      syncUI();
      showToast('Video loaded — set IN/OUT and tap SCAN LOOP');

      // Decode real audio waveform in background (gracefully keeps procedural fallback if silent)
      const wf = await extractAudioWaveform(file, 240);
      if (wf) {
        state.waveform = wf;
      }
    };
  }

  // Run MediaPipe Pose Extraction across IN..OUT loop
  async function runLoopExtraction() {
    if (state.sourceMode !== 'video' || state.isScanning) return;
    state.isScanning = true;
    state.cancelScanFlag = false;
    el.scanOverlay.classList.remove('hidden');
    el.scanBarFill.style.width = '4%';
    el.scanPercent.textContent = '4%';
    syncUI();

    const dur = state.videoDuration || el.video.duration || 8;
    const inTime = state.inFrac * dur;
    const outTime = Math.max(inTime + 0.5, state.outFrac * dur);
    const baseName = state.clipFileName.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9]+/g, '_').toUpperCase().slice(0, 22) || 'EXTRACTED_LOOP';

    try {
      const clip = await scanVideoLoop(el.video, {
        inTime,
        outTime,
        bars: state.bars,
        quality: state.modelQuality,
        targetLockNorm: state.targetLockNorm,
        clipName: baseName,
        shouldCancel: () => state.cancelScanFlag,
        onFramePreview: (lm2d, mnoPose) => {
          state.liveLandmarks = lm2d;
          state.currentDemoPose = mnoPose;
        },
        onProgress: (pct, title, sub) => {
          const p = Math.round(clamp(pct, 0, 1) * 100);
          el.scanBarFill.style.width = `${p}%`;
          el.scanPercent.textContent = `${p}%`;
          if (title) el.scanTitle.textContent = title;
          if (sub) el.scanSub.textContent = sub;
        }
      });

      if (clip) {
        state.activeClip = clip;
        state.bpm = clip.sourceBpm;
        state.danceBeats = 0;
        state.liveLandmarks = null;
        showToast(`Extracted ${clip.frames.length} frames (${clip.sourceBpm} BPM)`);
      }
    } catch (err) {
      console.error(err);
      showToast(err.message || 'Extraction failed — try a clearer clip');
    } finally {
      state.isScanning = false;
      el.scanOverlay.classList.add('hidden');
      syncUI();
    }
  }

  // Live Camera Mode (great for instant iPad testing — stand back and watch the Miami crew copy you!)
  async function startCameraMode() {
    if (state.sourceMode === 'camera') {
      stopCameraIfActive();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showToast('Camera requires HTTPS (GitHub Pages works great!)');
      return;
    }
    try {
      el.scanOverlay.classList.remove('hidden');
      el.scanTitle.textContent = 'STARTING LIVE CAMERA + AI...';
      el.scanSub.textContent = 'Allow camera access to mirror your moves live';
      el.scanBarFill.style.width = '35%';
      el.scanPercent.textContent = '35%';

      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 540 } },
        audio: false
      });
      state.camStream = stream;
      state.sourceMode = 'camera';
      state.mirror = true;
      el.video.srcObject = stream;
      el.video.classList.add('visible');
      el.dropHint.classList.add('hidden');
      el.btnExtractLoop.classList.add('hidden');
      el.cameraHud.classList.remove('hidden');
      await el.video.play();

      el.scanBarFill.style.width = '70%';
      el.scanPercent.textContent = '70%';
      state.camLandmarker = await getLandmarker(state.modelQuality, 'VIDEO');
      state.camLastTs = 0;

      el.scanOverlay.classList.add('hidden');
      syncUI();
      showToast('Live AI tracking on! Tap REC LOOP to capture a dance');
    } catch (err) {
      el.scanOverlay.classList.add('hidden');
      stopCameraIfActive();
      showToast('Camera permission denied or unavailable');
      console.error(err);
    }
  }

  function stopCameraIfActive() {
    if (state.camStream) {
      for (const track of state.camStream.getTracks()) track.stop();
      state.camStream = null;
    }
    if (state.sourceMode === 'camera') {
      state.sourceMode = 'demo';
      el.video.srcObject = null;
      el.video.classList.remove('visible');
      el.cameraHud.classList.add('hidden');
      el.dropHint.classList.remove('hidden');
      state.liveLandmarks = null;
      state.liveCameraPose = null;
      state.camRecording = false;
      state.camRecSamples = [];
      el.btnRecordCam.classList.remove('recording');
      el.btnRecordCam.textContent = '● REC LOOP';
      syncUI();
    }
  }

  function toggleCameraRecording() {
    if (state.sourceMode !== 'camera') return;
    if (!state.camRecording) {
      state.camRecording = true;
      state.camRecStartMs = performance.now();
      state.camRecSamples = [];
      el.btnRecordCam.classList.add('recording');
      el.btnRecordCam.textContent = '■ STOP REC';
      syncUI();
      return;
    }

    // Finish recording and build loop
    finishCameraRecording();
  }

  function finishCameraRecording() {
    state.camRecording = false;
    el.btnRecordCam.classList.remove('recording');
    el.btnRecordCam.textContent = '● REC LOOP';

    if (state.camRecSamples.length < 6) {
      showToast('Record at least 1–2 seconds with full body in frame');
      syncUI();
      return;
    }

    try {
      const clip = buildDanceClip(state.camRecSamples, {
        id: `CAM_LOOP_${Date.now().toString().slice(-3)}`,
        name: `LIVE CAM ${state.bars}B`,
        bars: state.bars,
        samplesPerBeat: 16
      });
      stopCameraIfActive();
      state.activeClip = clip;
      state.bpm = clip.sourceBpm;
      state.danceBeats = 0;
      state.waveform = generateDemoWaveform(240, clip.frames.length);
      showToast(`Captured ${state.bars}-bar live dance loop!`);
      syncUI();
    } catch (err) {
      showToast(err.message || 'Could not build loop from recording');
    }
  }

  function tickCameraTracker(nowMs) {
    if (state.sourceMode !== 'camera' || !state.camLandmarker || el.video.readyState < 2) return;
    if (nowMs - state.camLastTs < 34) return; // ~30 fps cap for smooth iPad battery/thermals

    const vw = el.video.videoWidth || 640;
    const vh = el.video.videoHeight || 480;
    const scale = Math.min(1, 480 / Math.max(vw, vh));
    const cw = Math.max(64, Math.round(vw * scale));
    const ch = Math.max(64, Math.round(vh * scale));
    if (state.camCanvas.width !== cw || state.camCanvas.height !== ch) {
      state.camCanvas.width = cw;
      state.camCanvas.height = ch;
    }
    const ctx = state.camCanvas.getContext('2d');
    ctx.drawImage(el.video, 0, 0, cw, ch);

    const ts = Math.max(state.camLastTs + 1, Math.round(nowMs));
    state.camLastTs = ts;

    try {
      const res = state.camLandmarker.detectForVideo(state.camCanvas, ts);
      const picked = pickTrackedPose(res, state.targetLockNorm);
      if (picked) {
        state.liveLandmarks = picked.lm2d;
        const mnoPose = retargetLandmarksToMNO(picked.lm2d, picked.lm3d, vw / Math.max(1, vh));
        if (mnoPose) {
          state.liveCameraPose = mnoPose;
          if (state.camRecording) {
            const elapsedSec = (nowMs - state.camRecStartMs) / 1000;
            state.camRecSamples.push({ t: elapsedSec, pose: mnoPose });
            const targetSec = ((state.bars * 4) / state.bpm) * 60;
            el.cameraStatusText.textContent = `● RECORDING ${elapsedSec.toFixed(1)}s / ${targetSec.toFixed(1)}s (${state.bars} BARS)`;
            if (elapsedSec >= targetSec) {
              finishCameraRecording();
            }
          } else {
            el.cameraStatusText.textContent = 'LIVE TRACKING — STEP BACK & TAP REC LOOP';
          }
        }
      }
    } catch (err) {
      console.warn('[LiveCam] frame skip:', err);
    }
  }

  // Interactive Waveform Pointer Dragging (iPad Touch + Desktop Mouse)
  let waveDragMode = null; // 'in' | 'out' | 'scrub'
  function getWaveFracFromEvent(e) {
    const rect = el.waveCanvas.getBoundingClientRect();
    return clamp((e.clientX - rect.left) / Math.max(1, rect.width), 0, 1);
  }

  el.waveCanvas.addEventListener('pointerdown', (e) => {
    el.waveCanvas.setPointerCapture(e.pointerId);
    const rect = el.waveCanvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const inPx = state.inFrac * rect.width;
    const outPx = state.outFrac * rect.width;

    // Generous 28px touch grab radius for iPad fingers
    if (Math.abs(x - inPx) < 28) {
      waveDragMode = 'in';
    } else if (Math.abs(x - outPx) < 28) {
      waveDragMode = 'out';
    } else {
      waveDragMode = 'scrub';
      scrubToWaveFrac(getWaveFracFromEvent(e));
    }
  });

  el.waveCanvas.addEventListener('pointermove', (e) => {
    if (!waveDragMode) return;
    const frac = getWaveFracFromEvent(e);
    if (waveDragMode === 'in') {
      state.inFrac = clamp(frac, 0, state.outFrac - 0.08);
      recalcVideoLoopBpm();
      syncUI();
    } else if (waveDragMode === 'out') {
      state.outFrac = clamp(frac, state.inFrac + 0.08, 1);
      recalcVideoLoopBpm();
      syncUI();
    } else if (waveDragMode === 'scrub') {
      scrubToWaveFrac(frac);
    }
  });

  el.waveCanvas.addEventListener('pointerup', () => { waveDragMode = null; });
  el.waveCanvas.addEventListener('pointercancel', () => { waveDragMode = null; });

  function recalcVideoLoopBpm() {
    if (state.sourceMode !== 'video') return;
    const span = Math.max(0.4, (state.outFrac - state.inFrac) * state.videoDuration);
    state.bpm = clamp(Math.round(((state.bars * 4) / span) * 60), 60, 200);
  }

  function scrubToWaveFrac(frac) {
    const loopFrac = clamp((frac - state.inFrac) / Math.max(0.01, state.outFrac - state.inFrac), 0, 1);
    state.danceBeats = loopFrac * (state.bars * 4);
    if (state.sourceMode === 'video' && Number.isFinite(el.video.duration)) {
      el.video.currentTime = clamp(frac * el.video.duration, 0, el.video.duration);
    }
  }

  // Tap on source video pane to lock onto a specific dancer in a multi-person shot
  el.trackerCanvas.addEventListener('pointerdown', (e) => {
    if (state.sourceMode !== 'video' && state.sourceMode !== 'camera') return;
    const rect = el.trackerCanvas.getBoundingClientRect();
    const fit = getVideoFitRect(rect.width, rect.height, el.video.videoWidth || 1280, el.video.videoHeight || 720);
    const nx = clamp((e.clientX - rect.left - fit.x) / Math.max(1, fit.w), 0, 1);
    const ny = clamp((e.clientY - rect.top - fit.y) / Math.max(1, fit.h), 0, 1);
    state.targetLockNorm = { x: nx, y: ny };
    showToast('Locked tracker target on selected dancer');
  });

  // Drag & Drop video directly onto left pane
  el.dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.dropZone.classList.add('drag-over');
  });
  el.dropZone.addEventListener('dragleave', () => el.dropZone.classList.remove('drag-over'));
  el.dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    el.dropZone.classList.remove('drag-over');
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) handleVideoFile(file);
  });

  // Export Modal & iPad Share / Download Helpers
  function buildExportPayload() {
    const clip = state.activeClip;
    const rawName = (el.exportClipName.value || clip.name || 'MIAMI_DANCE').trim();
    const cleanId = rawName.toUpperCase().replace(/[^A-Z0-9_-]+/g, '_') || 'MIAMI_DANCE';
    // Bake current smoothing/energy/floorLock/mirror feel directly into exported frames!
    const totalBeats = state.bars * 4;
    const spb = clip.samplesPerBeat || 16;
    const count = totalBeats * spb;
    const bakedFrames = [];
    for (let i = 0; i < count; i++) {
      const b = i / spb;
      const pose = sampleDanceClip(clip, b, {
        energy: state.energy,
        smoothing: state.smoothing,
        floorLock: state.floorLock,
        mirror: state.mirror,
        looseness: 0
      });
      bakedFrames.push(window.DancePoseMath.packPose(pose));
    }

    return {
      schema: window.DancePoseMath.SCHEMA_VERSION,
      id: cleanId,
      name: rawName.toUpperCase(),
      bars: state.bars,
      beats: totalBeats,
      samplesPerBeat: spb,
      sourceBpm: Math.round(state.bpm),
      exportedAt: new Date().toISOString(),
      channels: window.DancePoseMath.CHANNELS.slice(),
      frames: bakedFrames
    };
  }

  function refreshExportPreview() {
    const payload = buildExportPayload();
    const jsonStr = JSON.stringify(payload);
    const kb = (new Blob([jsonStr]).size / 1024).toFixed(1);
    el.exportStatsBox.textContent = `${payload.bars} BARS • ${payload.frames.length} FRAMES • ${kb} KB`;
    const samplePreview = Object.assign({}, payload, {
      frames: [payload.frames[0], payload.frames[1], `... (${payload.frames.length - 2} more beat-locked frames)`]
    });
    el.jsonPreviewCode.textContent = JSON.stringify(samplePreview, null, 2);
    return { payload, jsonStr };
  }

  function openExportModal() {
    el.exportClipName.value = (state.activeClip && state.activeClip.id) || 'MIAMI_CLIP';
    if (navigator.share) {
      el.btnShareJson.classList.remove('hidden');
    }
    refreshExportPreview();
    el.exportModal.classList.remove('hidden');
  }

  // Event Bindings
  el.fileInput.addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) handleVideoFile(file);
    e.target.value = '';
  });
  el.btnDropBrowse.addEventListener('click', () => el.fileInput.click());

  el.btnBpmDown.addEventListener('click', () => { state.bpm = clamp(state.bpm - 1, 60, 200); syncUI(); });
  el.btnBpmUp.addEventListener('click', () => { state.bpm = clamp(state.bpm + 1, 60, 200); syncUI(); });
  el.btnBpmTap.addEventListener('click', () => {
    const now = performance.now();
    state.tapTimes = state.tapTimes.filter((t) => now - t < 2400);
    state.tapTimes.push(now);
    if (state.tapTimes.length >= 2) {
      let sum = 0;
      for (let i = 1; i < state.tapTimes.length; i++) sum += state.tapTimes[i] - state.tapTimes[i - 1];
      const avgMs = sum / (state.tapTimes.length - 1);
      state.bpm = clamp(Math.round(60000 / avgMs), 60, 200);
      syncUI();
    }
  });

  el.barBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.bars = Number(btn.dataset.bars) || 4;
      recalcVideoLoopBpm();
      syncUI();
    });
  });

  el.btnExtractLoop.addEventListener('click', runLoopExtraction);
  el.btnCancelScan.addEventListener('click', () => { state.cancelScanFlag = true; });
  el.btnLiveCamera.addEventListener('click', startCameraMode);
  el.btnRecordCam.addEventListener('click', toggleCameraRecording);
  el.btnStopCam.addEventListener('click', stopCameraIfActive);

  el.btnPlayToggle.addEventListener('click', () => {
    state.isPlaying = !state.isPlaying;
    if (state.sourceMode === 'video') {
      if (state.isPlaying) el.video.play().catch(() => {});
      else el.video.pause();
    }
    syncUI();
  });

  el.btnJumpStart.addEventListener('click', () => {
    state.danceBeats = 0;
    if (state.sourceMode === 'video') {
      el.video.currentTime = state.inFrac * (state.videoDuration || 1);
    }
  });

  el.btnStepBack.addEventListener('click', () => {
    const total = state.bars * 4;
    state.danceBeats = ((state.danceBeats - 0.25) % total + total) % total;
  });

  el.btnStepFwd.addEventListener('click', () => {
    const total = state.bars * 4;
    state.danceBeats = (state.danceBeats + 0.25) % total;
  });

  el.sliderSmoothing.addEventListener('input', (e) => { state.smoothing = Number(e.target.value) / 100; syncUI(); });
  el.sliderEnergy.addEventListener('input', (e) => { state.energy = Number(e.target.value) / 100; syncUI(); });
  el.sliderLooseness.addEventListener('input', (e) => { state.looseness = Number(e.target.value) / 100; syncUI(); });

  el.btnFloorLock.addEventListener('click', () => { state.floorLock = !state.floorLock; syncUI(); });
  el.btnMirror.addEventListener('click', () => { state.mirror = !state.mirror; syncUI(); });
  el.btnCrewMode.addEventListener('click', () => { state.crewMode = !state.crewMode; syncUI(); });
  el.btnStageLights.addEventListener('click', () => { state.clubFx = !state.clubFx; syncUI(); });
  el.btnToggleLabels.addEventListener('click', () => { state.showNodeLabels = !state.showNodeLabels; syncUI(); });
  el.btnModelQuality.addEventListener('click', () => {
    state.modelQuality = state.modelQuality === 'lite' ? 'full' : 'lite';
    syncUI();
    showToast(`AI tracker set to ${state.modelQuality.toUpperCase()} model`);
  });

  // Export & Import JSON wiring
  el.btnExportJson.addEventListener('click', openExportModal);
  el.btnCloseModal.addEventListener('click', () => el.exportModal.classList.add('hidden'));
  el.exportModal.addEventListener('click', (e) => {
    if (e.target === el.exportModal) el.exportModal.classList.add('hidden');
  });
  el.exportClipName.addEventListener('input', refreshExportPreview);

  el.btnSavePreset.addEventListener('click', () => {
    const { payload } = refreshExportPreview();
    const idx = savedClips.findIndex((c) => c.id === payload.id);
    if (idx >= 0) savedClips[idx] = payload;
    else savedClips.push(payload);
    persistSavedClips();
    state.activeClip = payload;
    renderPresetChips();
    showToast(`Saved "${payload.name}" to Lab Presets`);
  });

  el.btnCopyJson.addEventListener('click', async () => {
    const { jsonStr } = refreshExportPreview();
    try {
      await navigator.clipboard.writeText(jsonStr);
      showToast('Dance JSON copied to clipboard');
    } catch (_) {
      showToast('Select and copy from preview box');
    }
  });

  el.btnShareJson.addEventListener('click', async () => {
    const { payload, jsonStr } = refreshExportPreview();
    const filename = `${payload.id.toLowerCase()}.mno-dance.json`;
    try {
      const file = new File([jsonStr], filename, { type: 'application/json' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ title: payload.name, files: [file] });
      } else {
        await navigator.share({ title: payload.name, text: jsonStr });
      }
      showToast('Shared dance clip!');
    } catch (_) {
      // User canceled share sheet
    }
  });

  el.btnDownloadJson.addEventListener('click', () => {
    const { payload, jsonStr } = refreshExportPreview();
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${payload.id.toLowerCase()}.mno-dance.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    showToast(`Downloaded ${a.download}`);
  });

  el.btnImportJson.addEventListener('click', () => el.jsonFileInput.click());
  el.jsonFileInput.addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      if (!parsed || !Array.isArray(parsed.frames) || parsed.frames.length < 2) {
        throw new Error('Invalid MNO Dance JSON');
      }
      stopCameraIfActive();
      state.sourceMode = 'demo';
      el.video.classList.remove('visible');
      selectClip(parsed, true);
      showToast(`Loaded "${parsed.name || parsed.id}"`);
    } catch (err) {
      showToast('Could not read dance JSON file');
    }
    e.target.value = '';
  });

  // Main 60fps Animation Loop
  let lastBeatLed = -1;
  function tick(nowMs) {
    const dtSec = Math.min(0.1, Math.max(0, (nowMs - state.lastFrameMs) / 1000));
    state.lastFrameMs = nowMs;

    const totalLoopBeats = state.bars * 4;
    if (state.isPlaying && !state.isScanning) {
      state.danceBeats = (state.danceBeats + dtSec * (state.bpm / 60)) % totalLoopBeats;
    }

    // Keep source video looping tightly inside IN..OUT bracket when playing
    if (state.sourceMode === 'video' && state.isPlaying && !state.isScanning && Number.isFinite(el.video.duration) && el.video.duration > 0) {
      const inSec = state.inFrac * el.video.duration;
      const outSec = state.outFrac * el.video.duration;
      if (el.video.currentTime < inSec - 0.05 || el.video.currentTime >= outSec) {
        el.video.currentTime = inSec;
      }
    }

    // Live camera pose tracking when active
    if (state.sourceMode === 'camera') {
      tickCameraTracker(nowMs);
    }

    // Update Beat LEDs (1-2-3-4)
    const beatIdx = Math.floor(state.danceBeats) % 4;
    if (beatIdx !== lastBeatLed) {
      lastBeatLed = beatIdx;
      el.beatLeds.forEach((led, idx) => {
        led.classList.toggle('active', idx === beatIdx);
        led.classList.toggle('beat-one', idx === 0 && beatIdx === 0);
      });
    }

    // Evaluate demo/tracker pose for Left Pane
    if (!state.isScanning) {
      state.currentDemoPose = sampleDanceClip(state.activeClip, state.danceBeats, {
        energy: state.energy,
        smoothing: state.smoothing,
        floorLock: state.floorLock,
        mirror: state.mirror,
        looseness: 0
      });
    }

    const renderState = Object.assign({}, state, {
      loopProgress: (state.danceBeats % totalLoopBeats) / totalLoopBeats
    });

    renderTrackerPane(el.trackerCanvas, renderState);
    renderMiamiCrewStage(el.stageCanvas, renderState);
    renderWaveformTimeline(el.waveCanvas, renderState);

    requestAnimationFrame(tick);
  }

  // Boot
  syncUI();
  requestAnimationFrame(tick);
})();
