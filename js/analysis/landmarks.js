// MediaPipe Pose-index och val av kastarm.

export const LM = {
  NOSE: 0,
  L_EYE: 2, R_EYE: 5,
  L_EAR: 7, R_EAR: 8,
  L_SH: 11, R_SH: 12,
  L_EL: 13, R_EL: 14,
  L_WR: 15, R_WR: 16,
  L_INDEX: 19, R_INDEX: 20,
  L_HIP: 23, R_HIP: 24,
  L_KNEE: 25, R_KNEE: 26,
  L_ANK: 27, R_ANK: 28,
  L_HEEL: 29, R_HEEL: 30,
  L_FOOT: 31, R_FOOT: 32,
};

export const SIDE = {
  right: { sh: LM.R_SH, el: LM.R_EL, wr: LM.R_WR, idx: LM.R_INDEX, ear: LM.R_EAR, hip: LM.R_HIP, knee: LM.R_KNEE, ank: LM.R_ANK, heel: LM.R_HEEL, foot: LM.R_FOOT },
  left: { sh: LM.L_SH, el: LM.L_EL, wr: LM.L_WR, idx: LM.L_INDEX, ear: LM.L_EAR, hip: LM.L_HIP, knee: LM.L_KNEE, ank: LM.L_ANK, heel: LM.L_HEEL, foot: LM.L_FOOT },
};

export const SKELETON_EDGES = [
  [LM.L_SH, LM.R_SH], [LM.L_SH, LM.L_EL], [LM.L_EL, LM.L_WR], [LM.R_SH, LM.R_EL], [LM.R_EL, LM.R_WR],
  [LM.L_SH, LM.L_HIP], [LM.R_SH, LM.R_HIP], [LM.L_HIP, LM.R_HIP],
  [LM.L_HIP, LM.L_KNEE], [LM.L_KNEE, LM.L_ANK], [LM.R_HIP, LM.R_KNEE], [LM.R_KNEE, LM.R_ANK],
  [LM.L_ANK, LM.L_HEEL], [LM.L_HEEL, LM.L_FOOT], [LM.L_ANK, LM.L_FOOT],
  [LM.R_ANK, LM.R_HEEL], [LM.R_HEEL, LM.R_FOOT], [LM.R_ANK, LM.R_FOOT],
  [LM.L_WR, LM.L_INDEX], [LM.R_WR, LM.R_INDEX],
];

const VIS = 0.35;

function pt(lm, i) {
  const p = lm[i];
  if (!p || (p.v !== undefined && p.v < VIS)) return null;
  return p;
}

function d2(a, b) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

/**
 * Följer kastarmen bildruta för bildruta. MediaPipe kan byta höger/vänster när man filmas från sidan,
 * därför väljs den kedja (axel–armbåge–handled) som bäst fortsätter föregående rörelse,
 * med en liten förkärlek för den arm som valts i inställningarna.
 */
export class ArmTracker {
  constructor(hand = 'right') {
    this.hand = hand;
    this.prev = null;
    this.swapped = false; // true = MediaPipe har just nu bytt etikett på höger/vänster
    this.lostFrames = 0;
  }

  reset() {
    this.prev = null;
    this.swapped = false;
  }

  /**
   * Väljer kastarmen. Normalt den arm som valts i inställningarna. Om MediaPipe plötsligt byter
   * etikett (den valda armens punkter hoppar till där den andra armen var, och tvärtom) byter vi tillbaka.
   */
  pick(lm) {
    const chain = (side) => {
      const s = SIDE[side];
      const c = { side, S: pt(lm, s.sh), E: pt(lm, s.el), W: pt(lm, s.wr), I: pt(lm, s.idx), ear: pt(lm, s.ear) };
      return c.S && c.E && c.W ? c : null;
    };
    const otherSide = this.hand === 'right' ? 'left' : 'right';
    let main = chain(this.swapped ? otherSide : this.hand);
    let alt = chain(this.swapped ? this.hand : otherSide);
    if (this.prev && main && alt) {
      const scale = Math.max(1, Math.sqrt(d2(this.prev.S, this.prev.E)));
      const cost = (c) => Math.sqrt(d2(c.W, this.prev.W)) + Math.sqrt(d2(c.E, this.prev.E));
      const cm = cost(main), ca = cost(alt);
      if (cm > 0.8 * scale && ca < 0.25 * cm) {
        this.swapped = !this.swapped;
        [main, alt] = [alt, main];
      }
    }
    if (!main) {
      if (++this.lostFrames > 15) this.reset();
      return null;
    }
    this.lostFrames = 0;
    this.prev = main;
    return main;
  }
}

/** Plockar ut de punkter analysen behöver ur en bildruta. Returnerar null om ingen kastarm syns. */
export function extractBody(lm, tracker) {
  const arm = tracker.pick(lm);
  if (!arm) return null;
  const nose = pt(lm, LM.NOSE);
  const head = nose || arm.ear;
  // Höft på samma sida som den valda kedjan, annars den andra.
  const sideIdx = SIDE[arm.side];
  const otherIdx = SIDE[arm.side === 'right' ? 'left' : 'right'];
  const hip = pt(lm, sideIdx.hip) || pt(lm, otherIdx.hip);
  const legs = [];
  const feet = [];
  const floor = [];
  for (const s of [sideIdx, otherIdx]) {
    const h = pt(lm, s.hip), k = pt(lm, s.knee), a = pt(lm, s.ank);
    if (h && k && a) legs.push(Math.sqrt(d2(h, k)) + Math.sqrt(d2(k, a)));
    const f = pt(lm, s.foot), he = pt(lm, s.heel);
    if (f) feet.push(f.x);
    const ys = [f, he].filter(Boolean).map((p) => p.y);
    if (ys.length) floor.push(Math.max(...ys));
    else if (a) floor.push(NaN);
  }
  const ankles = [pt(lm, LM.L_ANK), pt(lm, LM.R_ANK)].filter(Boolean);
  return {
    side: arm.side,
    S: arm.S, E: arm.E, W: arm.W, I: arm.I,
    head, nose, ear: arm.ear, hip,
    legPx: legs.length ? Math.max(...legs) : NaN,
    feetX: feet,
    floorY: floor.filter(Number.isFinite).length ? Math.max(...floor.filter(Number.isFinite)) : NaN,
    ankleY: ankles.length ? Math.max(...ankles.map((p) => p.y)) : NaN,
    trunkPx: hip ? Math.sqrt(d2(arm.S, hip)) : NaN,
  };
}
