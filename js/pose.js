// Inläsning av MediaPipe Pose Landmarker (körs helt i webbläsaren, inget skickas till någon server).

const VERSION = '1.4.0';
const BUNDLE = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/vision_bundle.mjs`;
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const MODELS = {
  lite: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task',
  full: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
  heavy: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task',
};

export async function createPoseLandmarker(model = 'full', onStatus = () => {}) {
  onStatus('Laddar MediaPipe…');
  const { FilesetResolver, PoseLandmarker } = await import(BUNDLE);
  const fileset = await FilesetResolver.forVisionTasks(WASM);
  const opts = (delegate) => ({
    baseOptions: { modelAssetPath: MODELS[model] || MODELS.full, delegate },
    runningMode: 'VIDEO',
    numPoses: 1,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
  onStatus('Laddar skelettmodell…');
  try {
    const lm = await PoseLandmarker.createFromOptions(fileset, opts('GPU'));
    lm.delegate = 'GPU';
    return lm;
  } catch (e) {
    console.warn('GPU misslyckades, använder CPU', e);
    const lm = await PoseLandmarker.createFromOptions(fileset, opts('CPU'));
    lm.delegate = 'CPU';
    return lm;
  }
}

/** Demoläge: ett "skelett" som läser färdiga landmärken för demovideon (simulerad spelare). */
export async function createDemoLandmarker(url = 'demo/demo-pose.json') {
  const data = await (await fetch(url)).json();
  return { demo: true, data, delegate: 'demo', modelName: 'demo', close() {} };
}

/** Kör modellen på aktuell videobild. Returnerar landmärken i pixlar eller null. */
export function detect(landmarker, video, timestampMs, mediaTime = video.currentTime) {
  if (landmarker.demo) {
    const d = landmarker.data;
    const f = d.frames[Math.min(d.frames.length - 1, Math.max(0, Math.round(mediaTime * d.fps)))];
    const sx = video.videoWidth / d.width, sy = video.videoHeight / d.height;
    return f ? f.map(([x, y, v]) => ({ x: x * sx, y: y * sy, v })) : null;
  }
  const res = landmarker.detectForVideo(video, timestampMs);
  const pose = res?.landmarks?.[0];
  if (!pose) return null;
  const w = video.videoWidth, h = video.videoHeight;
  return pose.map((p) => ({ x: p.x * w, y: p.y * h, v: p.visibility ?? 1 }));
}
