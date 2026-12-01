// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import { pieces } from './simulation.js';

export const heraldry = { 1: '#66bac6', 2: '#db775e' };
const metal = material('#8e9a94', 0.74);
const wood = material('#594536');
const darkWood = material('#332922');
const canvas = material('#dfc9a0');
const skin = material('#c8a185');
const stone = material('#a59876');
const darkStone = material('#726f5c');
const foundation = material('#84735a');
const horse = material('#6e4b39');
const highlight = new T.MeshBasicMaterial({ color: '#f1d49a', transparent: true, opacity: 0.83, side: T.DoubleSide, depthWrite: false });
const team = [null, material(heraldry[1]), material(heraldry[2])];
const roofs = [null, material('#315e64'), material('#9d5840')];
const boxGeometry = new T.BoxGeometry(1, 1, 1);
const cylinderGeometry = new T.CylinderGeometry(0.5, 0.5, 1, 10);
const coneGeometry = new T.ConeGeometry(0.5, 1, 8);
const sphereGeometry = new T.IcosahedronGeometry(0.5, 0);
const selectionGeometry = new T.RingGeometry(0.83, 1, 48);
selectionGeometry.rotateX(-Math.PI / 2);

function material(color, roughness = 0.9) {
  return new T.MeshStandardMaterial({ color, roughness });
}

function part(parent, geo, mat, x, y, z, w, h, d) {
  const mesh = new T.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

const box = (p, m, x, y, z, w, h, d) => part(p, boxGeometry, m, x, y, z, w, h, d);
const cylinder = (p, m, x, y, z, w, h, d = w) => part(p, cylinderGeometry, m, x, y, z, w, h, d);
const cone = (p, m, x, y, z, w, h, d = w) => part(p, coneGeometry, m, x, y, z, w, h, d);

function banner(parent, color, x, y, z, large = false) {
  cylinder(parent, darkWood, x, y + 1.25, z, 0.09, 2.6);
  box(parent, darkWood, x, y + 2.3, z, 1.35, 0.09, 0.1);
  box(parent, color, x, y + 1.63, z, 1.08, 1.32, 0.045);
  box(parent, canvas, x, y + 1.69, z + 0.035, 0.14, large ? 0.62 : 0.41, 0.035);
  box(parent, canvas, x, y + 1.73, z + 0.035, 0.46, 0.13, 0.035);
  cone(parent, metal, x, y + 2.62, z, 0.18, 0.19);
}

function roof(parent, mat, x, y, z, w, h, d) {
  const shape = new T.Shape();
  shape.moveTo(-w / 2, 0);
  shape.lineTo(w / 2, 0);
  shape.lineTo(0, h);
  shape.closePath();
  const geometry = new T.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  geometry.translate(0, 0, -d / 2);
  return part(parent, geometry, mat, x, y, z, 1, 1, 1);
}

function tower(parent, faction, x, z, height, square = 2) {
  box(parent, darkStone, x, 0.17, z, square + 0.34, 0.34, square + 0.34);
  box(parent, stone, x, height * 0.5, z, square, height, square);
  box(parent, darkStone, x, height - 0.07, z, square + 0.3, 0.27, square + 0.3);
  box(parent, darkWood, x, height - 1.2, z + square / 2 + 0.015, 0.2, 0.62, 0.04);
  for (const offset of [-1, 0, 1]) {
    for (const sign of [-1, 1]) {
      box(parent, stone, x + offset * (square / 2 - 0.2), height + 0.2, z + sign * (square / 2 - 0.08), 0.41, 0.53, 0.34);
      if (offset === 0) box(parent, stone, x + sign * (square / 2 - 0.08), height + 0.2, z, 0.34, 0.53, 0.41);
    }
  }
  if (faction) banner(parent, team[faction], x, height, z);
}

function cottage(parent, faction, x, z, w = 4, d = 3.8, h = 2.5) {
  box(parent, foundation, x, 0.21, z, w + 0.16, 0.42, d + 0.16);
  box(parent, canvas, x, 0.42 + h / 2, z, w, h, d);
  roof(parent, roofs[faction], x, 0.42 + h, z, w + 0.6, h * 0.59, d + 0.6);
  for (const offset of [-0.45, 0, 0.45]) {
    box(parent, wood, x + offset * w, 0.4 + h / 2, z + d / 2 + 0.018, 0.13, h, 0.07);
    box(parent, wood, x + w / 2 + 0.018, 0.4 + h / 2, z + offset * d, 0.07, h, 0.13);
  }
  box(parent, wood, x, 0.44 + h * 0.62, z + d / 2 + 0.02, w, 0.12, 0.08);
  box(parent, darkWood, x + w * 0.18, 0.66, z + d / 2 + 0.042, 0.70, 1.28, 0.10);
}

function soldier(parent, faction, x, z, kind) {
  const figure = new T.Group();
  figure.position.set(x, 0, z);
  parent.add(figure);
  const lancers = kind === 11;
  const elevation = lancers ? 1.02 : 0;
  if (lancers) {
    box(figure, horse, 0, 0.92, -0.05, 0.64, 0.53, 1.44);
    box(figure, horse, 0, 1.31, 0.66, 0.35, 0.63, 0.44).rotation.x = 0.37;
    box(figure, darkWood, 0, 1.55, 0.85, 0.39, 0.29, 0.42);
    for (const side of [-1, 1]) for (const pos of [-1, 1]) {
      box(figure, horse, side * 0.21, 0.41, pos * 0.46, 0.16, 0.80, 0.18);
    }
    box(figure, team[faction], 0, 0.86, -0.24, 0.70, 0.40, 0.84);
  }
  for (const side of [-1, 1]) {
    box(figure, darkWood, side * 0.13, 0.26 + elevation, 0, 0.17, 0.51, 0.19);
  }
  box(figure, team[faction], 0, 0.79 + elevation, 0, 0.52, 0.64, 0.36);
  cylinder(figure, skin, 0, 1.22 + elevation, 0, 0.34, 0.3);
  cone(figure, kind === 2 ? canvas : metal, 0, 1.49 + elevation, 0, 0.43, 0.36);
  if (kind === 3 || lancers) {
    box(figure, wood, 0.33, 1.06 + elevation, 0.26, 0.07, 1.96, 0.07).rotation.x = lancers ? 1.17 : 0.24;
    const shield = cylinder(figure, darkWood, -0.25, 0.83 + elevation, 0.24, 0.55, 0.14, 0.68);
    shield.rotation.x = Math.PI / 2;
    cylinder(figure, team[faction], -0.25, 0.83 + elevation, 0.33, 0.49, 0.08, 0.60).rotation.x = Math.PI / 2;
  } else if (kind === 4) {
    box(figure, wood, 0.21, 0.87, 0.35, 0.1, 0.1, 0.7);
    box(figure, metal, 0.21, 0.89, 0.57, 0.59, 0.075, 0.09);
  } else {
    box(figure, wood, 0.26, 0.75, 0.15, 0.075, 0.72, 0.075).rotation.z = -0.32;
    box(figure, metal, 0.35, 1.06, 0.15, 0.19, 0.15, 0.083);
  }
}

function modelFor(kind, faction) {
  const group = new T.Group();
  if (kind === 1) {
    box(group, foundation, 0, 0.22, 0, 8.9, 0.45, 7.3);
    box(group, stone, 0, 0.9, 2.9, 7.5, 1.5, 0.52);
    box(group, stone, -3.65, 0.9, -0.1, 0.48, 1.5, 6.0);
    box(group, stone, 3.65, 0.9, -0.1, 0.48, 1.5, 6.0);
    for (const x of [-3.15, -2.48, -1.81, 1.81, 2.48, 3.15]) {
      box(group, stone, x, 1.8, 2.9, 0.37, 0.41, 0.47);
    }
    cottage(group, faction, 0.8, -0.6, 4.6, 3.7, 2.8);
    tower(group, faction, -2.46, -1.81, 5.8, 2.65);
    box(group, darkWood, 0, 1.09, 3.2, 1.25, 1.62, 0.15);
  } else if (kind === 7) {
    tower(group, faction, 0, 0, 5.3, 2.6);
  } else if (kind === 9) {
    for (const x of [-0.96, 0.96]) for (const z of [-1.0, 1.0]) {
      cylinder(group, darkWood, x, 0.41, z, 0.83, 0.19).rotation.z = Math.PI / 2;
    }
    box(group, wood, 0, 0.75, 0, 1.74, 0.44, 2.7);
    for (const x of [-0.76, 0.76]) for (const z of [-1.0, 1.0]) {
      box(group, darkWood, x, 1.17, z, 0.2, 1.24, 0.2);
    }
    roof(group, roofs[faction], 0, 1.66, 0, 2.05, 0.64, 2.8);
    cylinder(group, wood, 0, 1.12, 0.64, 0.39, 3.21).rotation.x = Math.PI / 2;
    cylinder(group, metal, 0, 1.12, 2.22, 0.42, 0.34).rotation.x = Math.PI / 2;
  } else if (pieces[kind].mobile) {
    if (kind === 2) {
      soldier(group, faction, -0.34, 0.17, kind);
      soldier(group, faction, 0.43, -0.22, kind);
    } else if (kind === 11) {
      soldier(group, faction, -0.61, -0.23, kind);
      soldier(group, faction, 0.60, 0.26, kind);
    } else {
      soldier(group, faction, -0.54, -0.19, kind);
      soldier(group, faction, 0.51, -0.19, kind);
      soldier(group, faction, 0, 0.51, kind);
    }
  } else {
    cottage(group, faction, 0, 0, kind === 8 || kind === 10 ? 5.3 : 4.5, 3.4, kind === 6 ? 3.0 : 2.45);
    banner(group, team[faction], -2.5, 0.2, 1.8);
    if (kind === 5) {
      for (const x of [1.9, 2.5, 3.1]) box(group, wood, x, 0.76, 2.1, 0.12, 1.48, 0.13);
    } else if (kind === 8) {
      for (const x of [1.0, 1.5, 2.0]) box(group, wood, x, 0.28, 2.6, 0.28, 0.3, 2.2);
    } else if (kind === 10) {
      for (const x of [1.0, 1.6, 2.2]) box(group, canvas, x, 0.24, 2.0, 0.46, 0.48, 0.63);
    }
  }
  group.traverse(object => { if (object.isMesh) object.userData.kind = kind; });
  return group;
}

function heightAt(x, z, config) {
  const bank = Math.max(0, Math.max(config.riverLeft - x, x - config.riverRight));
  const swell = Math.min(bank / 9, 1);
  const hills = 0.51 * Math.sin(x * 0.098 + z * 0.074) + 0.46 * Math.cos(z * 0.115 - x * 0.1);
  const bankRise = (Math.max(0, 1 - z / 19) + Math.max(0, (z - 58) / 22)) * 1.7;
  return Math.max(0, swell * (0.65 + hills + bankRise));
}

function terrain(config) {
  const { width, depth } = config;
  const geometry = new T.PlaneGeometry(width + 80, depth + 78, 120, 90);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(width / 2, 0, depth / 2);
  const positions = geometry.attributes.position;
  const colors = [];
  const dark = new T.Color('#455d3c');
  const light = new T.Color('#8f9a5a');
  const path = new T.Color('#9d906a');
  const sand = new T.Color('#87784f');
  const river = new T.Color('#243d36');
  const rgb = new T.Color();
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const water = x > config.riverLeft && x < config.riverRight;
    const bank = Math.min(Math.abs(x - config.riverLeft), Math.abs(x - config.riverRight));
    positions.setY(i, water ? -0.54 : heightAt(x, z, config));
    const variation = 0.54 + 0.17 * Math.sin(x * 0.38 + z * 0.14) + 0.15 * Math.cos(z * 0.41 - x * 0.2) + 0.07 * Math.sin(x * 3.01 + z * 2.64);
    rgb.copy(dark).lerp(light, variation);
    const crossing = Math.min(...config.crossings.map(value => Math.abs(z - value - Math.sin(x / 8) * 1.5)));
    const route = Math.abs(x - (x < 60 ? 18 : 102) - Math.sin(z / 8) * 2);
    if (crossing < 2.1 || route < 1.65) rgb.lerp(path, 0.64 * (1 - Math.min(crossing / 3.1, route / 3.1)));
    if (bank < 2.6) rgb.lerp(sand, Math.max(0, 0.8 - bank / 4));
    if (water) rgb.copy(river);
    colors.push(rgb.r, rgb.g, rgb.b);
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function riverMesh(config) {
  const riverMaterial = new T.ShaderMaterial({
    uniforms: { time: { value: 0 } },
    vertexShader: `varying vec2 riverUv;
      void main() {
        riverUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `uniform float time;
      varying vec2 riverUv;
      void main() {
        float line = sin(riverUv.y*265. + 2.*sin(riverUv.x*15. + riverUv.y*35.) - time*1.25);
        float ripples = .38 + .22*sin(riverUv.y*39. + riverUv.x*6. + time*.61);
        float shallow = (1. - smoothstep(.05, .22, min(riverUv.x,1.-riverUv.x)));
        vec3 c = mix(vec3(.14,.33,.34), vec3(.35,.47,.36), max(shallow*.72,ripples*.72));
        c += vec3(.095,.12,.10)*pow(max(0.,line),9.);
        gl_FragColor = vec4(c,1.);
      }`,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(config.riverRight - config.riverLeft - 0.24, config.depth + 30), riverMaterial);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.set((config.riverLeft + config.riverRight) / 2, -0.12, config.depth / 2);
  return mesh;
}

function fordOrBridge(scene, config, z, ford) {
  const middle = (config.riverLeft + config.riverRight) / 2;
  const span = config.riverRight - config.riverLeft + 3.7;
  if (ford) {
    for (let i = 0; i <= 12; i++) {
      const x = middle - span / 2 + i * span / 12;
      part(scene, sphereGeometry, foundation, x, -0.06, z + Math.sin(i * 2) * 0.83, 1.55, 0.47, 4.7);
    }
    return;
  }
  box(scene, darkWood, middle, 0.2, z, span, 0.42, 5.0);
  for (let i = 0; i < 20; i++) {
    box(scene, i % 3 === 0 ? darkStone : wood, middle - span / 2 + (i + 0.5) * span / 20, 0.46, z, span / 20 - 0.045, 0.18, 5.4);
  }
  for (const sign of [-1, 1]) {
    box(scene, wood, middle, 1.09, z + sign * 2.62, span, 0.15, 0.13);
    for (const x of [-5.3, -2.7, 0, 2.7, 5.3]) cylinder(scene, darkWood, middle + x, 0.74, z + sign * 2.62, 0.24, 1.02);
  }
}

function seededRandom() {
  let state = 1200;
  return () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296);
}

function landscape(scene, config, nodes) {
  const land = new T.Mesh(terrain(config), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 }));
  land.receiveShadow = true;
  scene.add(land);
  const water = riverMesh(config);
  scene.add(water);
  config.crossings.forEach((z, index) => fordOrBridge(scene, config, z, index === 1));
  const rng = seededRandom();
  const pines = [material('#34533a'), material('#445e3c'), material('#526644'), material('#556844')];
  const trunks = new T.InstancedMesh(cylinderGeometry, wood, 280);
  const crowns = pines.map(mat => new T.InstancedMesh(coneGeometry, mat, 560));
  const matrix = new T.Object3D();
  const totals = [0, 0, 0, 0];
  let trunkCount = 0;
  for (let i = 0; i < 540 && trunkCount < 270; i++) {
    const x = rng() * 138 - 9;
    const z = rng() * 104 - 12;
    const atTimber = nodes.some(n => n.type === 'timber' && Math.hypot(n.x - x, n.z - z) < 7.3);
    const edge = z < 9 || z > 70 || x < 4 || x > 116;
    if ((!atTimber && !edge) || Math.abs(x - 60) < 9 || Math.abs(z - 40) < 2) continue;
    const y = heightAt(x, z, config);
    const size = 1.6 + rng() * 2.8;
    matrix.position.set(x, y + size * 0.29, z);
    matrix.scale.set(0.26, size * 0.64, 0.26);
    matrix.updateMatrix();
    trunks.setMatrixAt(trunkCount++, matrix.matrix);
    const k = Math.floor(rng() * 4);
    for (let ring = 0; ring < 2; ring++) {
      matrix.position.set(x, y + size * (0.56 + ring * 0.29), z);
      matrix.scale.set(size * (0.60 - ring * 0.12), size * (0.98 - ring * 0.19), size * (0.60 - ring * 0.12));
      matrix.rotation.y = rng() * Math.PI;
      matrix.updateMatrix();
      crowns[k].setMatrixAt(totals[k]++, matrix.matrix);
    }
  }
  trunks.count = trunkCount;
  trunks.castShadow = true;
  scene.add(trunks);
  crowns.forEach((mesh, i) => { mesh.count = totals[i]; mesh.castShadow = true; scene.add(mesh); });
  const gravel = material('#9a9979');
  const rocks = new T.InstancedMesh(sphereGeometry, gravel, 120);
  let rockCount = 0;
  for (let i = 0; i < 160 && rockCount < 120; i++) {
    const x = rng() * 129 - 4;
    const z = rng() * 85 - 3;
    if (x > config.riverLeft && x < config.riverRight) continue;
    const scale = rng() * 0.83 + 0.18;
    matrix.position.set(x, heightAt(x, z, config) + scale * 0.15, z);
    matrix.rotation.set(rng() * 2, rng() * 2, 0);
    matrix.scale.set(scale * 1.51, scale * 0.66, scale);
    matrix.updateMatrix();
    rocks.setMatrixAt(rockCount++, matrix.matrix);
  }
  rocks.count = rockCount;
  rocks.castShadow = true;
  scene.add(rocks);
  for (const node of nodes) {
    const group = new T.Group();
    group.position.set(node.x, heightAt(node.x, node.z, config), node.z);
    if (node.type === 'silver') {
      const mud = material('#765d3e');
      for (let i = 0; i < 5; i++) {
        const x = i * 0.8 - 1.6;
        box(group, mud, x, 0.12, -1.4, 0.7, 0.25, 3.1);
      }
      box(group, wood, 0, 0.74, 0.30, 2.25, 1.46, 1.72);
      roof(group, material('#786244'), 0, 1.46, 0.30, 2.7, 0.76, 2.14);
      box(group, canvas, 0.82, 0.9, 1.18, 0.44, 0.54, 0.06);
    } else {
      for (let i = 0; i < 5; i++) {
        cylinder(group, wood, i % 3 * 0.47 - 0.5, 0.24 + Math.floor(i / 3) * 0.36, -0.1, 0.35, 2.6).rotation.x = Math.PI / 2;
      }
    }
    scene.add(group);
  }
  return water;
}

function fogOfWar(config) {
  const uniform = Array.from({ length: 24 }, () => new T.Vector3(-1000, -1000, 0));
  const geometry = terrain(config);
  const positions = geometry.attributes.position;
  for (let i = 0; i < positions.count; i++) {
    positions.setY(i, Math.max(-0.11, positions.getY(i)) + 0.04);
  }
  const fog = new T.Mesh(geometry, new T.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { sight: { value: uniform } },
    vertexShader: `varying vec2 ground;
      void main() { ground=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `uniform vec3 sight[24]; varying vec2 ground;
      void main() {
        float shade=1.;
        for(int i=0;i<24;i++){
          float r=sight[i].z;
          shade=min(shade,smoothstep(r-1.4,r+1.9,length(ground-sight[i].xy)));
        }
        gl_FragColor=vec4(.035,.065,.055,shade*.37);
      }`,
  }));
  fog.renderOrder = 5;
  return { fog, uniform };
}

export class Battlefield {
  constructor(canvas, config, initial) {
    this.canvas = canvas;
    this.config = config;
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFShadowMap;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.16;
    this.scene = new T.Scene();
    this.scene.background = new T.Color('#252e27');
    this.scene.fog = new T.Fog('#525f49', 135, 245);
    this.camera = new T.OrthographicCamera();
    this.camera.near = 0.1;
    this.camera.far = 270;
    this.center = new T.Vector3(41, 0, 43);
    this.heading = -0.38;
    this.zoom = 1;
    this.scene.add(new T.HemisphereLight('#ffefcc', '#5a654c', 2.45));
    const sun = new T.DirectionalLight('#ffe6b5', 3.25);
    sun.position.set(14, 78, 68);
    sun.target.position.set(63, 0, 38);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -92, right: 92, top: 80, bottom: -80, far: 168 });
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.00033;
    sun.shadow.normalBias = 0.14;
    this.scene.add(sun, sun.target);
    this.water = landscape(this.scene, config, initial.nodes);
    const { fog, uniform } = fogOfWar(config);
    this.fog = fog;
    this.sight = uniform;
    this.scene.add(fog);
    this.units = new Map();
    this.selected = new Set();
    this.ray = new T.Raycaster();
    this.ground = new T.Plane(new T.Vector3(0, 1, 0), 0);
    this.pointer = new T.Vector2();
    this.clock = performance.now();
    this.marker = part(this.scene, selectionGeometry, highlight, 0, 0, 0, 1.5, 1, 1.5);
    this.marker.visible = false;
    this.marker.castShadow = false;
    this.ghost = null;
    this.resize = new ResizeObserver(() => this.resizeScene());
    this.resize.observe(canvas);
    this.resizeScene();
    this.update(initial);
  }

  resizeScene() {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!width || !height) return;
    const aspect = width / height;
    const extent = Math.max(32, 42 / Math.max(1, aspect * 0.85)) / this.zoom;
    this.camera.left = -extent * aspect;
    this.camera.right = extent * aspect;
    this.camera.top = extent;
    this.camera.bottom = -extent;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  centerOn(x, z) {
    this.center.x = T.MathUtils.clamp(x, 7, this.config.width - 7);
    this.center.z = T.MathUtils.clamp(z, 6, this.config.depth - 6);
  }

  zoomBy(amount) {
    this.zoom = T.MathUtils.clamp(this.zoom * amount, 0.65, 2.5);
    this.resizeScene();
  }

  pan(right, forward) {
    this.centerOn(this.center.x + Math.cos(this.heading) * right - Math.sin(this.heading) * forward,
      this.center.z - Math.sin(this.heading) * right - Math.cos(this.heading) * forward);
  }

  screenPoint(x, z, elevation = 0) {
    const point = new T.Vector3(x, heightAt(x, z, this.config) + elevation, z).project(this.camera);
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    return { x: (point.x + 1) * width / 2, y: (1 - point.y) * height / 2, visible: Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 };
  }

  locate(x, y) {
    this.pointer.set(x / this.canvas.clientWidth * 2 - 1, 1 - y / this.canvas.clientHeight * 2);
    this.ray.setFromCamera(this.pointer, this.camera);
    const result = this.ray.ray.intersectPlane(this.ground, new T.Vector3());
    if (!result) return null;
    this.ground.constant = -heightAt(result.x, result.z, this.config);
    this.ray.ray.intersectPlane(this.ground, result);
    this.ground.constant = 0;
    if (result.x < 0 || result.x > this.config.width || result.z < 0 || result.z > this.config.depth) return null;
    return { x: result.x, z: result.z };
  }

  mark(x, z) {
    this.marker.position.set(x, heightAt(x, z, this.config) + 0.12, z);
    this.marker.visible = true;
    this.markUntil = performance.now() + 630;
  }

  preview(kind, faction, point) {
    if (this.ghost && (!point || kind !== this.ghost.userData.kind)) {
      this.scene.remove(this.ghost);
      this.ghost = null;
    }
    if (!kind || !point) return;
    if (!this.ghost) {
      this.ghost = modelFor(kind, faction);
      this.ghost.userData.kind = kind;
      this.ghost.traverse(object => {
        if (object.isMesh) {
          object.material = new T.MeshBasicMaterial({ color: '#e1c279', wireframe: true, transparent: true, opacity: 0.5 });
          object.castShadow = false;
        }
      });
      this.scene.add(this.ghost);
    }
    this.ghost.position.set(point.x, heightAt(point.x, point.z, this.config) + 0.09, point.z);
  }

  update(view, allVisible = false) {
    const active = new Set(view.units.map(u => u.id));
    for (const [id, entity] of this.units) {
      if (!active.has(id)) {
        this.scene.remove(entity.root);
        this.units.delete(id);
      }
    }
    let own = 0;
    for (const u of view.units) {
      let entity = this.units.get(u.id);
      if (entity && (entity.unit.kind !== u.kind || entity.unit.owner !== u.owner)) {
        this.scene.remove(entity.root);
        this.units.delete(u.id);
        entity = null;
      }
      if (!entity) {
        const root = new T.Group();
        const art = modelFor(u.kind, u.owner);
        const ring = new T.Mesh(selectionGeometry, highlight);
        ring.position.y = 0.10;
        ring.scale.setScalar(u.kind === 1 ? 4.8 : pieces[u.kind].mobile ? 1.45 : 3.2);
        root.position.set(u.x, heightAt(u.x, u.z, this.config), u.z);
        root.add(art, ring);
        this.scene.add(root);
        entity = { root, art, ring, unit: u, facing: Math.atan2(u.fx, u.fz) };
        this.units.set(u.id, entity);
      } else {
        if (pieces[u.kind].mobile) entity.facing = Math.atan2(u.fx, u.fz);
        entity.unit = u;
      }
      if (u.owner === view.side && !u.construction) this.sight[own++].set(u.x, u.z, this.config.vision[u.kind]);
      entity.art.scale.y = u.construction ? 0.44 + 0.56 * u.hp / this.config.health[u.kind] : 1;
    }
    while (own < this.sight.length) this.sight[own++].set(-1000, -1000, 0);
    this.fog.visible = !allVisible;
  }

  frame(now) {
    const dt = Math.min(0.1, (now - this.clock) / 1000);
    this.clock = now;
    this.camera.position.set(this.center.x + Math.sin(this.heading) * 63, 75, this.center.z + Math.cos(this.heading) * 63);
    this.camera.lookAt(this.center);
    this.camera.updateMatrixWorld();
    this.water.material.uniforms.time.value = now / 1000;
    for (const [id, e] of this.units) {
      const { unit, root, art } = e;
      const smoothing = 1 - Math.exp(-dt * 15);
      root.position.x = T.MathUtils.lerp(root.position.x, unit.x, smoothing);
      root.position.z = T.MathUtils.lerp(root.position.z, unit.z, smoothing);
      root.position.y = heightAt(root.position.x, root.position.z, this.config);
      const before = art.rotation.y;
      art.rotation.y += Math.atan2(Math.sin(e.facing - before), Math.cos(e.facing - before)) * smoothing;
      e.ring.visible = this.selected.has(id);
    }
    if (this.marker.visible && now > this.markUntil) this.marker.visible = false;
    this.renderer.render(this.scene, this.camera);
  }
}
