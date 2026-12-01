// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import { pieces } from './simulation.js';
import { layerMaterial, mergeStatic } from './art.js';
import { distantValley, meadowTufts, riverSurface } from './scenery.js';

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
const pupil = material('#302a27');
const highlight = new T.MeshBasicMaterial({ color: '#f1d49a', transparent: true, opacity: 0.83, side: T.DoubleSide, depthWrite: false });
const team = [null, material('#4b6672'), material('#764439')];
const roofTile = material('#aa9c83');
const boxGeometry = new T.BoxGeometry(1, 1, 1);
const cylinderGeometry = new T.CylinderGeometry(0.5, 0.5, 1, 10);
const coneGeometry = new T.ConeGeometry(0.5, 1, 8);
const sphereGeometry = new T.IcosahedronGeometry(0.5, 0);
const selectionGeometry = new T.RingGeometry(0.95, 1, 48);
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
  box(parent, darkWood, x, y + 2.32, z, 1.35, 0.09, 0.1);
  const fabric = new T.PlaneGeometry(1.15, 1.37, 7, 7);
  const position = fabric.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i), v = position.getY(i);
    position.setZ(i, Math.sin(u * 9 + v * 4) * (.04 + (.68 - v) * .055));
    if (v < -.45) position.setY(i, v + (.58 - Math.abs(u)) * .35 * (-v - .45));
  }
  fabric.computeVertexNormals();
  part(parent, fabric, bannerFabric(color, large), x, y + 1.59, z + .017, 1, 1, 1);
  cone(parent, metal, x, y + 2.62, z, 0.18, 0.19);
}

const pennants = new Map();
function bannerFabric(color, large) {
  const cacheKey = `${color.color.getHex()}-${large}`;
  if (pennants.has(cacheKey)) return pennants.get(cacheKey);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = color.color.getStyle();
  ctx.fillRect(0, 0, 128, 128);
  ctx.fillStyle = '#d4bf8b';
  ctx.fillRect(5, 0, 3, 128);
  ctx.fillRect(120, 0, 3, 128);
  ctx.beginPath();
  ctx.moveTo(24, 57);
  ctx.lineTo(64, large ? 22 : 35);
  ctx.lineTo(104, 57);
  ctx.lineTo(99, 69);
  ctx.lineTo(64, large ? 42 : 52);
  ctx.lineTo(29, 69);
  ctx.closePath();
  ctx.fill();
  for (let i = 0; i < 128; i += 3) {
    ctx.fillStyle = i % 2 ? '#30281c20' : '#fcebd01b';
    ctx.fillRect(i, 0, 1, 128);
  }
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  const material = new T.MeshStandardMaterial({ color: '#d2caba', side: T.DoubleSide, map, roughness: 1 });
  pennants.set(cacheKey, material);
  return material;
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

function cottage(parent, x, z, w = 4, d = 3.8, h = 2.5) {
  box(parent, foundation, x, 0.21, z, w + 0.16, 0.42, d + 0.16);
  box(parent, canvas, x, 0.42 + h / 2, z, w, h, d);
  roof(parent, roofTile, x, 0.42 + h, z, w + 0.6, h * 0.59, d + 0.6);
  for (const offset of [-0.45, 0, 0.45]) {
    box(parent, wood, x + offset * w, 0.4 + h / 2, z + d / 2 + 0.018, 0.13, h, 0.07);
    box(parent, wood, x + w / 2 + 0.018, 0.4 + h / 2, z + offset * d, 0.07, h, 0.13);
  }
  box(parent, wood, x, 0.44 + h * 0.62, z + d / 2 + 0.02, w, 0.12, 0.08);
  box(parent, darkWood, x + w * 0.18, 0.66, z + d / 2 + 0.042, 0.70, 1.28, 0.10);
}

const shieldOutline = new T.Shape();
shieldOutline.moveTo(-.26, .21);
shieldOutline.quadraticCurveTo(0, .30, .26, .21);
shieldOutline.bezierCurveTo(.24, -.03, .12, -.24, 0, -.38);
shieldOutline.bezierCurveTo(-.12, -.24, -.24, -.03, -.26, .21);
const shieldFace = new T.ShapeGeometry(shieldOutline, 8);
const shieldBacking = new T.MeshStandardMaterial({ color: '#45372a', roughness: 1, side: T.DoubleSide });
const shieldUv = shieldFace.attributes.uv;
for (let i = 0; i < shieldUv.count; i++) shieldUv.setXY(i, shieldUv.getX(i) / .56 + .5, shieldUv.getY(i) / .7 + .58);

function soldier(parent, faction, x, z, kind, art, animated, variation) {
  const figure = new T.Group();
  const equipment = new T.Group();
  figure.position.set(x, 0, z);
  figure.userData.rank = { x, z, turn: variation * .15 };
  parent.add(figure);
  const lancers = kind === 11;
  const horseActor = lancers && art.actor('horse', 1.82 + variation*.1, null, variation);
  const elevation = lancers ? 1.23 : 0;
  const profile = kind === 2 ? 'laborer' : kind === 4 ? 'crossbow' : 'knight';
  const troop = art.actor(profile, (lancers ? 1.35 : 1.74) + variation*.08, heraldry[faction], variation);
  if (horseActor) {
    horseActor.group.rotation.y = Math.PI;
    figure.add(horseActor.group);
    animated.push(horseActor);
  } else if (lancers) {
    box(figure, horse, 0, 0.92, -0.05, 0.64, 0.53, 1.44);
    box(figure, horse, 0, 1.31, 0.66, 0.35, 0.63, 0.44).rotation.x = 0.37;
    box(figure, darkWood, 0, 1.55, 0.85, 0.39, 0.29, 0.42);
    for (const side of [-1, 1]) for (const pos of [-1, 1]) {
      box(figure, horse, side * 0.21, 0.41, pos * 0.46, 0.16, 0.80, 0.18);
    }
    box(figure, team[faction], 0, 0.86, -0.24, 0.70, 0.40, 0.84);
  }
  if (troop) {
    troop.group.position.y = elevation;
    figure.add(troop.group);
    animated.push(troop);
  } else {
    for (const side of [-1, 1]) {
      box(figure, darkWood, side * 0.13, 0.26 + elevation, 0, 0.17, 0.51, 0.19);
    }
    box(figure, team[faction], 0, 0.79 + elevation, 0, 0.52, 0.64, 0.36);
    cylinder(figure, skin, 0, 1.22 + elevation, 0, 0.34, 0.3);
    for (const side of [-1, 1]) {
      box(figure, pupil, side * 0.066, 1.254 + elevation, 0.153, 0.033, 0.027, 0.025);
    }
    box(figure, skin, 0, 1.20 + elevation, 0.18, 0.058, 0.057, 0.063);
    box(figure, pupil, 0, 1.16 + elevation, 0.174, 0.072, 0.016, 0.011);
    cone(figure, kind === 2 ? canvas : metal, 0, 1.49 + elevation, 0, 0.43, 0.36);
  }
  if (kind === 3 || lancers) {
    const spear = new T.Group();
    spear.position.set(.32, .36 + elevation, .24);
    spear.rotation.x = lancers ? 1.28 : -.14 + variation*.11;
    cylinder(spear, wood, 0, .9, 0, .05, 2.08);
    cone(spear, metal, 0, 2.03, 0, .104, .30, .052);
    equipment.add(spear);
    const shield = new T.Group();
    shield.position.set(-.23, 1.02 + elevation, .32);
    shield.rotation.y = -.21 + variation*.17;
    shield.rotation.z = .15 + variation*.09;
    part(shield, shieldFace, shieldBacking, 0, 0, 0, 1.09, 1.08, 1);
    part(shield, shieldFace, bannerFabric(team[faction], false), 0, 0, .014, 1, 1, 1);
    cylinder(shield, metal, 0, .035, .029, .091, .06).rotation.x = Math.PI / 2;
    equipment.add(shield);
  } else if (kind === 4) {
    const bow = new T.Group();
    bow.position.set(.16, .9, .35);
    bow.rotation.z = -.08 + variation*.17;
    box(bow, wood, 0, 0, 0, .087, .087, .64);
    for (const side of [-1, 1]) {
      box(bow, metal, side*.16, .03, .22, .34, .045, .055).rotation.y = side*.25;
      box(bow, canvas, side*.165, .033, .129, .34, .011, .012).rotation.y = side*.29;
    }
    equipment.add(bow);
  } else {
    box(equipment, wood, 0.26, 0.75, 0.15, 0.075, 0.72, 0.075).rotation.z = -0.32;
    box(equipment, metal, 0.35, 1.06, 0.15, 0.19, 0.15, 0.083);
  }
  for (const { geometry, material } of mergeStatic(equipment)) {
    const mesh = new T.Mesh(geometry, material);
    mesh.receiveShadow = true;
    mesh.userData.equipment = true;
    figure.add(mesh);
  }
}

function modelFor(kind, faction, art, animated = []) {
  const group = new T.Group();
  function place(name, width, x = 0, y = 0, z = 0) {
    const model = art.structure(name, width);
    if (!model) return false;
    model.position.set(x, y, z);
    group.add(model);
    return true;
  }
  if (kind === 1) {
    box(group, foundation, 0, 0.22, 0, 8.9, 0.45, 7.3);
    box(group, stone, 0, 0.9, 2.9, 7.5, 1.5, 0.52);
    box(group, stone, -3.65, 0.9, -0.1, 0.48, 1.5, 6.0);
    box(group, stone, 3.65, 0.9, -0.1, 0.48, 1.5, 6.0);
    for (const x of [-3.15, -2.48, -1.81, 1.81, 2.48, 3.15]) {
      box(group, stone, x, 1.8, 2.9, 0.37, 0.41, 0.47);
    }
    if (!place('manor', 5.2, 0.8, 0, -0.6)) cottage(group, 0.8, -0.6, 4.6, 3.7, 2.8);
    if (!place('keep-tower', 3.2, -2.46, 0, -1.81)) tower(group, faction, -2.46, -1.81, 5.8, 2.65);
    banner(group, team[faction], -1.6, 4.6, -1.55, true);
    box(group, darkWood, 0, 1.09, 3.2, 1.25, 1.62, 0.15);
  } else if (kind === 7) {
    if (place('watchtower', 4.5)) banner(group, team[faction], 0.8, 1.5, 0.85);
    else tower(group, faction, 0, 0, 5.3, 2.6);
  } else if (kind === 9) {
    for (const x of [-0.96, 0.96]) for (const z of [-1.0, 1.0]) {
      cylinder(group, darkWood, x, 0.41, z, 0.83, 0.19).rotation.z = Math.PI / 2;
    }
    box(group, wood, 0, 0.75, 0, 1.74, 0.44, 2.7);
    for (const x of [-0.76, 0.76]) for (const z of [-1.0, 1.0]) {
      box(group, darkWood, x, 1.17, z, 0.2, 1.24, 0.2);
    }
    roof(group, roofTile, 0, 1.66, 0, 2.05, 0.64, 2.8);
    cylinder(group, wood, 0, 1.12, 0.64, 0.39, 3.21).rotation.x = Math.PI / 2;
    cylinder(group, metal, 0, 1.12, 2.22, 0.42, 0.34).rotation.x = Math.PI / 2;
  } else if (pieces[kind].mobile) {
    if (kind === 2) {
      soldier(group, faction, -.36, .18, kind, art, animated, -.7);
      soldier(group, faction, .38, -.25, kind, art, animated, .45);
    } else if (kind === 11) {
      soldier(group, faction, -.75, -.31, kind, art, animated, -.7);
      soldier(group, faction, .73, .31, kind, art, animated, .65);
    } else {
      const ranks = [[-.78,.42,-.65], [.03,.55,.19], [.78,.37,.7], [-.41,-.49,.44], [.44,-.48,-.35]];
      for (const [x, z, variation] of ranks) soldier(group, faction, x, z, kind, art, animated, variation);
    }
  } else {
    const type = { 5: 'muster', 6: 'manor', 8: 'siege-yard', 10: 'stable' }[kind];
    if (!place(type, kind === 8 || kind === 10 ? 5.4 : 4.6)) {
      cottage(group, 0, 0, 4.5, 3.4, kind === 6 ? 3.0 : 2.45);
    }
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
  if (!config.terrain) return 0;
  const u = Math.max(0, Math.min(29.99999, x / 4));
  const v = Math.max(0, Math.min(19.99999, z / 4));
  const i = Math.floor(u);
  const j = Math.floor(v);
  const base = j * 31 + i;
  const y = T.MathUtils.lerp(
    T.MathUtils.lerp(config.terrain[base], config.terrain[base + 1], u - i),
    T.MathUtils.lerp(config.terrain[base + 31], config.terrain[base + 32], u - i), v - j);
  const border = Math.max(0, -x, x - config.width, -z, z - config.depth);
  return y + Math.min(border / 7, 1) * (1 + 0.75 * Math.sin(x * 0.11 - z * 0.18));
}

function footingAt(x, z, config) {
  const ground = heightAt(x, z, config);
  if (x < config.riverLeft - 1.45 || x > config.riverRight + 1.45) return ground;
  for (const [index, crossing] of config.crossings.entries()) {
    if (Math.abs(z - crossing) < 2.52) return Math.max(ground, index === 1 ? .12 : .56);
  }
  return ground;
}

function trailAt(x, z, config) {
  const bank = Math.min(Math.abs(x - config.riverLeft), Math.abs(x - config.riverRight));
  const crossing = Math.min(...config.crossings.map(value => Math.abs(z - value - Math.sin(x / 8) * 1.65)));
  const approach = Math.abs(x - (x < 60 ? 18 : 102) - Math.sin(z / 8) * 2.5);
  const wear = Math.max(0, 1 - Math.min(crossing, approach) / (2.15 + Math.cos(x*.14 + z*.28)*.36));
  return Math.max(wear, Math.max(0, .82 - bank / 2.4));
}

function terrain(config) {
  const { width, depth } = config;
  const geometry = new T.PlaneGeometry(width + 80, depth + 78, 150, 114);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(width / 2, 0, depth / 2);
  const positions = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const paths = [];
  const colors = [];
  const dark = new T.Color('#a3ab8d');
  const light = new T.Color('#d3d2b2');
  const sand = new T.Color('#87784f');
  const river = new T.Color('#243d36');
  const rgb = new T.Color();
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i);
    const z = positions.getZ(i);
    const water = x > config.riverLeft && x < config.riverRight;
    uv.setXY(i, x / 4.6, -z / 4.6);
    const bank = Math.min(Math.abs(x - config.riverLeft), Math.abs(x - config.riverRight));
    const shore = T.MathUtils.smoothstep(bank, -.42, 2.2 + .62*Math.sin(z*.32));
    positions.setY(i, water ? -0.54 : T.MathUtils.lerp(-0.24 + Math.sin(z*.53)*.11, heightAt(x, z, config), shore));
    const variation = 0.54 + 0.17 * Math.sin(x * 0.38 + z * 0.14) + 0.15 * Math.cos(z * 0.41 - x * 0.2) + 0.07 * Math.sin(x * 3.01 + z * 2.64);
    rgb.copy(dark).lerp(light, variation);
    paths.push(water ? 0 : trailAt(x, z, config));
    if (bank < 2.6) rgb.lerp(sand, Math.max(0, 0.55 - bank / 5));
    if (water) rgb.copy(river);
    colors.push(rgb.r, rgb.g, rgb.b);
  }
  geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('surfacePath', new T.Float32BufferAttribute(paths, 1));
  geometry.computeVertexNormals();
  return geometry;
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
    box(scene, i % 7 === 0 ? darkWood : wood, middle - span / 2 + (i + 0.5) * span / 20, 0.46, z, span / 20 - 0.045, 0.18, 5.4);
  }
  for (const sign of [-1, 1]) {
    box(scene, wood, middle, 1.09, z + sign * 2.62, span, 0.15, 0.13);
    for (const x of [-5.3, -2.7, 0, 2.7, 5.3]) cylinder(scene, darkWood, middle + x, 0.74, z + sign * 2.62, 0.24, 1.02);
  }
}

function seededRandom(seed = 1200) {
  let state = seed;
  return () => ((state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296);
}

function landscape(scene, config, nodes, art, fogMask, time, software) {
  distantValley(scene, config, art.pack.sky);
  const earth = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.97 });
  layerMaterial(earth, art.pack.field, 0.54);
  earth.onBeforeCompile = shader => {
    shader.uniforms.visibilityMask = { value: fogMask };
    shader.uniforms.fieldSize = { value: new T.Vector2(config.width, config.depth) };
    shader.vertexShader = 'attribute float surfacePath; varying float vSurfacePath; varying vec2 visibilityUv; uniform vec2 fieldSize;\n' +
      shader.vertexShader.replace('#include <begin_vertex>',
        '#include <begin_vertex>\nvSurfacePath = surfacePath; visibilityUv = vec2(position.x/fieldSize.x, 1.-position.z/fieldSize.y);');
    shader.fragmentShader = 'uniform sampler2D visibilityMask; varying vec2 visibilityUv; varying float vSurfacePath;\n' +
      shader.fragmentShader.replace('#include <opaque_fragment>',
        `float mottling = sin(visibilityUv.x*55. + sin(visibilityUv.y*42.)*1.3) * cos(visibilityUv.y*34.+visibilityUv.x*7.);
        outgoingLight *= (1. + mottling*.13) * (1. - texture2D(visibilityMask, visibilityUv).a*.29);
        #include <opaque_fragment>`);
    if (!art.pack.field || !art.pack.trail) return;
    shader.uniforms.trailColor = { value: art.pack.trail.color };
    shader.uniforms.trailNormal = { value: art.pack.trail.normal };
    shader.uniforms.trailRough = { value: art.pack.trail.rough };
    shader.fragmentShader = 'uniform sampler2D trailColor,trailNormal,trailRough;\n' +
      shader.fragmentShader.replace('#include <map_fragment>', T.ShaderChunk.map_fragment.replace('diffuseColor *= sampledDiffuseColor;',
        'diffuseColor *= mix(sampledDiffuseColor,texture2D(trailColor,vMapUv*1.8),vSurfacePath);'))
        .replace('#include <normal_fragment_maps>', T.ShaderChunk.normal_fragment_maps.replace(
          'texture2D( normalMap, vNormalMapUv ).xyz',
          'mix(texture2D(normalMap,vNormalMapUv),texture2D(trailNormal,vNormalMapUv*1.8),vSurfacePath).xyz'))
        .replace('#include <roughnessmap_fragment>', T.ShaderChunk.roughnessmap_fragment.replace(
          'texelRoughness.g;', 'mix(texelRoughness.g, texture2D(trailRough,vRoughnessMapUv*1.8).g, vSurfacePath);'));
  };
  const land = new T.Mesh(terrain(config), earth);
  land.receiveShadow = true;
  scene.add(land);
  scene.add(riverSurface(config, fogMask, art.pack.sky, time));
  meadowTufts(scene, config, heightAt, trailAt, seededRandom(1901), time, software ? 1000 : 3900);
  const crossings = new T.Group();
  config.crossings.forEach((z, index) => fordOrBridge(crossings, config, z, index === 1));
  for (const { geometry, material } of mergeStatic(crossings)) {
    const mesh = new T.Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  }
  const rng = seededRandom();
  const matrix = new T.Object3D();
  const treeSets = { birch: [], 'autumn-birch': [], pine: [], 'upland-pine': [], thicket: [] };
  for (let i = 0; i < 900; i++) {
    const x = rng() * 147 - 14;
    const z = rng() * 109 - 14;
    const atTimber = nodes.some(n => n.type === 'timber' && Math.hypot(n.x - x, n.z - z) < 7.0);
    const edge = z < 9 || z > 71 || x < 4 || x > 116;
    if ((!atTimber && !edge) || Math.abs(x - 60) < 10 || Math.abs(z - 40) < 2.5) continue;
    if (x > 0 && z > 0 && x < config.width && z < config.depth && trailAt(x, z, config) > .22) continue;
    const chance = rng();
    const tree = chance < .11 ? 'autumn-birch' : chance < .46 ? 'birch' :
      chance < .69 ? 'pine' : chance < .83 ? 'upland-pine' : 'thicket';
    const size = tree === 'thicket' ? .55 + rng()*.85 : 2.7 + rng() * 4.6;
    treeSets[tree].push([x, heightAt(x, z, config), z, size, rng() * Math.PI * 2]);
  }
  for (const [name, points] of Object.entries(treeSets)) {
    const stand = art.vegetation(name, points);
    if (stand) scene.add(stand);
  }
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
      const cottage = art.structure('hamlet', 3.1);
      if (cottage) group.add(cottage);
      else {
        box(group, wood, 0, 0.74, 0.30, 2.25, 1.46, 1.72);
        roof(group, material('#786244'), 0, 1.46, 0.30, 2.7, 0.76, 2.14);
      }
    } else {
      for (let i = 0; i < 5; i++) {
        cylinder(group, wood, i % 3 * 0.47 - 0.5, 0.24 + Math.floor(i / 3) * 0.36, -0.1, 0.35, 2.6).rotation.x = Math.PI / 2;
      }
    }
    scene.add(group);
  }
}

function fogOfWar(config) {
  const mask = document.createElement('canvas');
  mask.width = 192;
  mask.height = 128;
  const context = mask.getContext('2d');
  const texture = new T.CanvasTexture(mask);
  return { texture, update(units, side, allVisible) {
    context.clearRect(0, 0, mask.width, mask.height);
    texture.needsUpdate = true;
    if (allVisible) return;
    context.globalCompositeOperation = 'source-over';
    context.fillStyle = 'black';
    context.fillRect(0, 0, mask.width, mask.height);
    context.globalCompositeOperation = 'destination-out';
    const sx = mask.width / config.width;
    const sz = mask.height / config.depth;
    for (const unit of units) {
      if (unit.owner !== side || unit.construction) continue;
      const x = unit.x * sx;
      const z = unit.z * sz;
      const radius = config.vision[unit.kind];
      const fade = context.createRadialGradient(x, z, Math.max(0, radius - 1.9) * sx, x, z, (radius + 1.9) * sx);
      fade.addColorStop(0, 'black');
      fade.addColorStop(1, 'transparent');
      context.fillStyle = fade;
      context.fillRect(x - (radius + 2) * sx, z - (radius + 2) * sz, 2 * (radius + 2) * sx, 2 * (radius + 2) * sz);
    }
  } };
}

function contactMaterial() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 48;
  const context = canvas.getContext('2d');
  const shade = context.createRadialGradient(24, 24, 1, 24, 24, 24);
  shade.addColorStop(0, 'rgba(30,24,19,.52)');
  shade.addColorStop(0.65, 'rgba(30,24,19,.27)');
  shade.addColorStop(1, 'rgba(30,24,19,0)');
  context.fillStyle = shade;
  context.fillRect(0, 0, 48, 48);
  return new T.MeshBasicMaterial({ map: new T.CanvasTexture(canvas), transparent: true, depthWrite: false });
}

const contactGeometry = new T.PlaneGeometry(2.4, 2.4).rotateX(-Math.PI / 2);

function damp(current, target, velocity, frequency, dt) {
  const offset = current - target;
  const transient = (velocity + frequency * offset) * dt;
  const decay = Math.exp(-frequency * dt);
  return [target + (offset + transient) * decay, (velocity - frequency * transient) * decay];
}

export class Battlefield {
  constructor(canvas, config, initial, art) {
    this.canvas = canvas;
    this.config = config;
    this.art = art;
    this.prefabs = new Map();
    this.contact = contactMaterial();
    this.selectionMaterial = highlight.clone();
    this.renderer = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    const gl = this.renderer.getContext();
    const identity = gl.getExtension('WEBGL_debug_renderer_info');
    const software = identity && /swiftshader|llvmpipe|software/i.test(gl.getParameter(identity.UNMASKED_RENDERER_WEBGL));
    this.renderer.setPixelRatio(software ? 0.75 : Math.min(devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = software ? T.BasicShadowMap : T.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.shadowMap.needsUpdate = true;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.07;
    this.scene = new T.Scene();
    this.scene.background = new T.Color('#c0ccd0');
    this.scene.fog = new T.Fog('#c0ccd0', 91, 222);
    this.camera = new T.PerspectiveCamera(45, 1, 0.09, 280);
    this.center = new T.Vector3(41, 0, 43);
    this.focus = this.center.clone();
    this.focusVelocity = new T.Vector3();
    this.cameraPoint = new T.Vector3();
    this.pickPoint = new T.Vector3();
    this.heading = this.targetHeading = -0.38;
    this.angularVelocity = 0;
    this.targetZoom = this.zoom = 1;
    this.logZoom = this.zoomVelocity = 0;
    this.scene.add(new T.HemisphereLight('#e4ebf6', '#81715b', 1.9));
    this.scene.add(new T.AmbientLight('#c9cde3', .52));
    const reflectedLight = new T.DirectionalLight('#d0dcf3', 0.78);
    reflectedLight.position.set(110, 24, -35);
    this.scene.add(reflectedLight);
    const sun = new T.DirectionalLight('#fff0cc', 2.65);
    sun.position.set(-22, 66, 75);
    sun.target.position.set(63, 0, 38);
    sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -92, right: 92, top: 80, bottom: -80, far: 168 });
    sun.shadow.mapSize.set(1536, 1536);
    sun.shadow.bias = -0.00033;
    sun.shadow.normalBias = 0.14;
    this.scene.add(sun, sun.target);
    for (const surface of [stone, darkStone, foundation]) layerMaterial(surface, art.pack.sandstone, 0.28);
    for (const surface of [wood, darkWood]) layerMaterial(surface, art.pack.oak, 0.32);
    layerMaterial(roofTile, art.pack.shingle, .45);
    this.fog = fogOfWar(config);
    this.worldTime = { value: 0 };
    landscape(this.scene, config, initial.nodes, art, this.fog.texture, this.worldTime, software);
    this.units = new Map();
    this.selected = new Set();
    this.ray = new T.Raycaster();
    this.pointer = new T.Vector2();
    this.clock = performance.now();
    this.marker = part(this.scene, selectionGeometry, highlight, 0, 0, 0, 1.5, 1, 1.5);
    this.marker.visible = false;
    this.marker.castShadow = false;
    this.resize = new ResizeObserver(() => this.resizeScene());
    this.resize.observe(canvas);
    this.resizeScene();
    this.update(initial);
  }

  resizeScene() {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  centerOn(x, z) {
    this.follow = null;
    this.center.x = T.MathUtils.clamp(x, 3, this.config.width - 3);
    this.center.z = T.MathUtils.clamp(z, 3, this.config.depth - 3);
  }

  zoomBy(amount, pointer) {
    const next = T.MathUtils.clamp(this.targetZoom * amount, 0.62, 16);
    if (pointer && next > this.targetZoom) {
      const ground = this.locate(pointer.x, pointer.y);
      if (ground) {
        const weight = (1 - this.targetZoom / next) * 0.86;
        this.centerOn(T.MathUtils.lerp(this.center.x, ground.x, weight), T.MathUtils.lerp(this.center.z, ground.z, weight));
      }
    }
    this.targetZoom = next;
  }

  inspect(id) {
    const entity = this.units.get(id);
    if (!entity) return;
    this.follow = id;
    this.targetHeading = entity.facing + 0.22;
    this.targetZoom = 15;
  }

  rotate(radians) {
    this.targetHeading += radians;
  }

  pan(right, forward) {
    this.centerOn(this.center.x + Math.cos(this.heading) * right - Math.sin(this.heading) * forward,
      this.center.z - Math.sin(this.heading) * right - Math.cos(this.heading) * forward);
  }

  screenPoint(x, z, elevation = 0, unitId) {
    const position = this.units.get(unitId)?.root.position;
    const point = this.cameraPoint.set(position?.x ?? x, (position?.y ?? heightAt(x, z, this.config)) + elevation, position?.z ?? z).project(this.camera);
    return { x: (point.x + 1) * this.width / 2, y: (1 - point.y) * this.height / 2,
      visible: Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1 && Math.abs(point.z) <= 1 };
  }

  locate(x, y) {
    this.pointer.set(x / this.width * 2 - 1, 1 - y / this.height * 2);
    this.ray.setFromCamera(this.pointer, this.camera);
    const { ray } = this.ray;
    if (ray.direction.y >= 0.025) return null;
    for (let far = 1; far <= 260; far += 2) {
      ray.at(far, this.pickPoint);
      const p = this.pickPoint;
      if (p.y > heightAt(p.x, p.z, this.config)) continue;
      let near = far - 2;
      for (let i = 0; i < 7; i++) {
        const mid = (near + far) / 2;
        ray.at(mid, p);
        if (p.y > heightAt(p.x, p.z, this.config)) near = mid;
        else far = mid;
      }
      ray.at(far, p);
      if (p.x < 0 || p.x > this.config.width || p.z < 0 || p.z > this.config.depth) return null;
      return { x: p.x, z: p.z };
    }
    return null;
  }

  mark(x, z) {
    this.marker.position.set(x, heightAt(x, z, this.config) + 0.12, z);
    this.marker.visible = true;
    this.markUntil = performance.now() + 630;
  }

  preview(kind, faction, point) {
    if (this.ghost && (!point || kind !== this.ghost.userData.kind)) {
      this.scene.remove(this.ghost);
      this.ghostMaterial.dispose();
      this.ghost = null;
    }
    if (!kind || !point) return;
    if (!this.ghost) {
      this.ghost = this.staticModel(kind, faction);
      this.ghost.userData.kind = kind;
      this.ghostMaterial = new T.MeshBasicMaterial({ color: '#e1c279', wireframe: true, transparent: true, opacity: 0.5 });
      for (const mesh of this.ghost.children) {
        mesh.material = this.ghostMaterial;
        mesh.castShadow = false;
      }
      this.scene.add(this.ghost);
    }
    this.ghost.position.set(point.x, heightAt(point.x, point.z, this.config) + 0.09, point.z);
  }

  staticModel(kind, faction) {
    const key = `${kind}-${faction}`;
    if (!this.prefabs.has(key)) this.prefabs.set(key, mergeStatic(modelFor(kind, faction, this.art)));
    const group = new T.Group();
    for (const { geometry, material } of this.prefabs.get(key)) {
      const mesh = new T.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }

  removeEntity(id, entity) {
    if (!pieces[entity.unit.kind].mobile) this.renderer.shadowMap.needsUpdate = true;
    this.scene.remove(entity.root);
    entity.art.traverse(mesh => { if (mesh.userData.equipment) mesh.geometry.dispose(); });
    if (entity.ring.geometry !== selectionGeometry) entity.ring.geometry.dispose();
    for (const actor of entity.animated) {
      actor.mixer.stopAllAction();
      actor.mixer.uncacheRoot(actor.mixer.getRoot());
      actor.group.traverse(object => { if (object.userData.actorTint) object.material.dispose(); });
    }
    this.units.delete(id);
  }

  update(view, allVisible = false) {
    const active = new Set(view.units.map(u => u.id));
    const now = performance.now();
    const interval = T.MathUtils.clamp((view.tick - (this.tick ?? view.tick)) * this.config.seconds, 0.09, 0.32);
    const newMatch = view.tick < (this.tick ?? view.tick);
    this.tick = view.tick;
    for (const [id, entity] of this.units) {
      if (newMatch || !active.has(id)) this.removeEntity(id, entity);
    }
    for (const u of view.units) {
      const mobile = pieces[u.kind].mobile;
      let entity = this.units.get(u.id);
      if (entity && (entity.unit.kind !== u.kind || entity.unit.owner !== u.owner)) {
        this.removeEntity(u.id, entity);
        entity = null;
      }
      if (!entity) {
        const root = new T.Group();
        const animated = [];
        const art = mobile && u.kind !== 9 ?
          modelFor(u.kind, u.owner, this.art, animated) : this.staticModel(u.kind, u.owner);
        const figures = art.children.filter(member => member.userData.rank);
        const ring = new T.Mesh(selectionGeometry, this.selectionMaterial);
        ring.position.y = 0.11;
        const radius = u.kind === 1 ? 4.8 : mobile ? 1.45 : 3.2;
        ring.scale.set(radius, 1, radius);
        root.position.set(u.x, mobile ? footingAt(u.x, u.z, this.config) : heightAt(u.x, u.z, this.config), u.z);
        root.add(art, ring);
        if (mobile) {
          art.traverse(object => { if (object.isMesh) object.castShadow = false; });
          const contact = new T.Mesh(contactGeometry, this.contact);
          contact.position.y = 0.075;
          root.add(contact);
        } else this.renderer.shadowMap.needsUpdate = true;
        this.scene.add(root);
        const facing = mobile ? Math.atan2(u.fx, u.fz) : 0;
        art.rotation.y = facing;
        entity = { root, art, ring, animated, figures, rankSpacing: u.formation ? .72 : 1,
          unit: u, from: root.position.clone(), since: now, interval, facing };
        this.units.set(u.id, entity);
      }
      if (mobile) {
        entity.from.copy(entity.root.position);
        entity.since = now;
        entity.interval = interval;
        entity.facing = Math.atan2(u.fx, u.fz);
        const moving = Math.hypot(u.x - entity.unit.x, u.z - entity.unit.z) > 0.008;
        for (const actor of entity.animated) {
          const next = moving ? 'move' : 'idle';
          if (actor.mode === next || !actor.actions[next]) continue;
          actor.actions[actor.mode]?.fadeOut(0.22);
          const action = actor.actions[next].reset().fadeIn(0.22).play();
          action.time = (actor.variation + 1) * .34;
          actor.mode = next;
        }
      } else {
        const height = u.construction ? 0.44 + 0.56 * u.hp / this.config.health[u.kind] : 1;
        if (entity.art.scale.y !== height) {
          entity.art.scale.y = height;
          this.renderer.shadowMap.needsUpdate = true;
        }
      }
      entity.unit = u;
    }
    this.fog.update(view.units, view.side, allVisible);
  }

  frame(now) {
    const dt = T.MathUtils.clamp((now - this.clock) / 1000, 0, 0.1);
    this.clock = now;
    const easing = 1 - Math.exp(-dt * 8);
    const rotation = this.targetHeading - this.heading;
    const heading = this.heading + Math.atan2(Math.sin(rotation), Math.cos(rotation));
    [this.heading, this.angularVelocity] = damp(this.heading, heading, this.angularVelocity, 7, dt);
    [this.logZoom, this.zoomVelocity] = damp(this.logZoom, Math.log(this.targetZoom), this.zoomVelocity, 9, dt);
    this.zoom = Math.exp(this.logZoom);
    this.worldTime.value = now / 1000;
    for (const [id, entity] of this.units) {
      const { unit, root, art, from } = entity;
      if (pieces[unit.kind].mobile) {
        const fraction = T.MathUtils.clamp((now - entity.since) / (entity.interval * 1000), 0, 1);
        root.position.x = T.MathUtils.lerp(from.x, unit.x, fraction);
        root.position.z = T.MathUtils.lerp(from.z, unit.z, fraction);
        const footing = footingAt(root.position.x, root.position.z, this.config);
        root.position.y = T.MathUtils.lerp(root.position.y, footing, easing);
        const angle = entity.facing - art.rotation.y;
        art.rotation.y += Math.atan2(Math.sin(angle), Math.cos(angle)) * easing;
        entity.rankSpacing = T.MathUtils.lerp(entity.rankSpacing, unit.formation ? .72 : 1, easing);
        const cosine = Math.cos(art.rotation.y), sine = Math.sin(art.rotation.y);
        for (const figure of entity.figures) {
          const rank = figure.userData.rank;
          const x = rank.x * entity.rankSpacing, z = rank.z * entity.rankSpacing;
          const ground = footingAt(root.position.x + x*cosine + z*sine, root.position.z - x*sine + z*cosine, this.config);
          figure.position.set(x, T.MathUtils.lerp(figure.position.y, ground - root.position.y, easing), z);
          figure.rotation.y = rank.turn * entity.rankSpacing;
        }
        for (const { mixer } of entity.animated) mixer.update(dt);
      }
      const { ring } = entity;
      ring.visible = this.selected.has(id);
      if (ring.visible && (!entity.ringAt || entity.ringAt.distanceToSquared(root.position) > 0.012)) {
        if (!entity.ringAt) {
          ring.geometry = selectionGeometry.clone();
          entity.ringAt = new T.Vector3();
        }
        entity.ringAt.copy(root.position);
        const vertices = ring.geometry.attributes.position;
        for (let i = 0; i < vertices.count; i++) {
          const y = heightAt(root.position.x + vertices.getX(i) * ring.scale.x,
            root.position.z + vertices.getZ(i) * ring.scale.z, this.config);
          vertices.setY(i, y - root.position.y);
        }
        vertices.needsUpdate = true;
        ring.geometry.computeBoundingSphere();
      }
    }
    const follow = this.units.get(this.follow)?.root.position;
    if (follow) {
      this.center.x = follow.x;
      this.center.z = follow.z;
    }
    const close = T.MathUtils.smoothstep(Math.log(this.zoom), Math.log(1.1), Math.log(16));
    this.selectionMaterial.opacity = T.MathUtils.lerp(0.83, 0.31, close);
    this.center.y = heightAt(this.center.x, this.center.z, this.config) + close * 1.12;
    for (const axis of ['x', 'y', 'z']) {
      [this.focus[axis], this.focusVelocity[axis]] = damp(this.focus[axis], this.center[axis], this.focusVelocity[axis], 10, dt);
    }
    const angle = T.MathUtils.lerp(1.02, 0.23, close);
    const distance = 92 / this.zoom;
    const run = Math.cos(angle) * distance;
    const x = this.focus.x + Math.sin(this.heading) * run;
    const z = this.focus.z + Math.cos(this.heading) * run;
    const ground = heightAt(x, z, this.config) + 0.8;
    const goal = this.focus.y + Math.sin(angle) * distance;
    const clearance = T.MathUtils.smoothstep(ground - goal, -0.52, 0.52);
    this.camera.position.set(x, T.MathUtils.lerp(goal, Math.max(ground, goal), clearance), z);
    this.camera.lookAt(this.focus);
    this.camera.updateMatrixWorld();
    if (this.marker.visible && now > this.markUntil) this.marker.visible = false;
    this.renderer.render(this.scene, this.camera);
  }
}
