// Kastbanefysik för pilen efter release (luftmotstånd försummas).
// Enheter: meter, sekunder, radianer om inget annat anges.

export const G = 9.81;

/** Höjd (m) där pilen når tavlan. h: releasehöjd, x: horisontellt avstånd till tavlan, a: vinkel (rad), v: fart. */
export function impactHeight(h, x, a, v) {
  const c = Math.cos(a);
  if (v <= 0 || c <= 0) return NaN;
  return h + x * Math.tan(a) - (G * x * x) / (2 * v * v * c * c);
}

/** Fart som krävs för att träffa höjden yTarget, eller NaN om vinkeln är för låg. */
export function requiredSpeed(h, x, a, yTarget) {
  const c = Math.cos(a);
  const rise = h + x * Math.tan(a) - yTarget;
  if (rise <= 0 || c <= 0) return NaN;
  return Math.sqrt((G * x * x) / (2 * c * c * rise));
}

/** Flygtid (s). */
export function flightTime(x, a, v) {
  return x / (v * Math.cos(a));
}

/**
 * Känslighet för träffhöjden (cm på tavlan) vid arbetspunkten.
 * Returnerar cm per 1° vinkel, cm per 1 % fart, cm per 1 cm releasehöjd och cm per 1 cm avstånd.
 */
export function sensitivities(h, x, a, v) {
  const base = impactHeight(h, x, a, v);
  const dA = Math.PI / 180;
  const perDeg = (impactHeight(h, x, a + dA / 2, v) - impactHeight(h, x, a - dA / 2, v)) * 100;
  const perPct = (impactHeight(h, x, a, v * 1.005) - impactHeight(h, x, a, v * 0.995)) * 100;
  const perCmH = 1; // dy/dh = 1 exakt
  const perCmX = (impactHeight(h, x + 0.005, a, v) - impactHeight(h, x - 0.005, a, v)) * 100;
  return { base, perDeg, perPct, perCmH, perCmX };
}

/**
 * Arbetspunkt för en spelare utifrån uppmätta medelvärden.
 * Hastigheten tas som den fart som krävs för att träffa målet med uppmätt höjd/vinkel/avstånd
 * (handledens hastighet är inte samma som pilens). Faller tillbaka på 6 m/s om det inte går.
 */
export function operatingPoint({ releaseHeightCm, releaseForwardCm, releaseAngleDeg }, settings) {
  const h = (Number.isFinite(releaseHeightCm) ? releaseHeightCm : 175) / 100;
  const oche = settings.ocheM;
  const x = Math.min(oche, Math.max(1.4, oche - (Number.isFinite(releaseForwardCm) ? releaseForwardCm : 30) / 100));
  // Handledens riktning är inte pilens riktning (handledsknäppen tillkommer). Om den uppmätta vinkeln
  // ligger utanför ett rimligt intervall för pilens utgångsvinkel används 15° som arbetspunkt.
  const angleOk = Number.isFinite(releaseAngleDeg) && releaseAngleDeg >= 3 && releaseAngleDeg <= 35;
  const a = ((angleOk ? releaseAngleDeg : 15) * Math.PI) / 180;
  const yT = settings.targetHeightM;
  let v = requiredSpeed(h, x, a, yT);
  let assumedSpeed = false;
  if (!Number.isFinite(v) || v < 3 || v > 12) {
    v = 6.0;
    assumedSpeed = true;
  }
  return { h, x, a, v, yT, assumedSpeed, assumedAngle: !angleOk, sens: sensitivities(h, x, a, v) };
}
