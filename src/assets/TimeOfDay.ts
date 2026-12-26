import * as THREE from 'three';

export type DayPhase = 'Night' | 'Dawn' | 'Morning' | 'Day' | 'Golden hour' | 'Dusk';

export interface TimeOfDayState {
  hour: number;
  phase: DayPhase;
  isDark: boolean;
  daylight: number;
  nightFactor: number;
  lampLevel: number;
  starIntensity: number;

  // Sky dome / exterior backdrop palette
  skyZenith: THREE.Color;
  skyMid: THREE.Color;
  skyHorizon: THREE.Color;
  cloudTint: THREE.Color;
  cloudRim: THREE.Color;
  horizonGlow: THREE.Color;
  horizonGlowStrength: number;

  // Celestial positions in normalized window coordinates (u in 0..1 left-to-right, v in 0..1 bottom-to-top)
  sunPos: THREE.Vector2;
  sunVisibility: number;
  sunColor: THREE.Color;
  moonPos: THREE.Vector2;
  moonVisibility: number;

  // Room lighting
  keyLightColor: THREE.Color;
  keyLightIntensity: number;
  keyLightPosition: THREE.Vector3;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  hemiIntensity: number;
  bounceColor: THREE.Color;
  bounceIntensity: number;
  environmentIntensity: number;
  exposure: number;
  backgroundColor: THREE.Color;
  fogColor: THREE.Color;

  // Window volumetric light beam
  beamColor: THREE.Color;
  beamOpacity: number;
}

interface Keyframe {
  hour: number;
  skyZenith: number;
  skyMid: number;
  skyHorizon: number;
  cloudTint: number;
  cloudRim: number;
  horizonGlow: number;
  horizonGlowStrength: number;
  keyColor: number;
  keyIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  bounceColor: number;
  bounceIntensity: number;
  envIntensity: number;
  exposure: number;
  bgColor: number;
  fogColor: number;
  beamColor: number;
  beamOpacity: number;
}

// Carefully art-directed 24-hour keyframes with realistic contrast and cozy warm/cool balance.
const KEYFRAMES: Keyframe[] = [
  {
    hour: 0.0, // Midnight
    skyZenith: 0x050914,
    skyMid: 0x0c172b,
    skyHorizon: 0x162742,
    cloudTint: 0x1a2a42,
    cloudRim: 0x8fb4e0,
    horizonGlow: 0x22395c,
    horizonGlowStrength: 0.25,
    keyColor: 0x8bb6eb,
    keyIntensity: 0.68,
    hemiSky: 0x1a2944,
    hemiGround: 0x1d1610,
    hemiIntensity: 0.22,
    bounceColor: 0x2a3d5e,
    bounceIntensity: 0.1,
    envIntensity: 0.12,
    exposure: 0.96,
    bgColor: 0x0a0f18,
    fogColor: 0x0e1420,
    beamColor: 0x7ba9e2,
    beamOpacity: 0.08,
  },
  {
    hour: 4.5, // Late night before dawn
    skyZenith: 0x070d1c,
    skyMid: 0x121e38,
    skyHorizon: 0x233352,
    cloudTint: 0x23304a,
    cloudRim: 0x99b3d6,
    horizonGlow: 0x3b486b,
    horizonGlowStrength: 0.3,
    keyColor: 0x8fb2de,
    keyIntensity: 0.55,
    hemiSky: 0x20304f,
    hemiGround: 0x201914,
    hemiIntensity: 0.24,
    bounceColor: 0x324262,
    bounceIntensity: 0.12,
    envIntensity: 0.14,
    exposure: 0.96,
    bgColor: 0x101624,
    fogColor: 0x151c2c,
    beamColor: 0x86a8d6,
    beamOpacity: 0.07,
  },
  {
    hour: 6.2, // Sunrise / Dawn
    skyZenith: 0x2c4878,
    skyMid: 0x8e6b8a,
    skyHorizon: 0xf2a572,
    cloudTint: 0xd99b88,
    cloudRim: 0xffd7a8,
    horizonGlow: 0xff9e5e,
    horizonGlowStrength: 0.9,
    keyColor: 0xffb77c,
    keyIntensity: 2.35,
    hemiSky: 0x95a0bf,
    hemiGround: 0x6b4e3b,
    hemiIntensity: 0.52,
    bounceColor: 0xdfad8a,
    bounceIntensity: 0.28,
    envIntensity: 0.32,
    exposure: 1.0,
    bgColor: 0x636370,
    fogColor: 0x8d7e7a,
    beamColor: 0xffbe82,
    beamOpacity: 0.18,
  },
  {
    hour: 8.5, // Crisp morning
    skyZenith: 0x3f82c4,
    skyMid: 0x7db3df,
    skyHorizon: 0xdcebf2,
    cloudTint: 0xf2f4f5,
    cloudRim: 0xfff8eb,
    horizonGlow: 0xffe8c7,
    horizonGlowStrength: 0.45,
    keyColor: 0xfff0d4,
    keyIntensity: 3.35,
    hemiSky: 0xc2ddf0,
    hemiGround: 0x7d654d,
    hemiIntensity: 0.68,
    bounceColor: 0xc8ddf0,
    bounceIntensity: 0.38,
    envIntensity: 0.46,
    exposure: 1.02,
    bgColor: 0xc2d0cc,
    fogColor: 0xc9d4cf,
    beamColor: 0xfff1d6,
    beamOpacity: 0.14,
  },
  {
    hour: 13.0, // Bright midday sun
    skyZenith: 0x347cc4,
    skyMid: 0x76b2e3,
    skyHorizon: 0xd8ecf5,
    cloudTint: 0xf6f8fa,
    cloudRim: 0xffffff,
    horizonGlow: 0xeef6fa,
    horizonGlowStrength: 0.25,
    keyColor: 0xfff6e5,
    keyIntensity: 3.7,
    hemiSky: 0xcce2f2,
    hemiGround: 0x856d53,
    hemiIntensity: 0.72,
    bounceColor: 0xcce0f0,
    bounceIntensity: 0.42,
    envIntensity: 0.5,
    exposure: 1.04,
    bgColor: 0xcad6d0,
    fogColor: 0xd0dad4,
    beamColor: 0xfff6e4,
    beamOpacity: 0.12,
  },
  {
    hour: 16.5, // Warm late afternoon
    skyZenith: 0x3c76b5,
    skyMid: 0x87adc9,
    skyHorizon: 0xf0d6b4,
    cloudTint: 0xf2e2cd,
    cloudRim: 0xffe5bd,
    horizonGlow: 0xffc88a,
    horizonGlowStrength: 0.55,
    keyColor: 0xffdfa8,
    keyIntensity: 3.2,
    hemiSky: 0xc9d0d6,
    hemiGround: 0x826347,
    hemiIntensity: 0.62,
    bounceColor: 0xdcc7ab,
    bounceIntensity: 0.34,
    envIntensity: 0.42,
    exposure: 1.02,
    bgColor: 0xc4c3b8,
    fogColor: 0xc9c5b8,
    beamColor: 0xffd79e,
    beamOpacity: 0.17,
  },
  {
    hour: 18.6, // Golden hour / Sunset
    skyZenith: 0x203563,
    skyMid: 0x8f5675,
    skyHorizon: 0xf27d46,
    cloudTint: 0xc76b63,
    cloudRim: 0xffc47d,
    horizonGlow: 0xff7b3b,
    horizonGlowStrength: 1.0,
    keyColor: 0xff944d,
    keyIntensity: 2.25,
    hemiSky: 0x7c7491,
    hemiGround: 0x5c3c29,
    hemiIntensity: 0.44,
    bounceColor: 0xc78969,
    bounceIntensity: 0.24,
    envIntensity: 0.28,
    exposure: 1.0,
    bgColor: 0x4b424d,
    fogColor: 0x6b5657,
    beamColor: 0xff9c54,
    beamOpacity: 0.22,
  },
  {
    hour: 20.3, // Blue hour / Dusk
    skyZenith: 0x0b142b,
    skyMid: 0x1d2e54,
    skyHorizon: 0x4e4361,
    cloudTint: 0x2c344f,
    cloudRim: 0x9e8ba3,
    horizonGlow: 0x754b62,
    horizonGlowStrength: 0.45,
    keyColor: 0x8aa8dc,
    keyIntensity: 0.65,
    hemiSky: 0x29395c,
    hemiGround: 0x291e17,
    hemiIntensity: 0.26,
    bounceColor: 0x3b486b,
    bounceIntensity: 0.13,
    envIntensity: 0.16,
    exposure: 0.97,
    bgColor: 0x141a29,
    fogColor: 0x1a2030,
    beamColor: 0x7d9ed4,
    beamOpacity: 0.09,
  },
  {
    hour: 22.0, // Full night
    skyZenith: 0x050914,
    skyMid: 0x0c172b,
    skyHorizon: 0x162742,
    cloudTint: 0x1a2a42,
    cloudRim: 0x8fb4e0,
    horizonGlow: 0x22395c,
    horizonGlowStrength: 0.25,
    keyColor: 0x8bb6eb,
    keyIntensity: 0.68,
    hemiSky: 0x1a2944,
    hemiGround: 0x1d1610,
    hemiIntensity: 0.22,
    bounceColor: 0x2a3d5e,
    bounceIntensity: 0.1,
    envIntensity: 0.12,
    exposure: 0.96,
    bgColor: 0x0a0f18,
    fogColor: 0x0e1420,
    beamColor: 0x7ba9e2,
    beamOpacity: 0.08,
  },
];

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function lerpColorHex(a: number, b: number, t: number): THREE.Color {
  return new THREE.Color(a).lerp(new THREE.Color(b), t);
}

export function normalizeHour(hour: number): number {
  return ((hour % 24) + 24) % 24;
}

export function getSystemTimeHour(): number {
  const now = new Date();
  return now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600;
}

export function formatHour(hour: number): string {
  const normalized = normalizeHour(hour);
  const totalMinutes = Math.round(normalized * 60) % (24 * 60);
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getDayPhase(hour: number): DayPhase {
  const h = normalizeHour(hour);
  if (h >= 5.2 && h < 7.5) return 'Dawn';
  if (h >= 7.5 && h < 11.2) return 'Morning';
  if (h >= 11.2 && h < 16.5) return 'Day';
  if (h >= 16.5 && h < 19.6) return 'Golden hour';
  if (h >= 19.6 && h < 21.2) return 'Dusk';
  return 'Night';
}

/** Shortest circular delta between two 24-hour timestamps, in [-12, 12]. */
export function shortestHourDelta(fromHour: number, toHour: number): number {
  let delta = normalizeHour(toHour) - normalizeHour(fromHour);
  if (delta > 12) delta -= 24;
  if (delta < -12) delta += 24;
  return delta;
}

export function evaluateTimeOfDay(rawHour: number): TimeOfDayState {
  const hour = normalizeHour(rawHour);

  // Locate surrounding keyframes (wrapping 22.0 -> 24.0/0.0 seamlessly)
  let prev = KEYFRAMES[KEYFRAMES.length - 1];
  let next = KEYFRAMES[0];
  let prevHour = prev.hour - 24;
  let nextHour = next.hour;

  for (let i = 0; i < KEYFRAMES.length; i++) {
    const curr = KEYFRAMES[i];
    const nxt = KEYFRAMES[(i + 1) % KEYFRAMES.length];
    const cH = curr.hour;
    const nH = i === KEYFRAMES.length - 1 ? nxt.hour + 24 : nxt.hour;
    const testH = hour < KEYFRAMES[0].hour ? hour + 24 : hour;
    if (testH >= cH && testH <= nH) {
      prev = curr;
      next = nxt;
      prevHour = cH;
      nextHour = nH;
      break;
    }
  }

  const span = Math.max(0.001, nextHour - prevHour);
  const rawT = THREE.MathUtils.clamp((hour - prevHour) / span, 0, 1);
  const t = rawT * rawT * (3 - 2 * rawT);

  // Smooth daylight factor (0 at night, 1 during full day)
  const dawnRamp = smoothstep(5.2, 7.6, hour);
  const duskRamp = 1 - smoothstep(18.0, 20.4, hour);
  const daylight = dawnRamp * duskRamp;
  const nightFactor = 1 - daylight;

  // Practical lamps smoothly turn on at golden hour/dusk and turn off after dawn
  const eveningLamp = smoothstep(17.2, 19.3, hour);
  const morningLamp = 1 - smoothstep(5.8, 7.7, hour);
  const lampLevel = Math.max(eveningLamp, morningLamp);

  // Star visibility during dark twilight and night
  const starIntensity = Math.max(smoothstep(19.5, 21.3, hour), 1 - smoothstep(4.5, 6.2, hour));

  // Sun arc across the visible window (05:30 to 19:30)
  const sunProgress = (hour - 5.5) / 14.0; // 0..1 across daytime
  const sunAngle = THREE.MathUtils.clamp(sunProgress, 0, 1) * Math.PI;
  const sunVisibility = smoothstep(5.3, 6.4, hour) * (1 - smoothstep(18.7, 19.7, hour));
  const sunU = THREE.MathUtils.lerp(0.16, 0.84, THREE.MathUtils.clamp(sunProgress, 0, 1));
  // Keep sun framed inside the window height (0.14 at horizon -> 0.72 at noon)
  const sunV = 0.14 + Math.sin(sunAngle) * 0.56;
  const sunColor = lerpColorHex(0xff8e42, 0xfff8e6, smoothstep(0.05, 0.45, Math.sin(sunAngle)));

  // Moon arc across the visible window during evening/night/pre-dawn (19:15 to 06:15 = 11h window)
  const nightElapsed = hour >= 19.0 ? hour - 19.0 : hour + 5.0; // 0 at 19:00, 5 at 00:00, 11 at 06:00
  const moonProgress = nightElapsed / 11.25;
  const moonInSky = hour >= 19.0 || hour <= 6.25;
  const moonVisibility = moonInSky
    ? smoothstep(0.0, 0.12, moonProgress) * (1 - smoothstep(0.86, 1.0, moonProgress))
    : 0;
  // Sweep right-to-left across the main window panes so the moon is unmistakably visible from the default view
  const moonU = THREE.MathUtils.lerp(0.82, 0.18, THREE.MathUtils.clamp(moonProgress, 0, 1));
  // Peak around v = 0.56 (cleanly inside the large main window panes, well below the upper transom bar)
  const moonV = 0.18 + Math.sin(THREE.MathUtils.clamp(moonProgress, 0, 1) * Math.PI) * 0.4;

  // Directional key light moves realistically through the rear-left window opening (-5.65, 0.35, -8.6)
  // During day: sun sweeps across the window; during night: moonlight shines cleanly through the window
  const keyLightPosition = new THREE.Vector3();
  if (daylight >= 0.2) {
    const sunX = THREE.MathUtils.lerp(-11.5, -2.5, THREE.MathUtils.clamp(sunProgress, 0, 1));
    const sunY = THREE.MathUtils.lerp(2.6, 10.2, Math.sin(sunAngle));
    const sunZ = THREE.MathUtils.lerp(-11.0, -9.5, Math.sin(sunAngle));
    keyLightPosition.set(sunX, sunY, sunZ);
  } else {
    const moonX = THREE.MathUtils.lerp(-3.2, -9.2, THREE.MathUtils.clamp(moonProgress, 0, 1));
    const moonY = THREE.MathUtils.lerp(3.2, 6.8, Math.sin(THREE.MathUtils.clamp(moonProgress, 0, 1) * Math.PI));
    keyLightPosition.set(moonX, moonY, -10.8);
  }

  return {
    hour,
    phase: getDayPhase(hour),
    isDark: daylight < 0.42,
    daylight,
    nightFactor,
    lampLevel,
    starIntensity,

    skyZenith: lerpColorHex(prev.skyZenith, next.skyZenith, t),
    skyMid: lerpColorHex(prev.skyMid, next.skyMid, t),
    skyHorizon: lerpColorHex(prev.skyHorizon, next.skyHorizon, t),
    cloudTint: lerpColorHex(prev.cloudTint, next.cloudTint, t),
    cloudRim: lerpColorHex(prev.cloudRim, next.cloudRim, t),
    horizonGlow: lerpColorHex(prev.horizonGlow, next.horizonGlow, t),
    horizonGlowStrength: THREE.MathUtils.lerp(prev.horizonGlowStrength, next.horizonGlowStrength, t),

    sunPos: new THREE.Vector2(sunU, sunV),
    sunVisibility,
    sunColor,
    moonPos: new THREE.Vector2(moonU, moonV),
    moonVisibility,

    keyLightColor: lerpColorHex(prev.keyColor, next.keyColor, t),
    keyLightIntensity: THREE.MathUtils.lerp(prev.keyIntensity, next.keyIntensity, t),
    keyLightPosition,
    hemiSkyColor: lerpColorHex(prev.hemiSky, next.hemiSky, t),
    hemiGroundColor: lerpColorHex(prev.hemiGround, next.hemiGround, t),
    hemiIntensity: THREE.MathUtils.lerp(prev.hemiIntensity, next.hemiIntensity, t),
    bounceColor: lerpColorHex(prev.bounceColor, next.bounceColor, t),
    bounceIntensity: THREE.MathUtils.lerp(prev.bounceIntensity, next.bounceIntensity, t),
    environmentIntensity: THREE.MathUtils.lerp(prev.envIntensity, next.envIntensity, t),
    exposure: THREE.MathUtils.lerp(prev.exposure, next.exposure, t),
    backgroundColor: lerpColorHex(prev.bgColor, next.bgColor, t),
    fogColor: lerpColorHex(prev.fogColor, next.fogColor, t),

    beamColor: lerpColorHex(prev.beamColor, next.beamColor, t),
    beamOpacity: THREE.MathUtils.lerp(prev.beamOpacity, next.beamOpacity, t),
  };
}
