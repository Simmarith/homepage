import * as THREE from 'three';

function hash2D(x: number, y: number, seed: number): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

/** Tileable 2D value noise with smooth quintic interpolation. */
function tileableValueNoise(x: number, y: number, periodX: number, periodY: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);

  const x0 = ((xi % periodX) + periodX) % periodX;
  const x1 = (x0 + 1) % periodX;
  const y0 = ((yi % periodY) + periodY) % periodY;
  const y1 = (y0 + 1) % periodY;

  const n00 = hash2D(x0, y0, seed);
  const n10 = hash2D(x1, y0, seed);
  const n01 = hash2D(x0, y1, seed);
  const n11 = hash2D(x1, y1, seed);

  const nx0 = n00 + (n10 - n00) * u;
  const nx1 = n01 + (n11 - n01) * u;
  return nx0 + (nx1 - nx0) * v;
}

/** Tileable fractal Brownian motion in [0, 1]. */
function tileableFbm(
  u: number,
  v: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  seed: number
): number {
  let value = 0;
  let amplitude = 0.5;
  let norm = 0;
  let px = basePeriodX;
  let py = basePeriodY;
  for (let i = 0; i < octaves; i++) {
    value += amplitude * tileableValueNoise(u * px, v * py, px, py, seed + i * 97);
    norm += amplitude;
    amplitude *= 0.5;
    px *= 2;
    py *= 2;
  }
  return value / norm;
}

/** Converts a grayscale height buffer (0..1) into a tileable tangent-space normal map. */
export function heightToNormalTexture(
  heights: Float32Array,
  width: number,
  height: number,
  strength: number,
  anisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const data = img.data;

  const sample = (x: number, y: number) => {
    const wx = ((x % width) + width) % width;
    const wy = ((y % height) + height) % height;
    return heights[wy * width + wx];
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Sobel filter for smooth, artifact-free derivatives
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = -dy * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (y * width + x) * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = anisotropy;
  return texture;
}

function grayscaleToTexture(
  values: Float32Array,
  width: number,
  height: number,
  anisotropy = 4
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const data = img.data;
  for (let i = 0; i < values.length; i++) {
    const c = Math.max(0, Math.min(255, Math.round(values[i] * 255)));
    const idx = i * 4;
    data[idx] = c;
    data[idx + 1] = c;
    data[idx + 2] = c;
    data[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = anisotropy;
  return texture;
}

/** Repeatable fine micro-grain texture for plastic, plaster, and paper. */
export function grainTexture(size = 128, seed = 17): THREE.CanvasTexture {
  const values = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const fine = hash2D(x, y, seed) * 0.45 + tileableValueNoise(x * 0.25, y * 0.25, size / 4, size / 4, seed + 19) * 0.55;
      values[y * size + x] = 0.42 + fine * 0.16;
    }
  }
  return grayscaleToTexture(values, size, size, 2);
}

interface WoodMaterialOptions {
  color: number;
  repeatX?: number;
  repeatY?: number;
  roughness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  normalScale?: number;
}

/**
 * Rich PBR wood material backed by /wood.png with derived normal & roughness maps
 * extracted directly from the actual wood grain luminance once loaded.
 */
export function woodMaterial(
  renderer: THREE.WebGLRenderer,
  colorOrOptions: number | WoodMaterialOptions,
  repeatX = 1,
  repeatY = 1
): THREE.MeshPhysicalMaterial {
  const opts: WoodMaterialOptions =
    typeof colorOrOptions === 'number'
      ? { color: colorOrOptions, repeatX, repeatY }
      : colorOrOptions;

  const rx = opts.repeatX ?? 1;
  const ry = opts.repeatY ?? 1;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const material = new THREE.MeshPhysicalMaterial({
    color: opts.color,
    roughness: opts.roughness ?? 0.56,
    metalness: 0.02,
    clearcoat: opts.clearcoat ?? 0.18,
    clearcoatRoughness: opts.clearcoatRoughness ?? 0.36,
    normalScale: new THREE.Vector2(opts.normalScale ?? 0.45, opts.normalScale ?? 0.45),
  });

  const loader = new THREE.TextureLoader();
  const map = loader.load('/wood.png', (loadedTex) => {
    const img = loadedTex.image as HTMLImageElement | undefined;
    if (!img || !img.width || !img.height) return;

    const w = 512;
    const h = 512;
    const offscreen = document.createElement('canvas');
    offscreen.width = w;
    offscreen.height = h;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(img, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const heights = new Float32Array(w * h);
    const rough = new Float32Array(w * h);

    for (let i = 0; i < w * h; i++) {
      const r = pixels[i * 4] / 255;
      const g = pixels[i * 4 + 1] / 255;
      const b = pixels[i * 4 + 2] / 255;
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      // Dark pores & plank seams recess inward and have slightly higher roughness
      heights[i] = lum;
      rough[i] = THREE.MathUtils.clamp(0.42 + (1.0 - lum) * 0.46, 0.32, 0.92);
    }

    const normalMap = heightToNormalTexture(heights, w, h, 2.2, anisotropy);
    normalMap.repeat.set(rx, ry);
    const roughnessMap = grayscaleToTexture(rough, w, h, anisotropy);
    roughnessMap.repeat.set(rx, ry);

    material.normalMap = normalMap;
    material.roughnessMap = roughnessMap;
    material.needsUpdate = true;
  });

  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rx, ry);
  map.anisotropy = anisotropy;
  material.map = map;
  return material;
}

/** Staggered oak hardwood floorboard PBR material with per-plank tone, beveled seams, and specular sheen. */
export function createOakFloorMaterial(renderer: THREE.WebGLRenderer): THREE.MeshPhysicalMaterial {
  const size = 1024;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  const plankRows = 8;
  const rowH = size / plankRows;

  for (let y = 0; y < size; y++) {
    const row = Math.floor(y / rowH);
    const localY = (y - row * rowH) / rowH; // 0..1 across plank width
    const rowStagger = Math.floor(hash2D(row, 11, 307) * size);
    const planksPerRow = 2;
    const plankLen = size / planksPerRow;

    for (let x = 0; x < size; x++) {
      const sx = (x + rowStagger) % size;
      const col = Math.floor(sx / plankLen);
      const localX = (sx - col * plankLen) / plankLen;

      // Per-plank warm/cool oak tone variation
      const plankSeed = row * 31 + col * 13 + 7;
      const toneShift = (hash2D(row, col, 409) - 0.5) * 26;
      const warmthShift = (hash2D(row, col, 811) - 0.5) * 14;

      // Elongated wood grain fibers along X
      const u = x / size;
      const v = y / size;
      const warp = tileableFbm(u, v, 4, 8, 3, plankSeed) * 0.25;
      const grainRing = Math.sin((localY * 11 + warp * 9.5 + hash2D(row, col, 99) * 6) * Math.PI);
      const fineFiber = tileableFbm(u, v, 6, 48, 3, plankSeed + 101);
      const grain = grainRing * 0.5 + 0.5;

      // Micro-beveled plank seams
      const seamY = Math.min(localY, 1 - localY) * rowH;
      const seamX = Math.min(localX, 1 - localX) * plankLen;
      const bevelY = THREE.MathUtils.smoothstep(seamY, 0, 3.2);
      const bevelX = THREE.MathUtils.smoothstep(seamX, 0, 2.8);
      const seam = bevelY * bevelX;

      const shade = 0.86 + grain * 0.14 + (fineFiber - 0.5) * 0.12;
      const seamDarken = 0.38 + 0.62 * seam;

      const r = THREE.MathUtils.clamp((166 + toneShift + warmthShift) * shade * seamDarken, 24, 240);
      const g = THREE.MathUtils.clamp((132 + toneShift * 0.85) * shade * seamDarken, 20, 220);
      const b = THREE.MathUtils.clamp((96 + toneShift * 0.65 - warmthShift * 0.4) * shade * seamDarken, 16, 195);

      const idx = (y * size + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = 255;

      const i = y * size + x;
      heights[i] = (0.35 + grain * 0.2 + fineFiber * 0.25) * seam;
      rough[i] = THREE.MathUtils.clamp(0.46 + (1 - grain) * 0.22 + (1 - seam) * 0.38, 0.36, 0.96);
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3.5, 4.2);
  map.anisotropy = anisotropy;

  const normalMap = heightToNormalTexture(heights, size, size, 2.8, anisotropy);
  normalMap.repeat.set(3.5, 4.2);
  const roughnessMap = grayscaleToTexture(rough, size, size, anisotropy);
  roughnessMap.repeat.set(3.5, 4.2);

  return new THREE.MeshPhysicalMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap,
    roughness: 0.72,
    metalness: 0.02,
    clearcoat: 0.14,
    clearcoatRoughness: 0.42,
    vertexColors: true,
  });
}

/** Tactile Venetian / limewash plaster PBR material with trowel strokes and fine mineral grit. */
export function createPlasterMaterial(
  renderer: THREE.WebGLRenderer,
  baseHex: number,
  seed = 23,
  useVertexColors = true
): THREE.MeshStandardMaterial {
  const size = 512;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const base = new THREE.Color(baseHex);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = colorCanvas.height = size;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      // Broad soft limewash clouding + directional trowel sweep + fine mineral grain
      const broad = tileableFbm(u, v, 3, 3, 4, seed);
      const trowel = tileableFbm(u, v, 6, 12, 3, seed + 53);
      const grit = hash2D(x, y, seed + 131);

      const mottle = 0.91 + broad * 0.13 + (trowel - 0.5) * 0.05 + (grit - 0.5) * 0.025;
      const idx = (y * size + x) * 4;
      data[idx] = Math.min(255, Math.round(base.r * 255 * mottle));
      data[idx + 1] = Math.min(255, Math.round(base.g * 255 * mottle));
      data[idx + 2] = Math.min(255, Math.round(base.b * 255 * mottle));
      data[idx + 3] = 255;

      const i = y * size + x;
      heights[i] = trowel * 0.55 + broad * 0.25 + grit * 0.2;
      rough[i] = THREE.MathUtils.clamp(0.84 + (1 - broad) * 0.12 + grit * 0.04, 0.8, 0.99);
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3.5, 4.5);
  map.anisotropy = anisotropy;

  const normalMap = heightToNormalTexture(heights, size, size, 1.35, anisotropy);
  normalMap.repeat.set(3.5, 4.5);
  const roughnessMap = grayscaleToTexture(rough, size, size, anisotropy);
  roughnessMap.repeat.set(3.5, 4.5);

  return new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap,
    roughness: 0.95,
    metalness: 0,
    vertexColors: useVertexColors,
  });
}

/** Full-rug woven herringbone textile PBR material with stitched border frame and yarn relief. */
export function createRugMaterial(renderer: THREE.WebGLRenderer): THREE.MeshStandardMaterial {
  const width = 1024;
  const height = 768;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = width;
  colorCanvas.height = height;
  const ctx = colorCanvas.getContext('2d')!;
  const img = ctx.createImageData(width, height);
  const data = img.data;
  const heights = new Float32Array(width * height);
  const rough = new Float32Array(width * height);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = x / width;
      const v = y / height;

      // Border band geometry
      const edgeX = Math.min(u, 1 - u);
      const edgeY = Math.min(v, 1 - v);
      const edgeDist = Math.min(edgeX * 1.35, edgeY);
      const isOuterBorder = edgeDist < 0.052;
      const isInnerStripe = edgeDist >= 0.068 && edgeDist < 0.088;

      // Woven herringbone yarn relief
      const warpPhase = Math.sin(x * 0.92);
      const zig = Math.floor(x / 10) % 2 === 0 ? x + y : x - y;
      const twill = Math.sin(zig * 0.62) * 0.5 + 0.5;
      const weft = Math.sin(y * 1.15) * 0.5 + 0.5;
      const yarnNoise = tileableFbm(u, v, 16, 12, 3, 613);
      const fiber = hash2D(x, y, 719);

      // Sage / olive / oatmeal natural woven wool palette
      let r = 108;
      let g = 123;
      let b = 112;

      if (isOuterBorder) {
        r = 74;
        g = 88;
        b = 79;
      } else if (isInnerStripe) {
        r = 178;
        g = 171;
        b = 148;
      } else {
        // Blend sage warp with oatmeal weft flecks
        const mix = twill * 0.55 + weft * 0.25;
        r = 96 + mix * 44;
        g = 112 + mix * 42;
        b = 100 + mix * 33;
      }

      // Subtle mottled organic dye & fiber variation
      const dye = 0.88 + yarnNoise * 0.2 + (fiber - 0.5) * 0.1 + warpPhase * 0.035;
      const idx = (y * width + x) * 4;
      data[idx] = THREE.MathUtils.clamp(Math.round(r * dye), 18, 240);
      data[idx + 1] = THREE.MathUtils.clamp(Math.round(g * dye), 18, 240);
      data[idx + 2] = THREE.MathUtils.clamp(Math.round(b * dye), 18, 240);
      data[idx + 3] = 255;

      const i = y * width + x;
      heights[i] = twill * 0.45 + weft * 0.35 + fiber * 0.2;
      rough[i] = THREE.MathUtils.clamp(0.88 + (1 - twill) * 0.1 + fiber * 0.04, 0.86, 1.0);
    }
  }
  ctx.putImageData(img, 0, 0);

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = anisotropy;

  const normalMap = heightToNormalTexture(heights, width, height, 2.4, anisotropy);
  normalMap.wrapS = normalMap.wrapT = THREE.ClampToEdgeWrapping;
  const roughnessMap = grayscaleToTexture(rough, width, height, anisotropy);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.ClampToEdgeWrapping;

  return new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap,
    roughness: 0.98,
    metalness: 0,
  });
}

interface BrushedMetalOptions {
  color: number;
  roughness: number;
  metalness: number;
  seed?: number;
  repeatX?: number;
  repeatY?: number;
  normalStrength?: number;
}

/** Brushed / patinated metal PBR material (aged brass, graphite steel, brushed aluminum). */
export function createBrushedMetalMaterial(
  renderer: THREE.WebGLRenderer,
  options: BrushedMetalOptions
): THREE.MeshStandardMaterial {
  const size = 256;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const seed = options.seed ?? 51;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const streak = tileableFbm(u, v, 2, 48, 3, seed);
      const patina = tileableFbm(u, v, 4, 4, 3, seed + 37);
      const fine = hash2D(x, y, seed + 89);

      const i = y * size + x;
      heights[i] = streak * 0.72 + patina * 0.18 + fine * 0.1;
      rough[i] = THREE.MathUtils.clamp(
        options.roughness + (streak - 0.5) * 0.14 + (patina - 0.5) * 0.16,
        0.14,
        0.88
      );
    }
  }

  const rx = options.repeatX ?? 2;
  const ry = options.repeatY ?? 2;
  const normalMap = heightToNormalTexture(heights, size, size, options.normalStrength ?? 1.25, anisotropy);
  normalMap.repeat.set(rx, ry);
  const roughnessMap = grayscaleToTexture(rough, size, size, anisotropy);
  roughnessMap.repeat.set(rx, ry);

  return new THREE.MeshStandardMaterial({
    color: options.color,
    metalness: options.metalness,
    roughness: 1.0,
    roughnessMap,
    normalMap,
    normalScale: new THREE.Vector2(0.28, 0.28),
  });
}

interface MoldedPlasticOptions {
  color: number;
  roughness?: number;
  metalness?: number;
  clearcoat?: number;
  clearcoatRoughness?: number;
  seed?: number;
  repeat?: number;
  normalScale?: number;
}

/** Fine injection-molded ABS plastic PBR material for retro consoles, CRT housings, and cartridges. */
export function createMoldedPlasticMaterial(
  renderer: THREE.WebGLRenderer,
  options: MoldedPlasticOptions
): THREE.MeshPhysicalMaterial {
  const size = 256;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const seed = options.seed ?? 71;
  const baseRoughness = options.roughness ?? 0.54;
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const stipple = hash2D(x, y, seed) * 0.55 + tileableValueNoise(u * 64, v * 64, 64, 64, seed + 13) * 0.45;
      const subtleWear = tileableFbm(u, v, 4, 4, 3, seed + 41);
      const i = y * size + x;
      heights[i] = stipple * 0.75 + subtleWear * 0.25;
      rough[i] = THREE.MathUtils.clamp(baseRoughness + (stipple - 0.5) * 0.08 + (subtleWear - 0.5) * 0.1, 0.2, 0.9);
    }
  }

  const rep = options.repeat ?? 5;
  const normalMap = heightToNormalTexture(heights, size, size, 0.9, anisotropy);
  normalMap.repeat.set(rep, rep);
  const roughnessMap = grayscaleToTexture(rough, size, size, anisotropy);
  roughnessMap.repeat.set(rep, rep);
  const ns = options.normalScale ?? 0.22;

  return new THREE.MeshPhysicalMaterial({
    color: options.color,
    roughness: 1.0,
    roughnessMap,
    metalness: options.metalness ?? 0,
    normalMap,
    normalScale: new THREE.Vector2(ns, ns),
    clearcoat: options.clearcoat ?? 0.14,
    clearcoatRoughness: options.clearcoatRoughness ?? 0.46,
  });
}

/** Satin painted wood trim PBR material (window frame, mullions, skirting). */
export function createPaintedTrimMaterial(renderer: THREE.WebGLRenderer, colorHex = 0xe9e6da): THREE.MeshPhysicalMaterial {
  const size = 256;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const heights = new Float32Array(size * size);
  const rough = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const brush = tileableFbm(u, v, 3, 24, 3, 211);
      const i = y * size + x;
      heights[i] = brush;
      rough[i] = THREE.MathUtils.clamp(0.46 + (brush - 0.5) * 0.14, 0.34, 0.68);
    }
  }

  const normalMap = heightToNormalTexture(heights, size, size, 0.85, anisotropy);
  normalMap.repeat.set(3, 3);
  const roughnessMap = grayscaleToTexture(rough, size, size, anisotropy);
  roughnessMap.repeat.set(3, 3);

  return new THREE.MeshPhysicalMaterial({
    color: colorHex,
    roughness: 1.0,
    roughnessMap,
    normalMap,
    normalScale: new THREE.Vector2(0.18, 0.18),
    clearcoat: 0.1,
    clearcoatRoughness: 0.5,
  });
}

/** Woven linen / vintage fabric cloth material (book covers, lamp shade, speaker grille). */
export function createWovenClothMaterial(
  renderer: THREE.WebGLRenderer,
  baseHex: number,
  options?: { weaveHex?: number; repeatX?: number; repeatY?: number; roughness?: number; side?: THREE.Side }
): THREE.MeshStandardMaterial {
  const size = 256;
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const base = new THREE.Color(baseHex);
  const weaveColor = new THREE.Color(options?.weaveHex ?? baseHex).multiplyScalar(0.84);

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const heights = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const warp = Math.sin(x * 1.55) * 0.5 + 0.5;
      const weft = Math.sin(y * 1.55) * 0.5 + 0.5;
      const checker = ((Math.floor(x / 2) + Math.floor(y / 2)) & 1) === 0;
      const h = checker ? warp * 0.7 + weft * 0.3 : weft * 0.7 + warp * 0.3;
      const slub = tileableFbm(x / size, y / size, 8, 8, 2, 919);

      const mix = h * 0.65 + slub * 0.35;
      const idx = (y * size + x) * 4;
      data[idx] = Math.round(THREE.MathUtils.lerp(weaveColor.r, base.r, mix) * 255);
      data[idx + 1] = Math.round(THREE.MathUtils.lerp(weaveColor.g, base.g, mix) * 255);
      data[idx + 2] = Math.round(THREE.MathUtils.lerp(weaveColor.b, base.b, mix) * 255);
      data[idx + 3] = 255;
      heights[y * size + x] = h * 0.8 + slub * 0.2;
    }
  }
  ctx.putImageData(img, 0, 0);

  const rx = options?.repeatX ?? 4;
  const ry = options?.repeatY ?? 4;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(rx, ry);
  map.anisotropy = anisotropy;

  const normalMap = heightToNormalTexture(heights, size, size, 1.8, anisotropy);
  normalMap.repeat.set(rx, ry);

  return new THREE.MeshStandardMaterial({
    map,
    normalMap,
    normalScale: new THREE.Vector2(0.45, 0.45),
    roughness: options?.roughness ?? 0.92,
    metalness: 0,
    side: options?.side ?? THREE.FrontSide,
  });
}

/** Fine paper texture normal map for printed cartridge labels. */
export function createPaperNormalTexture(renderer: THREE.WebGLRenderer, seed = 83): THREE.CanvasTexture {
  const size = 256;
  const heights = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      heights[y * size + x] = tileableFbm(u, v, 16, 16, 3, seed) * 0.65 + hash2D(x, y, seed + 7) * 0.35;
    }
  }
  const tex = heightToNormalTexture(heights, size, size, 0.65, Math.min(8, renderer.capabilities.getMaxAnisotropy()));
  tex.repeat.set(3, 3);
  return tex;
}

/**
 * Applies baked architectural ambient occlusion via vertex colors on a subdivided BoxGeometry or PlaneGeometry.
 * Darkens near the floor/wall joints and far corners so the room has realistic spatial depth.
 */
export function applyRoomAO(
  geometry: THREE.BufferGeometry,
  worldOffset: THREE.Vector3,
  options: {
    floorY: number;
    leftX: number;
    rightX: number;
    backZ: number;
    strength?: number;
  }
): THREE.BufferGeometry {
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const strength = options.strength ?? 0.34;

  for (let i = 0; i < pos.count; i++) {
    const wx = pos.getX(i) + worldOffset.x;
    const wy = pos.getY(i) + worldOffset.y;
    const wz = pos.getZ(i) + worldOffset.z;

    const dFloor = Math.max(0, wy - options.floorY);
    const dLeft = Math.max(0, wx - options.leftX);
    const dRight = Math.max(0, options.rightX - wx);
    const dBack = Math.max(0, wz - options.backZ);

    const floorAO = 1 - Math.exp(-dFloor * 0.42) * strength * 0.85;
    const leftAO = 1 - Math.exp(-dLeft * 0.35) * strength * 0.65;
    const rightAO = 1 - Math.exp(-dRight * 0.35) * strength * 0.65;
    const backAO = 1 - Math.exp(-dBack * 0.32) * strength * 0.65;

    // Gentle warm-darkened AO near joints
    const ao = THREE.MathUtils.clamp(floorAO * leftAO * rightAO * backAO, 0.56, 1.0);
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao * 0.995;
    colors[i * 3 + 2] = ao * 0.985;
  }

  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

const shadowTextureCache = new Map<string, THREE.CanvasTexture>();

/** Creates a soft ambient-occlusion contact shadow plane to ground objects on surfaces. */
export function createContactShadow(
  width: number,
  depth: number,
  opacity = 0.42,
  shape: 'ellipse' | 'rect' = 'rect'
): THREE.Mesh {
  const key = `${shape}`;
  let tex = shadowTextureCache.get(key);
  if (!tex) {
    const size = 128;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const data = img.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const nx = (x / (size - 1)) * 2 - 1;
        const ny = (y / (size - 1)) * 2 - 1;
        let alpha = 0;
        if (shape === 'ellipse') {
          const r = Math.hypot(nx, ny);
          alpha = Math.pow(Math.max(0, 1 - r), 2.1);
        } else {
          // Soft rounded-box distance falloff
          const bx = Math.max(0, Math.abs(nx) - 0.58);
          const by = Math.max(0, Math.abs(ny) - 0.58);
          const d = Math.hypot(bx, by) / 0.42;
          alpha = Math.pow(Math.max(0, 1 - d), 2.0);
        }
        const idx = (y * size + x) * 4;
        data[idx] = 10;
        data[idx + 1] = 12;
        data[idx + 2] = 15;
        data[idx + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
    tex = new THREE.CanvasTexture(canvas);
    shadowTextureCache.set(key, tex);
  }

  const material = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  return mesh;
}
