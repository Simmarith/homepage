import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { createRadioAudio } from './RadioAudio';
import {
  createBrushedMetalMaterial,
  createMoldedPlasticMaterial,
  createWovenClothMaterial,
  woodMaterial,
} from './SceneMaterials';

const STREAM_URL = 'https://radio.simmarith.de/listen/kellerfm/radio.mp3';
type RadioState = 'off' | 'connecting' | 'playing' | 'error';

export function createRadio(scene: THREE.Scene, world: CANNON.World, renderer: THREE.WebGLRenderer) {
  const audio = document.getElementById('radio-audio') as HTMLAudioElement;
  const power = document.getElementById('radio-power') as HTMLButtonElement;
  const volume = document.getElementById('radio-volume') as HTMLInputElement;
  const status = document.getElementById('radio-status')!;
  const sound = createRadioAudio(audio);
  const radio = new THREE.Group();
  radio.name = 'KellerFM radio';
  radio.position.set(-3.7, -0.96, -2.1);
  radio.rotation.y = 0.12;

  const casing = woodMaterial(renderer, {
    color: 0x7c5338,
    roughness: 0.58,
    clearcoat: 0.2,
    clearcoatRoughness: 0.38,
    normalScale: 0.45,
  });
  const cream = createMoldedPlasticMaterial(renderer, {
    color: 0xd8cab0,
    roughness: 0.5,
    clearcoat: 0.16,
    seed: 109,
  });
  const dark = createMoldedPlasticMaterial(renderer, {
    color: 0x23221e,
    roughness: 0.58,
    clearcoat: 0.1,
    seed: 127,
  });
  const silver = createBrushedMetalMaterial(renderer, {
    color: 0xc2c1b7,
    metalness: 0.84,
    roughness: 0.26,
    seed: 149,
  });

  function box(
    width: number,
    height: number,
    depth: number,
    material: THREE.Material,
    x = 0,
    y = 0,
    z = 0,
    rounded = false
  ) {
    const geometry = rounded
      ? new RoundedBoxGeometry(width, height, depth, 3, Math.min(0.055, Math.min(width, height, depth) / 3))
      : new THREE.BoxGeometry(width, height, depth);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    radio.add(mesh);
    return mesh;
  }

  box(2.65, 1.45, 0.75, casing, 0, 0, 0, true);
  box(2.48, 1.28, 0.06, cream, 0, 0, 0.395, true);
  // Carry handle and feet give the receiver a silhouette among the cartridges.
  box(0.1, 0.3, 0.12, dark, -0.75, 0.84, 0, true);
  box(0.1, 0.3, 0.12, dark, 0.75, 0.84, 0, true);
  box(1.62, 0.1, 0.12, dark, 0, 1, 0, true);
  box(0.32, 0.12, 0.55, dark, -0.85, -0.77, 0, true);
  box(0.32, 0.12, 0.55, dark, 0.85, -0.77, 0, true);

  // Vintage woven perforated speaker cloth with tactile relief
  const grilleCanvas = document.createElement('canvas');
  grilleCanvas.width = grilleCanvas.height = 256;
  const grilleContext = grilleCanvas.getContext('2d')!;
  grilleContext.fillStyle = '#6c6352';
  grilleContext.fillRect(0, 0, 256, 256);
  // Subtle tweed weave threads
  grilleContext.fillStyle = 'rgba(210, 198, 170, 0.18)';
  for (let i = 0; i < 256; i += 4) {
    grilleContext.fillRect(i, 0, 1, 256);
    grilleContext.fillRect(0, i, 256, 1);
  }
  grilleContext.fillStyle = '#201e19';
  for (let y = 4; y < 256; y += 8) {
    for (let x = 4; x < 256; x += 8) {
      grilleContext.beginPath();
      grilleContext.arc(x, y, 2.5, 0, Math.PI * 2);
      grilleContext.fill();
    }
  }
  const grilleTexture = new THREE.CanvasTexture(grilleCanvas);
  grilleTexture.colorSpace = THREE.SRGBColorSpace;
  grilleTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const clothTemp = createWovenClothMaterial(renderer, 0x6c6352, { repeatX: 6, repeatY: 6 });
  const clothNormal = clothTemp.normalMap;
  clothTemp.map?.dispose();
  clothTemp.dispose();
  const speaker = new THREE.Mesh(
    new THREE.CircleGeometry(0.52, 48),
    new THREE.MeshStandardMaterial({
      map: grilleTexture,
      normalMap: clothNormal,
      normalScale: new THREE.Vector2(0.45, 0.45),
      roughness: 0.92,
    })
  );
  speaker.position.set(-0.6, 0, 0.435);
  radio.add(speaker);
  const speakerRim = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.028, 12, 48), silver);
  speakerRim.position.copy(speaker.position);
  radio.add(speakerRim);

  const displayCanvas = document.createElement('canvas');
  displayCanvas.width = 512;
  displayCanvas.height = 256;
  const displayContext = displayCanvas.getContext('2d')!;
  const displayTexture = new THREE.CanvasTexture(displayCanvas);
  displayTexture.colorSpace = THREE.SRGBColorSpace;
  displayTexture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  box(1.06, 0.64, 0.045, dark, 0.65, 0.22, 0.435, true);

  const displayMaterial = new THREE.MeshStandardMaterial({
    map: displayTexture,
    emissive: new THREE.Color(0x000000),
    emissiveMap: displayTexture,
    emissiveIntensity: 0,
    roughness: 0.35,
  });
  const display = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.52), displayMaterial);
  display.position.set(0.65, 0.22, 0.462);
  radio.add(display);

  // Subtle curved glass lens over the tuning dial
  const dialGlass = new THREE.Mesh(
    new THREE.PlaneGeometry(0.96, 0.54),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.12,
      roughness: 0.06,
      clearcoat: 1.0,
      depthWrite: false,
    })
  );
  dialGlass.position.set(0.65, 0.22, 0.468);
  radio.add(dialGlass);

  // Cozy dial backlight when radio is turned on (glows nicely on the desk at night!)
  const dialLight = new THREE.PointLight(0x9ce29a, 0, 3.2, 2);
  dialLight.position.set(0.65, 0.22, 0.65);
  radio.add(dialLight);

  function knob(radius: number, x: number, material: THREE.Material) {
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.94, radius, 0.13, 32), material);
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, -0.35, 0.495);
    radio.add(mesh);
    return mesh;
  }
  knob(0.16, 0.39, silver);
  const powerKnob = knob(0.2, 0.94, dark);
  const powerMark = box(0.025, 0.13, 0.015, cream, 0.94, -0.27, 0.562);
  const ledMaterial = new THREE.MeshStandardMaterial({ color: 0x596049, emissive: 0x000000, roughness: 0.25 });
  const led = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), ledMaterial);
  led.position.set(0.94, -0.35, 0.568);
  radio.add(led);
  const powerButtons = new Set<THREE.Object3D>([powerKnob, powerMark, led]);
  radio.traverse(object => {
    if (object instanceof THREE.Mesh) {
      object.castShadow = object !== display && object !== dialGlass;
      object.receiveShadow = object !== dialGlass;
    }
  });
  scene.add(radio);

  // Give the receiver a solid body in the tabletop physics world.
  const body = new CANNON.Body({ mass: 2 });
  body.addShape(new CANNON.Box(new CANNON.Vec3(1.325, 0.725, 0.375)));
  for (const x of [-0.85, 0.85]) {
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.16, 0.06, 0.275)), new CANNON.Vec3(x, -0.77, 0));
  }
  body.position.set(radio.position.x, radio.position.y, radio.position.z);
  body.quaternion.set(radio.quaternion.x, radio.quaternion.y, radio.quaternion.z, radio.quaternion.w);
  body.linearDamping = 0.5;
  body.angularDamping = 0.7;
  radio.userData.physicsBody = body;
  world.addBody(body);

  let state: RadioState = 'off';
  let attempt = 0;
  let nightFactor = 0;
  const isOn = () => state === 'connecting' || state === 'playing';

  function updateDialGlow() {
    const on = isOn();
    displayMaterial.emissive.setHex(on ? 0xc2f0aa : 0x262b22);
    displayMaterial.emissiveIntensity = on ? THREE.MathUtils.lerp(0.85, 1.35, nightFactor) : 0.08 * nightFactor;
    dialLight.intensity = on ? THREE.MathUtils.lerp(0.35, 1.35, nightFactor) : 0;
    ledMaterial.emissiveIntensity = on ? THREE.MathUtils.lerp(1.2, 2.4, nightFactor) : 0;
  }

  function render(nextState: RadioState) {
    state = nextState;
    const on = isOn();
    power.setAttribute('aria-pressed', String(on));
    power.setAttribute('aria-label', `${on ? 'Turn off' : 'Turn on'} KellerFM radio`);
    status.textContent = {
      off: 'Radio is off',
      connecting: 'Tuning in…',
      playing: 'Playing live',
      error: 'Connection failed. Turn on to retry.',
    }[state];
    displayContext.fillStyle = on ? '#203a2e' : '#252922';
    displayContext.fillRect(0, 0, 512, 256);
    displayContext.fillStyle = on ? '#c4ebac' : '#969c84';
    displayContext.font = 'bold 72px sans-serif';
    displayContext.fillText('KellerFM', 28, 100);
    displayContext.font = '38px sans-serif';
    displayContext.fillText({ off: 'Off', connecting: 'Tuning in…', playing: 'On air', error: 'Try again' }[state], 30, 174);
    displayContext.fillRect(30, 209, 450, 3);
    for (let x = 30; x <= 480; x += 30) displayContext.fillRect(x, 200, 2, 18);
    displayTexture.needsUpdate = true;
    ledMaterial.color.setHex(on ? 0xb7edb1 : 0x596049);
    ledMaterial.emissive.setHex(on ? 0x549e3a : 0x000000);
    powerKnob.position.z = on ? 0.475 : 0.495;
    powerMark.position.z = on ? 0.542 : 0.562;
    updateDialGlow();
  }

  function disconnect() {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }

  function fail() {
    if (!isOn()) return;
    attempt++;
    render('error');
    disconnect();
  }

  function toggle() {
    const currentAttempt = ++attempt;
    if (isOn()) {
      render('off');
      disconnect();
      return;
    }
    render('connecting');
    audio.src = STREAM_URL;
    // Keep play() within the click gesture so mobile browsers allow audio.
    void Promise.all([sound.activate(), audio.play()]).catch(() => {
      if (currentAttempt === attempt) fail();
    });
  }

  sound.setVolume(Number(volume.value) / 100);
  volume.addEventListener('input', () => { sound.setVolume(Number(volume.value) / 100); });
  power.addEventListener('click', toggle);
  audio.addEventListener('playing', () => { if (isOn()) render('playing'); });
  audio.addEventListener('waiting', () => { if (isOn()) render('connecting'); });
  audio.addEventListener('error', fail);
  audio.addEventListener('ended', fail);
  window.addEventListener('pagehide', () => {
    attempt++;
    render('off');
    disconnect();
  });
  render('off');

  function update() {
    // Match the cartridges' recovery after falling out of the scene.
    if (body.position.y < -6.2) {
      body.position.set(-3.7, 1, -2.1);
      body.quaternion.setFromEuler(0, 0.12, 0);
      body.velocity.setZero();
      body.angularVelocity.setZero();
      body.wakeUp();
    }
    radio.position.set(body.position.x, body.position.y, body.position.z);
    radio.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
    sound.update(body.position);
  }

  function setNightFactor(nextNightFactor: number) {
    nightFactor = nextNightFactor;
    updateDialGlow();
  }

  return {
    object: radio,
    body,
    toggle,
    update,
    setNightFactor,
    isPowerButton: (object: THREE.Object3D) => powerButtons.has(object),
  };
}
