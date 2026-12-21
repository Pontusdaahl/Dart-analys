// Källor och evidensnivåer. Se docs/KUNSKAPSBAS.md för den fullständiga genomgången.

export const EVIDENCE = {
  research: { label: 'Forskning', cls: 'ev-research' },
  physics: { label: 'Fysik', cls: 'ev-physics' },
  coaching: { label: 'Tränarpraxis', cls: 'ev-coaching' },
  data: { label: 'Dina data', cls: 'ev-data' },
};

export const SOURCES = {
  nasu2014: {
    short: 'Nasu m.fl. 2014',
    full: 'Nasu, Matsuo & Kadota (2014). Two Types of Motor Strategy for Accurate Dart Throwing. PLoS ONE 9(2): e88536.',
    url: 'https://doi.org/10.1371/journal.pone.0088536',
  },
  tran2019: {
    short: 'Tran m.fl. 2019',
    full: 'Tran, Yano & Kondo (2019). Coordination of human movements resulting in motor strategies exploited by skilled players during a throwing task. PLoS ONE 14(10): e0223837.',
    url: 'https://doi.org/10.1371/journal.pone.0223837',
  },
  smeets2002: {
    short: 'Smeets m.fl. 2002',
    full: 'Smeets, Frens & Brenner (2002). Throwing darts: timing is not the limiting factor. Exp Brain Res 144: 268–274.',
    url: 'https://doi.org/10.1007/s00221-002-1072-2',
  },
  chen2026: {
    short: 'Chen m.fl. 2026 (preprint)',
    full: 'Chen, He, Fang m.fl. (2026). Toward Personalized Darts Training: A Data-Driven Framework Based on Skeleton-Based Biomechanical Analysis and Motion Modeling. arXiv:2604.01130.',
    url: 'https://arxiv.org/abs/2604.01130',
  },
  lohse2010: {
    short: 'Lohse m.fl. 2010',
    full: 'Lohse, Sherwood & Healy (2010). How changing the focus of attention affects performance, kinematics, and electromyography in dart throwing. Human Movement Science 29(4): 542–555.',
    url: '',
  },
  kudo2000: {
    short: 'Kudo m.fl. 2000',
    full: 'Kudo, Tsutsui, Ishikura, Ito & Yamamoto (2000). Compensatory coordination of release parameters in a throwing task. J Motor Behavior 32(4): 337–345.',
    url: '',
  },
  drillis1966: {
    short: 'Drillis & Contini 1966',
    full: 'Drillis & Contini (1966). Body segment parameters. NYU report 1166-03.',
    url: '',
  },
  physics: {
    short: 'Kastbanefysik',
    full: 'Kaströrelse utan luftmotstånd: y = h + x·tan α − g·x² / (2·v²·cos² α).',
    url: '',
  },
};

// Gränser för z-poäng mot din egen referens (Chen m.fl. 2026).
export const Z_TIERS = { ok: 1, slight: 2 };

// Antal kast innan din egen referens används i stället för startvärden.
export const MIN_REFERENCE_THROWS = 6;

// Dartmått (WDF).
export const BOARD = {
  bullHeight: 1.73, // m
  t20Offset: 0.103, // m, mitten av trippel-ringen ovanför bull
  oche: { steel: 2.37, soft: 2.44 },
};

// Proportioner (Drillis & Contini 1966).
export const ANTHRO = {
  thigh: 0.245,
  shank: 0.246,
  trunkShoulderHip: 0.288, // reserv om benen inte syns
  ankleHeight: 0.039,
};

export const FOCUS_TIP = {
  title: 'Fokusera på målet när du kastar',
  text: 'Kolla tekniken här mellan rundorna. Vid linjen: titta på målet och tänk på pilens bana, inte på armen. Det gav bättre träffsäkerhet och lägre muskelspänning i dartexperiment.',
  evidence: 'research',
  sources: ['lohse2010'],
};
