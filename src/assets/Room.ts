import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  applyRoomAO,
  createBrushedMetalMaterial,
  createContactShadow,
  createOakFloorMaterial,
  createPaintedTrimMaterial,
  createPlasterMaterial,
  createRugMaterial,
  createWovenClothMaterial,
  woodMaterial,
} from './SceneMaterials';
import { evaluateTimeOfDay, type TimeOfDayState } from './TimeOfDay';

export const TABLE_TOP = -1.8;
export const FLOOR_HEIGHT = -6.5;

const WINDOW_CENTER_X = -5.65;
const WINDOW_CENTER_Y = 0.35;
const WINDOW_WIDTH = 5.3;
const WINDOW_HEIGHT = 6.1;

function createSkyBackdropMaterial() {
  const uniforms = {
    uTime: { value: 0 },
    uWindowMin: { value: new THREE.Vector2(WINDOW_CENTER_X - WINDOW_WIDTH / 2, WINDOW_CENTER_Y - WINDOW_HEIGHT / 2) },
    uWindowSize: { value: new THREE.Vector2(WINDOW_WIDTH, WINDOW_HEIGHT) },
    uSkyZenith: { value: new THREE.Color(0x347cc4) },
    uSkyMid: { value: new THREE.Color(0x76b2e3) },
    uSkyHorizon: { value: new THREE.Color(0xd8ecf5) },
    uCloudTint: { value: new THREE.Color(0xf6f8fa) },
    uCloudRim: { value: new THREE.Color(0xffffff) },
    uHorizonGlow: { value: new THREE.Color(0xffb77c) },
    uHorizonGlowStrength: { value: 0.3 },
    uSunPos: { value: new THREE.Vector2(0.5, 0.55) },
    uSunVis: { value: 1.0 },
    uSunColor: { value: new THREE.Color(0xfff6e5) },
    uMoonPos: { value: new THREE.Vector2(0.6, 0.5) },
    uMoonVis: { value: 0.0 },
    uStarIntensity: { value: 0.0 },
    uNightFactor: { value: 0.0 },
  };

  const vertexShader = /* glsl */ `
    varying vec3 vWorldPos;
    void main() {
      vec4 wp = modelMatrix * vec4(position, 1.0);
      vWorldPos = wp.xyz;
      gl_Position = projectionMatrix * viewMatrix * wp;
    }
  `;

  const fragmentShader = /* glsl */ `
    uniform float uTime;
    uniform vec2 uWindowMin;
    uniform vec2 uWindowSize;
    uniform vec3 uSkyZenith;
    uniform vec3 uSkyMid;
    uniform vec3 uSkyHorizon;
    uniform vec3 uCloudTint;
    uniform vec3 uCloudRim;
    uniform vec3 uHorizonGlow;
    uniform float uHorizonGlowStrength;
    uniform vec2 uSunPos;
    uniform float uSunVis;
    uniform vec3 uSunColor;
    uniform vec2 uMoonPos;
    uniform float uMoonVis;
    uniform float uStarIntensity;
    uniform float uNightFactor;

    varying vec3 vWorldPos;

    float hash(vec2 p) {
      p = fract(p * vec2(123.34, 456.21));
      p += dot(p, p + 45.32);
      return fract(p.x * p.y);
    }

    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      float a = hash(i);
      float b = hash(i + vec2(1.0, 0.0));
      float c = hash(i + vec2(0.0, 1.0));
      float d = hash(i + vec2(1.0, 1.0));
      return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    }

    float fbm(vec2 p) {
      float v = 0.0;
      float amp = 0.5;
      mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
      for (int i = 0; i < 4; i++) {
        v += amp * noise(p);
        p = rot * p * 2.03 + vec2(11.3, 7.1);
        amp *= 0.5;
      }
      return v;
    }

    void main() {
      // Map world coordinates cleanly onto the window opening [0..1]
      vec2 uv = (vWorldPos.xy - uWindowMin) / uWindowSize;
      float aspect = uWindowSize.x / uWindowSize.y;

      // Sky gradient (horizon -> mid -> zenith)
      float h = clamp(uv.y, 0.0, 1.0);
      vec3 sky = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.48, h));
      sky = mix(sky, uSkyZenith, smoothstep(0.42, 0.98, h));

      // Warm horizon scattering band during dawn / golden hour / sunset
      float sunAzDist = abs(uv.x - uSunPos.x);
      float glowBand = exp(-h * 3.8) * exp(-sunAzDist * 1.6) * uHorizonGlowStrength;
      sky += uHorizonGlow * glowBand * 0.65;

      // Twinkling starfield across multiple grid scales
      if (uStarIntensity > 0.005) {
        vec2 starUv = vec2(uv.x * aspect, uv.y);
        float starSum = 0.0;
        vec3 starTint = vec3(1.0);

        for (int layer = 0; layer < 2; layer++) {
          float scale = layer == 0 ? 34.0 : 58.0;
          vec2 g = floor(starUv * scale);
          vec2 f = fract(starUv * scale) - 0.5;
          float rnd = hash(g + float(layer) * 91.7);
          if (rnd > 0.945) {
            vec2 offset = (vec2(hash(g + 13.1), hash(g + 47.9)) - 0.5) * 0.68;
            float d = length(f - offset);
            float twinkle = 0.68 + 0.32 * sin(uTime * (1.8 + rnd * 4.5) + rnd * 62.8);
            float size = layer == 0 ? 0.075 : 0.055;
            float s = (1.0 - smoothstep(0.0, size, d)) * twinkle * (0.45 + 0.55 * hash(g + 3.7));
            starSum += s;
            float temp = hash(g + 77.3);
            starTint = mix(vec3(0.78, 0.88, 1.0), vec3(1.0, 0.93, 0.8), temp);
          }
        }
        // Fade stars near the horizon mist and right next to the bright moon
        float moonDistStar = length((uv - uMoonPos) * vec2(aspect, 1.0));
        float starMask = smoothstep(0.08, 0.32, h) * smoothstep(0.07, 0.22, moonDistStar);
        sky += starTint * starSum * uStarIntensity * starMask * 1.15;
      }

      // Sun disc + atmospheric halo
      if (uSunVis > 0.005) {
        vec2 sd = (uv - uSunPos) * vec2(aspect, 1.0);
        float d = length(sd);
        float disc = 1.0 - smoothstep(0.054, 0.068, d);
        float innerHalo = exp(-d * 7.5) * 0.85;
        float outerHalo = exp(-d * 2.4) * 0.35;
        sky += uSunColor * (innerHalo + outerHalo) * uSunVis;
        sky = mix(sky, mix(uSunColor, vec3(1.0, 0.99, 0.95), 0.7), disc * uSunVis);
      }

      // Detailed glowing Moon with lunar maria, subtle phase shading, and silver corona
      if (uMoonVis > 0.005) {
        vec2 md = (uv - uMoonPos) * vec2(aspect, 1.0);
        float d = length(md);
        float radius = 0.088;

        // Soft multi-layer lunar corona in the night sky
        float innerCorona = exp(-d * 8.5) * 0.55;
        float outerCorona = exp(-d * 2.6) * 0.24;
        sky += vec3(0.62, 0.78, 1.0) * (innerCorona + outerCorona) * uMoonVis;

        if (d < radius * 1.08) {
          float discMask = 1.0 - smoothstep(radius - 0.004, radius + 0.004, d);
          vec2 local = md / radius;
          float z = sqrt(max(0.0, 1.0 - dot(local, local)));
          vec3 normal = normalize(vec3(local, z));

          // Procedural lunar maria & highland craters
          float maria = fbm(local * 2.6 + vec2(3.4, 1.8));
          float craters = fbm(local * 7.5 + vec2(9.1, 4.2));
          float albedo = mix(0.66, 1.0, smoothstep(0.32, 0.68, maria)) - craters * 0.14;

          // Subtle waxing gibbous directional lighting for 3D depth
          vec3 lightDir = normalize(vec3(0.35, 0.22, 0.91));
          float diffuse = smoothstep(-0.22, 0.88, dot(normal, lightDir));
          float limb = 0.78 + 0.22 * z;

          vec3 moonCol = vec3(0.95, 0.96, 0.92) * albedo * (0.28 + 0.82 * diffuse) * limb;
          // Bright sunlit silver rim
          moonCol += vec3(0.82, 0.9, 1.0) * pow(1.0 - z, 2.5) * 0.25 * diffuse;
          sky = mix(sky, moonCol, discMask * uMoonVis);
        }
      }

      // Soft drifting multi-layer clouds
      vec2 cloudUv = vec2(uv.x * aspect * 1.85 + uTime * 0.008, uv.y * 2.9);
      float c1 = fbm(cloudUv);
      float c2 = fbm(cloudUv * 2.1 - vec2(uTime * 0.004, 1.4));
      float cloudDensity = smoothstep(0.46, 0.78, c1 * 0.72 + c2 * 0.28);
      // Keep clouds mostly in mid/upper sky so horizon stays clean
      cloudDensity *= smoothstep(0.09, 0.28, h) * (1.0 - smoothstep(0.86, 1.08, h));
      cloudDensity *= mix(0.65, 0.36, uNightFactor);

      // Cloud rim lighting toward active celestial body (sun by day, moon by night)
      vec2 activeBody = mix(uSunPos, uMoonPos, uNightFactor);
      float bodyProximity = exp(-length((uv - activeBody) * vec2(aspect, 1.0)) * 2.3);
      float rimFactor = clamp(smoothstep(0.42, 0.64, c2) * (0.35 + 0.65 * bodyProximity), 0.0, 1.0);
      vec3 cloudCol = mix(uCloudTint, uCloudRim, rimFactor);
      sky = mix(sky, cloudCol, cloudDensity);

      // Distant horizon hills & organic treeline silhouette along the bottom of the window
      float hill1 = 0.09 + 0.032 * sin(uv.x * 5.2 + 0.6) + 0.018 * sin(uv.x * 11.7 - 1.2);
      float treeRough = noise(vec2(uv.x * 36.0, 1.5)) * 0.032 + noise(vec2(uv.x * 78.0, 4.1)) * 0.014;
      float treeLine = hill1 + treeRough;

      // Far misty ridge
      float farRidge = 0.135 + 0.035 * sin(uv.x * 3.8 - 1.1) + 0.015 * cos(uv.x * 8.4);
      float farMask = 1.0 - smoothstep(farRidge - 0.004, farRidge + 0.008, uv.y);
      vec3 farHillCol = mix(uSkyHorizon * 0.62 + vec3(0.04, 0.07, 0.09), vec3(0.05, 0.09, 0.16), uNightFactor);
      sky = mix(sky, farHillCol, farMask * 0.72);

      // Near dark treeline silhouette
      float nearMask = 1.0 - smoothstep(treeLine - 0.003, treeLine + 0.006, uv.y);
      vec3 nearHillCol = mix(vec3(0.11, 0.18, 0.14), vec3(0.025, 0.04, 0.07), uNightFactor);
      // Warm rim tint during sunset/dawn
      nearHillCol += uHorizonGlow * uHorizonGlowStrength * 0.07 * (1.0 - uNightFactor);
      sky = mix(sky, nearHillCol, nearMask);

      // Subtle warm distant house lights nestled in the dark hills at night
      if (uNightFactor > 0.25 && nearMask > 0.5) {
        vec2 winGrid = vec2(uv.x * 46.0, uv.y * 46.0);
        vec2 wg = floor(winGrid);
        vec2 wf = fract(winGrid) - 0.5;
        float wr = hash(wg + 203.1);
        if (wr > 0.968 && uv.y < hill1 - 0.012 && uv.y > 0.02) {
          float wGlow = 1.0 - smoothstep(0.05, 0.24, length(wf));
          sky += vec3(1.0, 0.78, 0.42) * wGlow * smoothstep(0.25, 0.85, uNightFactor) * 0.85;
        }
      }

      gl_FragColor = vec4(sky, 1.0);
    }
  `;

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    toneMapped: false,
  });
}

function createLightBeamMaterial() {
  const uniforms = {
    uColor: { value: new THREE.Color(0xfff1d6) },
    uOpacity: { value: 0.12 },
  };
  const vertexShader = /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;
  const fragmentShader = /* glsl */ `
    uniform vec3 uColor;
    uniform float uOpacity;
    varying vec2 vUv;
    void main() {
      // Soft falloff from window source (vUv.y = 1) into the room (vUv.y = 0)
      float along = smoothstep(0.0, 0.85, vUv.y) * (1.0 - smoothstep(0.88, 1.0, vUv.y));
      float across = smoothstep(0.0, 0.22, vUv.x) * (1.0 - smoothstep(0.78, 1.0, vUv.x));
      // Subtle mullion shadow streaks along the beam
      float mullion = 1.0 - 0.22 * exp(-pow((vUv.x - 0.22) * 28.0, 2.0))
                          - 0.22 * exp(-pow((vUv.x - 0.78) * 28.0, 2.0));
      float alpha = along * across * mullion * uOpacity;
      gl_FragColor = vec4(uColor, alpha);
    }
  `;
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
}

function createBulbHaloTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 232, 180, 0.95)');
  grad.addColorStop(0.28, 'rgba(255, 198, 120, 0.42)');
  grad.addColorStop(0.62, 'rgba(255, 165, 85, 0.1)');
  grad.addColorStop(1, 'rgba(255, 150, 70, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSchematicArtworkTexture(renderer: THREE.WebGLRenderer): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 640;
  const ctx = canvas.getContext('2d')!;

  // Warm archival paper
  ctx.fillStyle = '#ece6d6';
  ctx.fillRect(0, 0, 512, 640);

  // Subtle blueprint / graph frame
  ctx.strokeStyle = '#294246';
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 36, 440, 568);

  // Deep teal print field
  ctx.fillStyle = '#233b40';
  ctx.fillRect(54, 54, 404, 456);

  // Fine oscilloscope grid
  ctx.strokeStyle = 'rgba(164, 214, 196, 0.14)';
  ctx.lineWidth = 1.5;
  for (let x = 54; x <= 458; x += 33.66) {
    ctx.beginPath();
    ctx.moveTo(x, 54);
    ctx.lineTo(x, 510);
    ctx.stroke();
  }
  for (let y = 54; y <= 510; y += 38) {
    ctx.beginPath();
    ctx.moveTo(54, y);
    ctx.lineTo(458, y);
    ctx.stroke();
  }

  // Lissajous / harmonic wave illustration
  ctx.strokeStyle = '#d9c58e';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  for (let i = 0; i <= 360; i++) {
    const t = (i / 360) * Math.PI * 2;
    const x = 256 + Math.sin(3 * t + 0.5) * 145;
    const y = 265 + Math.sin(2 * t) * 135;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Secondary faint harmonic trace
  ctx.strokeStyle = 'rgba(151, 224, 198, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 74; x <= 438; x += 2) {
    const t = (x - 74) / 364;
    const y = 445 + Math.sin(t * Math.PI * 6) * 24 * Math.sin(t * Math.PI);
    if (x === 74) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();

  // Caption footer
  ctx.fillStyle = '#294246';
  ctx.font = 'bold 20px "Courier New", monospace';
  ctx.fillText('FIG. 04 — HARMONIC OSCILLATOR', 56, 552);
  ctx.font = '15px "Courier New", monospace';
  ctx.fillStyle = '#5a6a64';
  ctx.fillText('MAKER WORKSHOP SERIES · MUNICH', 56, 580);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return tex;
}

export interface RoomController {
  updateTimeOfDay(hour: number, elapsedSeconds: number): TimeOfDayState;
}

export function createRoom(
  scene: THREE.Scene,
  world: CANNON.World,
  renderer: THREE.WebGLRenderer
): RoomController {
  const room = new THREE.Group();
  room.name = 'Maker room';
  scene.add(room);

  const aoBounds = {
    floorY: FLOOR_HEIGHT,
    leftX: -11.1,
    rightX: 11.1,
    backZ: -8.45,
    strength: 0.36,
  };

  function box(
    name: string,
    size: [number, number, number],
    position: [number, number, number],
    material: THREE.Material,
    rounded = false,
    parent: THREE.Object3D = room
  ) {
    const geometry = rounded
      ? new RoundedBoxGeometry(...size, 3, Math.min(0.06, Math.min(...size) / 4))
      : new THREE.BoxGeometry(...size);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function wallPanel(
    name: string,
    size: [number, number, number],
    position: [number, number, number],
    material: THREE.Material
  ) {
    const segX = Math.max(4, Math.round(size[0] * 1.2));
    const segY = Math.max(4, Math.round(size[1] * 0.6));
    const geometry = new THREE.BoxGeometry(size[0], size[1], size[2], segX, segY, 1);
    applyRoomAO(geometry, new THREE.Vector3(...position), aoBounds);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(...position);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    room.add(mesh);
    return mesh;
  }

  // Upgraded PBR materials
  const plaster = createPlasterMaterial(renderer, 0xd4ddd6, 23, true);
  const sidePlaster = createPlasterMaterial(renderer, 0xc0cec5, 47, true);
  const trim = createPaintedTrimMaterial(renderer, 0xebe8dc);
  const graphite = createBrushedMetalMaterial(renderer, { color: 0x2f3533, roughness: 0.48, metalness: 0.55, seed: 31 });
  const brass = createBrushedMetalMaterial(renderer, { color: 0xc2a052, roughness: 0.28, metalness: 0.85, seed: 67 });
  const walnut = woodMaterial(renderer, {
    color: 0x8f6b4d,
    repeatX: 1,
    repeatY: 1,
    roughness: 0.5,
    clearcoat: 0.26,
    clearcoatRoughness: 0.3,
    normalScale: 0.5,
  });
  const edgeWood = woodMaterial(renderer, {
    color: 0x76553b,
    repeatX: 1,
    repeatY: 1,
    roughness: 0.56,
    clearcoat: 0.16,
    clearcoatRoughness: 0.4,
    normalScale: 0.42,
  });
  const floorWood = createOakFloorMaterial(renderer);
  const rugMaterial = createRugMaterial(renderer);

  // Subdivided oak plank floor with soft architectural corner AO
  const floorGeo = new THREE.BoxGeometry(24, 0.18, 28, 20, 1, 22);
  applyRoomAO(floorGeo, new THREE.Vector3(0, FLOOR_HEIGHT - 0.09, 1), {
    ...aoBounds,
    floorY: FLOOR_HEIGHT - 10, // Don't darken entire floor by floorY itself; only darken wall edges!
    strength: 0.4,
  });
  const floorMesh = new THREE.Mesh(floorGeo, floorWood);
  floorMesh.name = 'Oak plank floor';
  floorMesh.position.set(0, FLOOR_HEIGHT - 0.09, 1);
  floorMesh.receiveShadow = true;
  room.add(floorMesh);

  // Rear plaster wall with true recessed window opening
  const wallDepth = 0.34;
  wallPanel('Rear wall, right', [14, 40, wallDepth], [4, 13.5, -8.62], plaster);
  wallPanel('Rear wall, left', [2.7, 40, wallDepth], [-9.65, 13.5, -8.62], plaster);
  wallPanel('Wall below window', [5.3, 3.8, wallDepth], [WINDOW_CENTER_X, -4.6, -8.62], plaster);
  wallPanel('Wall above window', [5.3, 30.1, wallDepth], [WINDOW_CENTER_X, 18.45, -8.62], plaster);

  // Left and right interior walls with baked corner AO
  for (const [x, material] of [[-11.1, sidePlaster], [11.1, plaster]] as const) {
    const geo = new THREE.PlaneGeometry(28, 40, 16, 20);
    // PlaneGeometry is in XY; rotate into YZ before applying world-space AO
    geo.rotateY(x < 0 ? Math.PI / 2 : -Math.PI / 2);
    applyRoomAO(geo, new THREE.Vector3(x, 13.5, 1), aoBounds);
    const wall = new THREE.Mesh(geo, material);
    wall.name = x < 0 ? 'Left wall' : 'Right wall';
    wall.position.set(x, 13.5, 1);
    wall.castShadow = wall.receiveShadow = true;
    room.add(wall);
  }

  // Baseboard skirting + delicate top bead molding
  box('Rear skirting', [22.2, 0.36, 0.12], [0, FLOOR_HEIGHT + 0.18, -8.4], trim);
  box('Rear skirting bead', [22.2, 0.04, 0.15], [0, FLOOR_HEIGHT + 0.37, -8.39], trim, true);
  box('Left skirting', [0.12, 0.36, 28], [-11.02, FLOOR_HEIGHT + 0.18, 1], trim);
  box('Left skirting bead', [0.15, 0.04, 28], [-11.0, FLOOR_HEIGHT + 0.37, 1], trim, true);
  box('Right skirting', [0.12, 0.36, 28], [11.02, FLOOR_HEIGHT + 0.18, 1], trim);
  box('Right skirting bead', [0.15, 0.04, 28], [11.0, FLOOR_HEIGHT + 0.37, 1], trim, true);

  // --- Exterior Sky, Moon, Sun, Clouds & Stars Backdrop ---
  const skyMaterial = createSkyBackdropMaterial();
  const skyBackdrop = new THREE.Mesh(new THREE.PlaneGeometry(18, 14), skyMaterial);
  skyBackdrop.name = 'Exterior sky dome';
  skyBackdrop.position.set(WINDOW_CENTER_X, WINDOW_CENTER_Y, -9.28);
  room.add(skyBackdrop);

  // Architectural recessed window casing, 3-bay sash with wide unobstructed center view & upper transom
  const windowLeft = WINDOW_CENTER_X - WINDOW_WIDTH / 2;
  const windowRight = WINDOW_CENTER_X + WINDOW_WIDTH / 2;
  const windowBottom = WINDOW_CENTER_Y - WINDOW_HEIGHT / 2;
  const windowTop = WINDOW_CENTER_Y + WINDOW_HEIGHT / 2;
  const transomY = 1.48;

  // Deep painted reveal jambs
  box('Window jamb left', [0.14, WINDOW_HEIGHT + 0.14, 0.44], [windowLeft, WINDOW_CENTER_Y, -8.56], trim);
  box('Window jamb right', [0.14, WINDOW_HEIGHT + 0.14, 0.44], [windowRight, WINDOW_CENTER_Y, -8.56], trim);
  box('Window header', [WINDOW_WIDTH + 0.28, 0.15, 0.44], [WINDOW_CENTER_X, windowTop, -8.56], trim);
  box('Window bottom rail', [WINDOW_WIDTH + 0.16, 0.12, 0.38], [WINDOW_CENTER_X, windowBottom + 0.04, -8.56], trim);
  // Subtle interior architrave trim
  box('Window outer trim left', [0.14, WINDOW_HEIGHT + 0.28, 0.06], [windowLeft - 0.1, WINDOW_CENTER_Y, -8.42], trim, true);
  box('Window outer trim right', [0.14, WINDOW_HEIGHT + 0.28, 0.06], [windowRight + 0.1, WINDOW_CENTER_Y, -8.42], trim, true);
  box('Window outer trim top', [WINDOW_WIDTH + 0.48, 0.16, 0.06], [WINDOW_CENTER_X, windowTop + 0.08, -8.42], trim, true);

  // Delicate mullions: upper transom bar + two slim side casement verticals (leaving center pane wide open for moon/sun!)
  box('Window transom bar', [WINDOW_WIDTH, 0.095, 0.22], [WINDOW_CENTER_X, transomY, -8.62], trim, true);
  for (const x of [windowLeft + 1.15, windowRight - 1.15]) {
    box('Window side mullion', [0.08, WINDOW_HEIGHT, 0.18], [x, WINDOW_CENTER_Y, -8.62], trim, true);
  }
  // Chamfered sill + under-sill apron
  box('Window sill', [WINDOW_WIDTH + 0.56, 0.15, 0.78], [WINDOW_CENTER_X, windowBottom - 0.06, -8.28], trim, true);
  box('Window sill apron', [WINDOW_WIDTH + 0.26, 0.14, 0.09], [WINDOW_CENTER_X, windowBottom - 0.2, -8.41], trim, true);

  // Subtle reflective glass pane
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xdbeaf5,
    transparent: true,
    opacity: 0.13,
    roughness: 0.06,
    metalness: 0.06,
    reflectivity: 0.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    depthWrite: false,
  });
  const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(WINDOW_WIDTH - 0.1, WINDOW_HEIGHT - 0.1), glassMaterial);
  glassPane.name = 'Window glass';
  glassPane.position.set(WINDOW_CENTER_X, WINDOW_CENTER_Y, -8.64);
  room.add(glassPane);

  // Potted terracotta succulent on the left corner of the windowsill
  const plantGroup = new THREE.Group();
  plantGroup.name = 'Windowsill potted plant';
  plantGroup.position.set(-7.52, windowBottom + 0.015, -8.14);
  room.add(plantGroup);
  const terracotta = new THREE.MeshStandardMaterial({ color: 0xb66547, roughness: 0.88, metalness: 0.02 });
  const soil = new THREE.MeshStandardMaterial({ color: 0x382a20, roughness: 0.98 });
  const leafMat = new THREE.MeshStandardMaterial({ color: 0x4b7454, roughness: 0.62, metalness: 0.02 });
  const leafLightMat = new THREE.MeshStandardMaterial({ color: 0x678f69, roughness: 0.58, metalness: 0.02 });

  const potBody = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.17, 0.36, 24), terracotta);
  potBody.position.y = 0.18;
  potBody.castShadow = potBody.receiveShadow = true;
  plantGroup.add(potBody);
  const potRim = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.25, 0.075, 24), terracotta);
  potRim.position.y = 0.34;
  potRim.castShadow = potRim.receiveShadow = true;
  plantGroup.add(potRim);
  const potSoil = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.02, 20), soil);
  potSoil.position.y = 0.35;
  plantGroup.add(potSoil);

  const leafGeo = new THREE.SphereGeometry(0.11, 10, 8);
  leafGeo.scale(0.62, 1.55, 0.32);
  for (let ring = 0; ring < 2; ring++) {
    const count = ring === 0 ? 7 : 5;
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + ring * 0.45;
      const leaf = new THREE.Mesh(leafGeo, ring === 0 ? leafMat : leafLightMat);
      const tilt = ring === 0 ? 0.62 : 0.3;
      const r = ring === 0 ? 0.12 : 0.06;
      leaf.position.set(Math.cos(angle) * r, 0.45 + ring * 0.06, Math.sin(angle) * r);
      leaf.rotation.order = 'YXZ';
      leaf.rotation.y = -angle + Math.PI / 2;
      leaf.rotation.x = tilt;
      leaf.castShadow = leaf.receiveShadow = true;
      plantGroup.add(leaf);
    }
  }

  // --- Woven Rug with Fringe & Under-Rug Contact Shadow ---
  const rugShadow = createContactShadow(14.7, 10.8, 0.35, 'rect');
  rugShadow.position.set(0, FLOOR_HEIGHT + 0.004, 0.25);
  room.add(rugShadow);
  box('Woven herringbone rug', [14.2, 0.04, 10.3], [0, FLOOR_HEIGHT + 0.025, 0.25], rugMaterial, true);
  // Subtle natural oatmeal fringe along both short ends of the rug
  const fringeMat = new THREE.MeshStandardMaterial({ color: 0xc9c0a8, roughness: 0.96 });
  for (const x of [-7.18, 7.18]) {
    box('Rug fringe', [0.16, 0.014, 10.1], [x, FLOOR_HEIGHT + 0.012, 0.25], fringeMat);
  }

  // --- Solid Walnut Maker Table ---
  box('Solid walnut tabletop', [12, 0.4, 8], [0, -2, 0], walnut, true);
  for (const z of [-3.35, 3.35]) box('Long table apron', [10.9, 0.58, 0.16], [0, -2.49, z], edgeWood, true);
  for (const x of [-5.35, 5.35]) box('End table apron', [0.16, 0.58, 6.7], [x, -2.49, 0], edgeWood, true);
  for (const x of [-5.3, 5.3]) {
    for (const z of [-3.3, 3.3]) {
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.165, 4.3, 8), edgeWood);
      leg.name = 'Tapered walnut table leg';
      leg.position.set(x, -4.35, z);
      leg.rotation.y = Math.PI / 8;
      leg.castShadow = leg.receiveShadow = true;
      room.add(leg);
      const ferrule = new THREE.Mesh(new THREE.CylinderGeometry(0.172, 0.155, 0.24, 16), brass);
      ferrule.name = 'Brass foot ferrule';
      ferrule.position.set(x, FLOOR_HEIGHT + 0.13, z);
      ferrule.castShadow = ferrule.receiveShadow = true;
      room.add(ferrule);
      const legShadow = createContactShadow(0.75, 0.75, 0.45, 'ellipse');
      legShadow.position.set(x, FLOOR_HEIGHT + 0.048, z);
      room.add(legShadow);
    }
  }
  // Soft ambient shadow beneath the table on the rug
  const tableUnderShadow = createContactShadow(11.6, 7.6, 0.26, 'rect');
  tableUnderShadow.position.set(0, FLOOR_HEIGHT + 0.049, 0);
  room.add(tableUnderShadow);

  const tableBody = new CANNON.Body({ mass: 0, shape: new CANNON.Box(new CANNON.Vec3(6, 0.2, 4)) });
  tableBody.position.set(0, -2, 0);
  world.addBody(tableBody);

  // --- Wall Shelf, Cloth-Bound Manuals & Brass/Graphite Parts Tin ---
  box('Wall shelf', [5.2, 0.16, 0.88], [3.9, 0, -8.02], edgeWood, true);
  for (const x of [1.95, 5.85]) {
    box('Shelf bracket vertical', [0.065, 0.72, 0.065], [x, -0.36, -8.39], graphite);
    box('Shelf bracket arm', [0.065, 0.065, 0.68], [x, -0.09, -8.08], graphite);
    const strut = box('Shelf bracket diagonal', [0.045, 0.76, 0.045], [x, -0.38, -8.14], graphite);
    strut.rotation.x = Math.PI / 4;
  }

  const bookSpecs = [
    { color: 0x2d545c, h: 1.12, w: 0.25, d: 0.56 },
    { color: 0xc4ad72, h: 1.24, w: 0.28, d: 0.58 },
    { color: 0x874b46, h: 1.04, w: 0.24, d: 0.52 },
    { color: 0x415b4f, h: 1.18, w: 0.26, d: 0.55 },
    { color: 0xd8d2be, h: 1.08, w: 0.23, d: 0.52 },
  ];
  let bookCursorX = 1.88;
  bookSpecs.forEach((spec) => {
    const mat = createWovenClothMaterial(renderer, spec.color, { repeatX: 3, repeatY: 6, roughness: 0.88 });
    const x = bookCursorX + spec.w / 2;
    bookCursorX += spec.w + 0.035;
    box('Workshop manual', [spec.w, spec.h, spec.d], [x, spec.h / 2 + 0.08, -8.02], mat, true);
    for (const yOff of [0.22, spec.h - 0.16]) {
      box('Book spine band', [spec.w + 0.008, 0.032, 0.012], [x, yOff + 0.08, -8.02 + spec.d / 2 + 0.004], brass);
    }
  });
  // One leaning technical handbook resting against the row
  const leaningMat = createWovenClothMaterial(renderer, 0x5c4a3e, { repeatX: 3, repeatY: 6, roughness: 0.88 });
  const leaningBook = box('Leaning manual', [0.22, 1.02, 0.52], [bookCursorX + 0.24, 0.57, -8.02], leaningMat, true);
  leaningBook.rotation.z = 0.24;

  // Vintage metal parts tin with lid & brass clasp
  box('Parts tin', [1.26, 0.46, 0.58], [5.25, 0.31, -8.0], graphite, true);
  box('Parts tin lid', [1.3, 0.055, 0.62], [5.25, 0.56, -8.0], brass, true);
  box('Parts tin clasp', [0.16, 0.09, 0.03], [5.25, 0.49, -7.7], brass, true);
  box('Parts tin label', [0.46, 0.18, 0.01], [5.25, 0.31, -7.705], trim);

  // --- Framed Retro Schematic Print on Rear Wall ---
  const frameGroup = new THREE.Group();
  frameGroup.name = 'Framed harmonic print';
  frameGroup.position.set(8.2, 0.5, -8.42);
  room.add(frameGroup);
  box('Print frame', [2.15, 2.65, 0.09], [0, 0, 0], edgeWood, true, frameGroup);
  const artMat = new THREE.MeshStandardMaterial({
    map: createSchematicArtworkTexture(renderer),
    roughness: 0.62,
  });
  const artMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.94, 2.44), artMat);
  artMesh.position.z = 0.048;
  artMesh.receiveShadow = true;
  frameGroup.add(artMesh);
  const artGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(1.94, 2.44),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.08,
      roughness: 0.08,
      clearcoat: 1.0,
      depthWrite: false,
    })
  );
  artGlass.position.z = 0.052;
  frameGroup.add(artGlass);

  // =========================================================================
  // PRACTICAL LAMPS (All 3 smoothly respond to TimeOfDayState.lampLevel!)
  // =========================================================================
  const haloTexture = createBulbHaloTexture();

  // --- Lamp 1: Upgraded Brass & Enamel Desk Lamp (tabletop right rear) ---
  const deskLamp = new THREE.Group();
  deskLamp.name = 'Brass desk lamp';
  deskLamp.position.set(4.65, TABLE_TOP, -2.85);
  room.add(deskLamp);

  const deskLampShadow = createContactShadow(1.3, 1.3, 0.42, 'ellipse');
  deskLampShadow.position.set(0, 0.004, 0);
  deskLamp.add(deskLampShadow);

  function addLampPart(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    position: [number, number, number],
    parent: THREE.Object3D = deskLamp
  ) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(...position);
    mesh.castShadow = mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  // Weighted stepped base + tiny brass switch
  addLampPart(new THREE.CylinderGeometry(0.49, 0.54, 0.09, 40), graphite, [0, 0.045, 0]);
  addLampPart(new THREE.CylinderGeometry(0.36, 0.46, 0.07, 36), graphite, [0, 0.12, 0]);
  addLampPart(new THREE.CylinderGeometry(0.11, 0.13, 0.06, 24), brass, [0, 0.18, 0]);
  const switchBtn = addLampPart(new THREE.CylinderGeometry(0.035, 0.035, 0.05, 16), brass, [-0.26, 0.16, 0.22]);
  switchBtn.rotation.x = 0.25;

  // Articulated brass stem + knuckle joint
  const lowerStem = addLampPart(new THREE.CylinderGeometry(0.048, 0.054, 1.65, 20), brass, [0.06, 0.98, 0]);
  lowerStem.rotation.z = -0.08;
  addLampPart(new THREE.SphereGeometry(0.082, 20, 16), brass, [0.13, 1.82, 0]);
  const upperArm = addLampPart(new THREE.CylinderGeometry(0.042, 0.046, 0.55, 20), brass, [-0.04, 2.02, 0.08]);
  upperArm.rotation.z = 0.52;
  upperArm.rotation.x = 0.22;

  // Enameled green outer shade + warm emissive inner liner
  const shadeOuterMat = new THREE.MeshPhysicalMaterial({
    color: 0x2f5044,
    roughness: 0.26,
    metalness: 0.12,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
  });
  const shadeInnerMat = new THREE.MeshStandardMaterial({
    color: 0xf0e4c8,
    emissive: new THREE.Color(0xffb55c),
    emissiveIntensity: 0,
    roughness: 0.45,
    side: THREE.BackSide,
  });

  const shadeGroup = new THREE.Group();
  shadeGroup.position.set(-0.22, 2.1, 0.14);
  shadeGroup.rotation.z = 0.22;
  shadeGroup.rotation.x = 0.18;
  deskLamp.add(shadeGroup);

  addLampPart(new THREE.CylinderGeometry(0.14, 0.22, 0.16, 28), brass, [0, 0.26, 0], shadeGroup);
  addLampPart(new THREE.CylinderGeometry(0.22, 0.66, 0.5, 40, 1, true), shadeOuterMat, [0, -0.03, 0], shadeGroup);
  const innerShade = new THREE.Mesh(new THREE.CylinderGeometry(0.214, 0.652, 0.495, 40, 1, true), shadeInnerMat);
  innerShade.position.set(0, -0.03, 0);
  shadeGroup.add(innerShade);
  // Subtle brass shade rim ring
  const shadeRim = new THREE.Mesh(new THREE.TorusGeometry(0.655, 0.015, 10, 48), brass);
  shadeRim.rotation.x = Math.PI / 2;
  shadeRim.position.y = -0.28;
  shadeGroup.add(shadeRim);

  const deskBulbMat = new THREE.MeshStandardMaterial({
    color: 0xefe9d8,
    emissive: new THREE.Color(0xffda94),
    emissiveIntensity: 0,
    roughness: 0.2,
  });
  const deskBulb = new THREE.Mesh(new THREE.SphereGeometry(0.125, 20, 14), deskBulbMat);
  deskBulb.position.set(0, -0.14, 0);
  shadeGroup.add(deskBulb);

  const deskHaloMat = new THREE.SpriteMaterial({
    map: haloTexture,
    color: 0xffca7a,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const deskHalo = new THREE.Sprite(deskHaloMat);
  deskHalo.position.set(0, -0.2, 0);
  deskHalo.scale.set(0.95, 0.95, 1);
  shadeGroup.add(deskHalo);

  // Shadow-casting warm tungsten SpotLight positioned cleanly at the open shade mouth
  const deskSpotLight = new THREE.SpotLight(0xffc272, 0, 14, Math.PI / 2.5, 0.85, 1.55);
  deskSpotLight.position.set(4.36, TABLE_TOP + 1.76, -2.58);
  deskSpotLight.target.position.set(2.95, TABLE_TOP, -1.15);
  deskSpotLight.castShadow = true;
  deskSpotLight.shadow.mapSize.set(1024, 1024);
  deskSpotLight.shadow.camera.near = 0.25;
  deskSpotLight.shadow.camera.far = 14;
  deskSpotLight.shadow.bias = -0.0005;
  deskSpotLight.shadow.normalBias = 0.02;
  scene.add(deskSpotLight, deskSpotLight.target);

  // Warm soft bounce around the desk lamp
  const deskBounceLight = new THREE.PointLight(0xffb45e, 0, 7.5, 1.8);
  deskBounceLight.position.set(4.35, TABLE_TOP + 1.6, -2.55);
  scene.add(deskBounceLight);

  // --- Lamp 2: Mid-Century Brass & Frosted Opal-Glass Wall Sconce (rear wall between window & shelf) ---
  const sconceGroup = new THREE.Group();
  sconceGroup.name = 'Brass wall sconce';
  sconceGroup.position.set(-1.25, 1.05, -8.44);
  room.add(sconceGroup);

  const canopy = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.06, 28), brass);
  canopy.rotation.x = Math.PI / 2;
  canopy.castShadow = canopy.receiveShadow = true;
  sconceGroup.add(canopy);

  const sconceStem = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.42, 16), brass);
  sconceStem.rotation.x = Math.PI / 2;
  sconceStem.position.set(0, -0.02, 0.2);
  sconceStem.castShadow = true;
  sconceGroup.add(sconceStem);

  const sconceCup = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.065, 0.14, 20), brass);
  sconceCup.position.set(0, 0.05, 0.4);
  sconceCup.castShadow = true;
  sconceGroup.add(sconceCup);

  const sconceGlobeMat = new THREE.MeshPhysicalMaterial({
    color: 0xf4efe4,
    emissive: new THREE.Color(0xffbd6b),
    emissiveIntensity: 0,
    roughness: 0.28,
    metalness: 0.0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.22,
  });
  const sconceGlobe = new THREE.Mesh(new THREE.SphereGeometry(0.27, 28, 20), sconceGlobeMat);
  sconceGlobe.position.set(0, 0.32, 0.4);
  sconceGlobe.castShadow = true;
  sconceGroup.add(sconceGlobe);

  const sconceHaloMat = new THREE.SpriteMaterial({
    map: haloTexture,
    color: 0xffc272,
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const sconceHalo = new THREE.Sprite(sconceHaloMat);
  sconceHalo.position.set(0, 0.32, 0.48);
  sconceHalo.scale.set(1.5, 1.5, 1);
  sconceGroup.add(sconceHalo);

  const sconceLight = new THREE.PointLight(0xffb866, 0, 14, 1.7);
  sconceLight.position.set(-1.25, 1.38, -7.7);
  scene.add(sconceLight);

  // --- Lamp 3: Mid-Century Tripod Linen Floor Lamp (left side of room) ---
  const floorLamp = new THREE.Group();
  floorLamp.name = 'Tripod linen floor lamp';
  floorLamp.position.set(-9.05, FLOOR_HEIGHT, -3.0);
  room.add(floorLamp);

  const floorLampShadow = createContactShadow(2.2, 2.2, 0.36, 'ellipse');
  floorLampShadow.position.y = 0.008;
  floorLamp.add(floorLampShadow);

  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.3;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.032, 5.2, 12), edgeWood);
    leg.position.set(Math.cos(a) * 0.42, 2.55, Math.sin(a) * 0.42);
    leg.rotation.order = 'YXZ';
    leg.rotation.y = -a;
    leg.rotation.z = -0.14;
    leg.castShadow = leg.receiveShadow = true;
    floorLamp.add(leg);
  }
  const floorPole = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 1.25, 16), brass);
  floorPole.position.y = 5.4;
  floorPole.castShadow = true;
  floorLamp.add(floorPole);

  const floorShadeMat = createWovenClothMaterial(renderer, 0xeae2cf, {
    weaveHex: 0xd6cab0,
    repeatX: 6,
    repeatY: 3,
    roughness: 0.9,
    side: THREE.DoubleSide,
  });
  floorShadeMat.emissive = new THREE.Color(0xffac4d);
  floorShadeMat.emissiveIntensity = 0;

  const floorShade = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.9, 1.22, 36, 1, true), floorShadeMat);
  floorShade.position.y = 5.82;
  floorShade.castShadow = floorShade.receiveShadow = true;
  floorLamp.add(floorShade);

  const floorLampLight = new THREE.PointLight(0xffb562, 0, 17, 1.65);
  floorLampLight.position.set(-8.65, FLOOR_HEIGHT + 5.75, -2.85);
  scene.add(floorLampLight);

  // --- Volumetric Window Light Beam & Floating Dust Motes ---
  const beamMat = createLightBeamMaterial();
  const beamGroup = new THREE.Group();
  beamGroup.name = 'Window light beam';
  beamGroup.position.set(WINDOW_CENTER_X, WINDOW_CENTER_Y + 0.1, -8.38);
  room.add(beamGroup);

  const beamPlane1 = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 9.6), beamMat);
  beamPlane1.position.set(1.5, -2.55, 3.6);
  beamPlane1.rotation.set(-0.82, 0.34, -0.22);
  beamGroup.add(beamPlane1);

  const beamPlane2 = new THREE.Mesh(new THREE.PlaneGeometry(4.9, 9.2), beamMat);
  beamPlane2.position.set(1.65, -1.95, 3.75);
  beamPlane2.rotation.set(-0.78, 0.34, -0.22);
  beamGroup.add(beamPlane2);

  // Gentle floating dust motes catching sunlight/moonlight near the window & table
  const moteCount = 48;
  const motePositions = new Float32Array(moteCount * 3);
  const moteSeeds = new Float32Array(moteCount * 3);
  for (let i = 0; i < moteCount; i++) {
    motePositions[i * 3] = -7.6 + ((i * 1.6180339) % 1) * 9.5;
    motePositions[i * 3 + 1] = -1.4 + (((i * 2.7182818) % 1) * 4.4);
    motePositions[i * 3 + 2] = -7.8 + (((i * 3.1415926) % 1) * 9.2);
    moteSeeds[i * 3] = i * 0.73;
    moteSeeds[i * 3 + 1] = 0.25 + (i % 5) * 0.08;
    moteSeeds[i * 3 + 2] = 0.12 + (i % 7) * 0.04;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePositions, 3));
  const moteMat = new THREE.PointsMaterial({
    map: haloTexture,
    color: 0xfff0d2,
    size: 0.09,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const motes = new THREE.Points(moteGeo, moteMat);
  motes.name = 'Floating dust motes';
  room.add(motes);

  // --- Reflection Environment, Ambient, Key Light (Sun/Moon), Bounce & Atmospheric Fog ---
  const environment = new RoomEnvironment();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(environment, 0.04).texture;
  scene.environmentIntensity = 0.45;
  environment.dispose();
  pmrem.dispose();

  const fog = new THREE.FogExp2(0xcad6d0, 0.0085);
  scene.fog = fog;

  const hemiLight = new THREE.HemisphereLight(0xcce2f2, 0x856d53, 0.68);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfff1dc, 3.3);
  keyLight.position.set(-6.5, 7, -9.5);
  keyLight.target.position.set(0.4, -2, 0.6);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(2048, 2048);
  keyLight.shadow.camera.left = -13.5;
  keyLight.shadow.camera.right = 13.5;
  keyLight.shadow.camera.top = 13.5;
  keyLight.shadow.camera.bottom = -13.5;
  keyLight.shadow.camera.near = 0.5;
  keyLight.shadow.camera.far = 42;
  keyLight.shadow.normalBias = 0.025;
  keyLight.shadow.bias = -0.0002;
  scene.add(keyLight, keyLight.target);

  const bounceLight = new THREE.DirectionalLight(0xd6e6f2, 0.38);
  bounceLight.position.set(6, 2, 8);
  scene.add(bounceLight);

  function updateTimeOfDay(hour: number, elapsedSeconds: number): TimeOfDayState {
    const state = evaluateTimeOfDay(hour);

    // Update sky shader uniforms
    const u = skyMaterial.uniforms;
    u.uTime.value = elapsedSeconds;
    u.uSkyZenith.value.copy(state.skyZenith);
    u.uSkyMid.value.copy(state.skyMid);
    u.uSkyHorizon.value.copy(state.skyHorizon);
    u.uCloudTint.value.copy(state.cloudTint);
    u.uCloudRim.value.copy(state.cloudRim);
    u.uHorizonGlow.value.copy(state.horizonGlow);
    u.uHorizonGlowStrength.value = state.horizonGlowStrength;
    u.uSunPos.value.copy(state.sunPos);
    u.uSunVis.value = state.sunVisibility;
    u.uSunColor.value.copy(state.sunColor);
    u.uMoonPos.value.copy(state.moonPos);
    u.uMoonVis.value = state.moonVisibility;
    u.uStarIntensity.value = state.starIntensity;
    u.uNightFactor.value = state.nightFactor;

    // Update window glass reflection tint subtly between crisp daylight and dark evening glass
    glassMaterial.color.setHex(state.isDark ? 0x26354a : 0xdbeaf5);
    glassMaterial.opacity = THREE.MathUtils.lerp(0.11, 0.18, state.nightFactor);

    // Update scene background, fog, environment, and exposure
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(state.backgroundColor);
    } else {
      scene.background = state.backgroundColor.clone();
    }
    fog.color.copy(state.fogColor);
    fog.density = THREE.MathUtils.lerp(0.007, 0.0115, state.nightFactor);
    scene.environmentIntensity = state.environmentIntensity;
    renderer.toneMappingExposure = state.exposure;

    // Update sun / moon directional key light & ambient fill
    keyLight.color.copy(state.keyLightColor);
    keyLight.intensity = state.keyLightIntensity;
    keyLight.position.copy(state.keyLightPosition);
    hemiLight.color.copy(state.hemiSkyColor);
    hemiLight.groundColor.copy(state.hemiGroundColor);
    hemiLight.intensity = state.hemiIntensity;
    bounceLight.color.copy(state.bounceColor);
    bounceLight.intensity = state.bounceIntensity;

    // Update practical lamps with very gentle organic tungsten warmth
    const L = state.lampLevel;
    const flicker = 1 + Math.sin(elapsedSeconds * 3.1) * 0.008;

    // 1. Desk lamp
    deskSpotLight.intensity = 42 * L * flicker;
    deskSpotLight.visible = L > 0.01;
    deskBounceLight.intensity = 4.8 * L * flicker;
    deskBounceLight.visible = L > 0.01;
    deskBulbMat.emissiveIntensity = 3.2 * L;
    shadeInnerMat.emissiveIntensity = 1.65 * L;
    deskHaloMat.opacity = 0.62 * L;

    // 2. Wall sconce
    sconceLight.intensity = 15.5 * L * flicker;
    sconceLight.visible = L > 0.01;
    sconceGlobeMat.emissiveIntensity = 2.25 * L;
    sconceHaloMat.opacity = 0.58 * L;

    // 3. Tripod floor lamp
    floorLampLight.intensity = 19 * L * flicker;
    floorLampLight.visible = L > 0.01;
    floorShadeMat.emissiveIntensity = 1.35 * L;

    // Update window light beam & drifting dust motes
    beamMat.uniforms.uColor.value.copy(state.beamColor);
    beamMat.uniforms.uOpacity.value = state.beamOpacity;
    beamGroup.visible = state.beamOpacity > 0.01;

    moteMat.color.copy(state.beamColor);
    moteMat.opacity = THREE.MathUtils.clamp(state.beamOpacity * 2.1, 0.08, 0.38);
    const posAttr = moteGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < moteCount; i++) {
      const seed = moteSeeds[i * 3];
      const speed = moteSeeds[i * 3 + 1];
      const amp = moteSeeds[i * 3 + 2];
      const baseX = -7.6 + ((i * 1.6180339) % 1) * 9.5;
      const baseY = -1.4 + (((i * 2.7182818) % 1) * 4.4);
      const baseZ = -7.8 + (((i * 3.1415926) % 1) * 9.2);
      posAttr.setXYZ(
        i,
        baseX + Math.sin(elapsedSeconds * speed + seed) * amp * 1.8,
        baseY + Math.cos(elapsedSeconds * speed * 0.7 + seed * 1.3) * amp,
        baseZ + Math.sin(elapsedSeconds * speed * 0.5 + seed * 2.1) * amp * 1.4
      );
    }
    posAttr.needsUpdate = true;

    return state;
  }

  return { updateTimeOfDay };
}
