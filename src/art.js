// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const url = path => `${import.meta.env.BASE_URL}${path}`;
const names = ['hamlet', 'manor', 'muster', 'siege-yard', 'stable', 'keep-tower', 'watchtower', 'knight', 'horse',
  'birch', 'autumn-birch', 'pine', 'upland-pine', 'thicket'];
const vegetation = /birch|pine|thicket/;
const armorProfiles = {
  knight: { fabric: '#d4d2c4', mail: true, helmet: '#818787' },
  crossbow: { fabric: '#8b7862', helmet: '#74736c' },
  laborer: { fabric: '#8a806a', helmet: '#796e57' },
};

function dressKnight(root, profile, cloth) {
  const head = root.getObjectByName('Head');
  if (!head) return;
  const { fabric, mail, helmet } = armorProfiles[profile];
  const headScale = 0.75;
  const center = new T.Vector3(0, .0078, -.00055);
  root.updateMatrixWorld(true);
  root.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    if (mesh.material.name === 'Armor') {
      mesh.material = mesh.material.clone();
      if (!mail) {
        mesh.material.map = cloth;
        mesh.material.normalMap = mesh.material.roughnessMap = null;
        mesh.material.metalness = 0;
      }
      mesh.material.color.set(fabric);
    }
    if (mesh.material.name !== 'Skin') return;
    const pivot = mesh.worldToLocal(head.localToWorld(center.clone()));
    const headIndex = mesh.skeleton.bones.indexOf(head);
    const geo = mesh.geometry = mesh.geometry.clone();
    const { position, skinIndex, skinWeight } = geo.attributes;
    const point = new T.Vector3();
    for (let i = 0; i < position.count; i++) {
      let weight = 0;
      for (let k = 0; k < 4; k++) if (skinIndex.getComponent(i, k) === headIndex) weight += skinWeight.getComponent(i, k);
      if (weight < .01) continue;
      point.fromBufferAttribute(position, i).lerp(pivot, weight * (1 - headScale));
      position.setXYZ(i, point.x, point.y, point.z);
    }
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
  });
  const iron = new T.MeshStandardMaterial({ color: helmet, roughness: profile === 'laborer' ? .94 : .65,
    metalness: profile === 'laborer' ? 0 : .12 });
  const trim = new T.MeshStandardMaterial({ color: '#494940', roughness: .86 });
  const brow = new T.MeshStandardMaterial({ color: '#49382e', roughness: 1 });
  const pupil = new T.MeshStandardMaterial({ color: '#26303a', roughness: .88 });
  const sclera = new T.MeshStandardMaterial({ color: '#c3b199', roughness: .92 });
  const features = new T.Group();
  function detail(geometry, material, x, y, z) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x * .01, y * .01, z * .01);
    features.add(mesh);
    return mesh;
  }
  const brim = detail(new T.CylinderGeometry(.0069, .00735, .00085, 16), trim, 0, .84, -.06);
  brim.scale.z = 1.02;
  const cap = detail(new T.SphereGeometry(.0072, 16, 9, 0, Math.PI * 2, 0, Math.PI * .5), iron, 0, .85, -.06);
  cap.scale.set(.97, profile === 'knight' ? 1.13 : .95, 1.04);
  if (profile !== 'laborer') detail(new T.BoxGeometry(.00067, .0031, .0009), iron, 0, .67, .635);
  if (profile === 'crossbow') brim.scale.set(1.14, 1, 1.17);
  detail(new T.BoxGeometry(.00195, .00026, .00042), brow, 0, .272, .531);
  for (const side of [-1, 1]) {
    detail(new T.SphereGeometry(.00092, 8, 5), sclera, side * .188, .626, .556).scale.set(1.06, .37, .48);
    detail(new T.SphereGeometry(.00043, 8, 5), pupil, side * .175, .626, .603).scale.set(.82, .88, .53);
    detail(new T.BoxGeometry(.0018, .00034, .00055), brow, side * .18, .695, .566).rotation.z = side * -.10;
  }
  for (const { geometry, material } of mergeStatic(features)) {
    const mesh = new T.Mesh(geometry, material);
    mesh.scale.setScalar(headScale);
    mesh.position.copy(center).multiplyScalar(1 - headScale);
    head.add(mesh);
  }
}

function pickMaterial(name, maps) {
  if (/rooftiles|c[e]iling/i.test(name)) return maps.shingle;
  if (/rock|stone/i.test(name)) return maps.sandstone;
  if (/wood/i.test(name)) return maps.oak;
}

export function layerMaterial(material, maps, intensity = 0.46) {
  if (!maps) return;
  material.map = maps.color;
  material.normalMap = maps.normal;
  material.normalScale.set(intensity, intensity);
  material.roughnessMap = maps.rough;
  material.roughness = 1;
  material.metalness = 0;
  material.needsUpdate = true;
}

function uvFor(geometry, scale = 0.55, forced = false, zUp = false) {
  if (geometry.attributes.uv && !forced) return;
  const uv = [];
  const { position, normal } = geometry.attributes;
  const yAxis = zUp ? 2 : 1;
  const zAxis = zUp ? 1 : 2;
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(normal.getX(i));
    const y = Math.abs(normal.getComponent(i, yAxis));
    const z = Math.abs(normal.getComponent(i, zAxis));
    const first = z >= x || y >= x ? position.getX(i) : position.getComponent(i, zAxis);
    const second = y >= x && y >= z ? position.getComponent(i, zAxis) : position.getComponent(i, yAxis);
    uv.push(first * scale, second * scale);
  }
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
}

export function mergeStatic(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map();
  root.traverse(mesh => {
    if (!mesh.isMesh || mesh.isSkinnedMesh || Array.isArray(mesh.material)) return;
    const geometry = mesh.geometry;
    const copy = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    uvFor(copy);
    if (mesh.material.vertexColors) {
      const color = copy.getAttribute('color');
      const rgb = [];
      for (let i = 0; i < copy.attributes.position.count; i++) {
        rgb.push(color?.getX(i) ?? 1, color?.getY(i) ?? 1, color?.getZ(i) ?? 1);
      }
      copy.setAttribute('color', new T.Float32BufferAttribute(rgb, 3));
    }
    for (const name of Object.keys(copy.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name) && (name !== 'color' || !mesh.material.vertexColors)) {
        copy.deleteAttribute(name);
      }
    }
    copy.applyMatrix4(mesh.matrixWorld);
    const bucket = buckets.get(mesh.material) ?? [];
    bucket.push(copy);
    buckets.set(mesh.material, bucket);
  });
  return [...buckets].map(([material, pieces]) => {
    const geometry = mergeGeometries(pieces);
    for (const part of pieces) part.dispose();
    return { geometry, material };
  });
}

function normalize(asset, asHeight = false) {
  const source = new T.Group();
  source.add(asset.scene);
  const area = new T.Box3().setFromObject(source);
  const size = area.getSize(new T.Vector3());
  const center = area.getCenter(new T.Vector3());
  const span = asHeight ? size.y : Math.max(size.x, size.z);
  asset.scene.position.sub(new T.Vector3(center.x, area.min.y, center.z));
  source.scale.setScalar(1 / Math.max(0.001, span));
  source.updateMatrixWorld(true);
  return source;
}

function wovenCloth() {
  const size = 64;
  const thread = document.createElement('canvas');
  thread.width = thread.height = size;
  const context = thread.getContext('2d');
  const fiber = context.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const index = (y * size + x) * 4;
    const crossing = (x % 4 < 2) === (y % 4 < 2);
    const tone = 165 + (crossing ? 17 : 0) + ((x * 17 ^ y * 23) & 15);
    fiber.data.set([tone, tone - 5, tone - 12, 255], index);
  }
  context.putImageData(fiber, 0, 0);
  const texture = new T.CanvasTexture(thread);
  texture.colorSpace = T.SRGBColorSpace;
  texture.wrapS = texture.wrapT = T.RepeatWrapping;
  texture.anisotropy = 4;
  return texture;
}

export async function loadArt() {
  const textures = new T.TextureLoader();
  const geometry = new GLTFLoader();
  const pack = {};
  const models = new Map();
  await Promise.all([
    ...['field', 'trail', 'sandstone', 'oak', 'mail', 'shingle'].map(async name => {
      const channels = await Promise.all([
        textures.loadAsync(url(`materials/${name}-color.webp`)),
        textures.loadAsync(url(`materials/${name}-normal.png`)),
        textures.loadAsync(url(`materials/${name}-rough.png`)),
      ]).catch(() => []);
      if (channels.length === 0) return;
      const [color, normal, rough] = channels;
      color.colorSpace = T.SRGBColorSpace;
      for (const texture of channels) {
        texture.wrapS = texture.wrapT = T.RepeatWrapping;
        texture.anisotropy = 4;
      }
      pack[name] = { color, normal, rough };
    }),
    textures.loadAsync(url('materials/valley-sky.webp')).then(texture => {
      texture.colorSpace = T.SRGBColorSpace;
      texture.wrapS = T.RepeatWrapping;
      pack.sky = texture;
    }).catch(() => {}),
    ...names.map(async name => {
      const model = await geometry.loadAsync(url(`models/${name}.glb`)).catch(() => null);
      if (model) models.set(name, model);
    }),
  ]);

  const baked = new Map();
  const actors = new Map();
  const cloth = wovenCloth();
  for (const [name, asset] of models) {
    asset.scene.traverse(object => {
      if (!object.isMesh) return;
      const material = object.material.clone();
      const surface = pickMaterial(material.name, pack);
      if (surface) {
        layerMaterial(material, surface);
        material.color.set(surface === pack.shingle ? '#e1d9c5' : surface === pack.oak ? '#c6b69d' : '#d0c5b1');
        material.userData.projectSurface = true;
      } else if (name === 'knight' && material.name === 'Armor') {
        uvFor(object.geometry, 142, true, true);
        layerMaterial(material, pack.mail, .82);
        material.metalness = .15;
      } else if (vegetation.test(name)) {
        if (/green|orange|leaf/i.test(material.name)) {
          material.color.lerp(new T.Color('#677249'), .50).multiplyScalar(.83);
        } else if (/white|trunk|bark|wood/i.test(material.name)) {
          material.color.lerp(new T.Color('#7a7261'), .55);
        }
        material.roughness = 1;
      } else {
        material.roughness = 0.95;
        material.metalness = 0;
        if (name === 'knight' && material.name === 'Skin') material.color.set('#b18874');
        if (material.name === 'Windows') material.color.set('#392f25');
      }
      object.material = material;
    });
    if (name === 'horse' || name === 'knight') {
      const root = normalize(asset, true);
      if (name === 'knight') {
        for (const profile of Object.keys(armorProfiles)) {
          const dressed = cloneSkeleton(root);
          dressKnight(dressed, profile, cloth);
          actors.set(profile, { root: dressed, clips: asset.animations });
        }
      } else actors.set(name, { root, clips: asset.animations });
    } else {
      const root = normalize(asset, vegetation.test(name));
      const pieces = mergeStatic(root);
      for (const { geometry, material } of pieces) {
        if (material.userData.projectSurface) uvFor(geometry, material.map === pack.shingle?.color ? 3.6 : 2.3, true);
      }
      baked.set(name, pieces);
    }
  }

  return {
    pack,
    structure(name, size) {
      const source = baked.get(name);
      if (!source) return null;
      const prop = new T.Group();
      for (const { geometry, material } of source) {
        const mesh = new T.Mesh(geometry, material);
        mesh.castShadow = mesh.receiveShadow = true;
        prop.add(mesh);
      }
      prop.scale.setScalar(size);
      return prop;
    },
    vegetation(name, points) {
      const source = baked.get(name);
      if (!source || !points.length) return null;
      const group = new T.Group();
      const transform = new T.Object3D();
      for (const { geometry, material } of source) {
        const mesh = new T.InstancedMesh(geometry, material, points.length);
        mesh.castShadow = mesh.receiveShadow = true;
        points.forEach(([x, y, z, size, heading], i) => {
          transform.position.set(x, y, z);
          transform.rotation.y = heading;
          transform.scale.setScalar(size);
          transform.updateMatrix();
          mesh.setMatrixAt(i, transform.matrix);
        });
        group.add(mesh);
      }
      return group;
    },
    actor(name, size, tint, variation = 0) {
      const model = actors.get(name);
      if (!model) return null;
      const actor = cloneSkeleton(model.root);
      const group = new T.Group();
      group.add(actor);
      group.scale.setScalar(size);
      actor.traverse(mesh => {
        if (!mesh.isMesh || !tint || !['Skin', 'Armor'].includes(mesh.material.name)) return;
        mesh.material = mesh.material.clone();
        if (mesh.material.name === 'Armor') {
          mesh.material.color.lerp(new T.Color(tint), name === 'knight' ? .09 : .26);
        }
        mesh.material.color.multiplyScalar(1 + variation * .16);
        mesh.userData.actorTint = true;
      });
      const mixer = new T.AnimationMixer(actor);
      const byName = key => model.clips.find(clip => clip.name.toLowerCase().endsWith(`|${key}`));
      const idle = byName('idle');
      const moving = name === 'horse' ? byName('walk') : byName('walking') ?? byName('run');
      const actions = { idle: idle && mixer.clipAction(idle), move: moving && mixer.clipAction(moving) };
      actions.idle?.play();
      if (actions.idle) actions.idle.time = (variation + 1) * .39;
      return { group, mixer, actions, mode: 'idle', variation };
    },
  };
}
