export type GalaxyConfig = {
  faceOn: boolean;
  speed: number;
};

export const defaultConfig: GalaxyConfig = {
  faceOn: false,
  speed: 1,
};

export const GALAXY = {
  armPitch: 12.5,
  barAxisRatio: 0.62,
  barRadius: 0.24,
  bulgeRadius: 0.13,
  diskAxisRatio: 0.96,
  diskScaleLength: 0.38,
  maxRadius: 1.25,
  orbitalSpeed: -0.02,
  outerBreak: 0.92,
  outerScale: 0.09,
  patternSpeed: -0.028,
  spiralStart: 0.22,
  warpAmplitude: 0.055,
  warpStart: 0.6,
};

export const CAMERA = {
  azimuthDriftSpeed: 0.006,
  distance: 2.28,
  elevation: 0.48,
  elevationFaceOn: 1.35,
  elevationJitter: 0.05,
  farPlane: 30,
  fieldOfView: 50,
  mobileDistanceMul: 1.2,
  mobileElevationAdd: 0.22,
  nearPlane: 0.05,
  parallaxAzimuth: 0.14,
  parallaxElevation: 0.09,
  parallaxPan: 0.055,
  screenShiftY: 0.1,
  smoothing: 4.5,
};

export const BASE_COUNTS = {
  bulgeGlow: 2600,
  diskGlow: 18000,
  dust: 13000,
  farStars: 2800,
  globularClusters: 110,
  h2Regions: 150,
  haloStars: 1500,
  nearStars: 90,
  oldStars: 64000,
  openClusters: 26,
  youngStars: 7000,
};
