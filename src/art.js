// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkeleton } from 'three/addons/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const url = path => `${import.meta.env.BASE_URL}${path}`;
const names = ['hamlet', 'manor', 'muster', 'siege-yard', 'stable', 'keep-tower', 'watchtower', 'knight', 'horse', 'birch', 'autumn-birch'];

function dressKnight(root) {
  const head = root.getObjectByName('Head');
  if (!head) return;
  const iron = new T.MeshStandardMaterial({ color: '#767a74', roughness: .63, metalness: .28 });
  const mail = new T.MeshStandardMaterial({ color: '#494940', roughness: .86 });
  const brow = new T.MeshStandardMaterial({ color: '#49382e', roughness: 1 });
  const pupil = new T.MeshStandardMaterial({ color: '#26303a', roughness: .88 });
  const sclera = new T.MeshStandardMaterial({ color: '#ccbfab', roughness: .92 });
  const features = new T.Group();
  function detail(geometry, material, x, y, z) {
    const mesh = new T.Mesh(geometry, material);
    mesh.position.set(x * .01, y * .01, z * .01);
    features.add(mesh);
    return mesh;
  }
  const helmet = detail(new T.SphereGeometry(.0071, 16, 9, 0, Math.PI * 2, 0, Math.PI * .52), iron, 0, .83, -.065);
  helmet.scale.set(.96, .98, 1.04);
  detail(new T.BoxGeometry(.00088, .00328, .001), iron, 0, .675, .623);
  detail(new T.BoxGeometry(.0093, .001, .0009), mail, 0, .827, .578);
  detail(new T.BoxGeometry(.00235, .00030, .00048), brow, 0, .272, .534);
  for (const side of [-1, 1]) {
    detail(new T.SphereGeometry(.00113, 8, 5), sclera, side * .195, .628, .556).scale.set(1.05, .45, .52);
    detail(new T.SphereGeometry(.00057, 8, 5), pupil, side * .172, .628, .614).scale.set(.84, .9, .5);
    detail(new T.BoxGeometry(.0021, .00047, .00062), brow, side * .19, .715, .579).rotation.z = side * -.10;
  }
  for (const { geometry, material } of mergeStatic(features)) head.add(new T.Mesh(geometry, material));
}

function pickMaterial(name, maps) {
  if (/rock|stone/i.test(name)) return maps.sandstone;
  if (/wood|c[e]iling/i.test(name)) return maps.oak;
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

function uvFor(geometry) {
  if (geometry.attributes.uv) return;
  const uv = [];
  const { position, normal } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const x = Math.abs(normal.getX(i)), y = Math.abs(normal.getY(i)), z = Math.abs(normal.getZ(i));
    const first = z >= x || y >= x ? position.getX(i) : position.getZ(i);
    const second = y >= x && y >= z ? position.getZ(i) : position.getY(i);
    uv.push(first * 0.55, second * 0.55);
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
    for (const name of Object.keys(copy.attributes)) {
      if (!['position', 'normal', 'uv'].includes(name)) copy.deleteAttribute(name);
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

export async function loadArt() {
  const textures = new T.TextureLoader();
  const geometry = new GLTFLoader();
  const pack = {};
  const models = new Map();
  await Promise.all([
    ...['meadow', 'trail', 'sandstone', 'oak'].map(async name => {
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
    ...names.map(async name => {
      const model = await geometry.loadAsync(url(`models/${name}.glb`)).catch(() => null);
      if (model) models.set(name, model);
    }),
  ]);

  const baked = new Map();
  const actors = new Map();
  for (const [name, asset] of models) {
    asset.scene.traverse(object => {
      if (!object.isMesh) return;
      const material = object.material.clone();
      const surface = pickMaterial(material.name, pack);
      if (surface) {
        uvFor(object.geometry);
        layerMaterial(material, surface);
        material.color.lerp(new T.Color('#d9c7a4'), 0.7);
      } else {
        material.roughness = name === 'knight' && material.name === 'Armor' ? 0.74 : 0.95;
        material.metalness = name === 'knight' && material.name === 'Armor' ? 0.24 : 0;
      }
      object.material = material;
    });
    if (name === 'horse' || name === 'knight') {
      const root = normalize(asset, true);
      if (name === 'knight') dressKnight(root);
      actors.set(name, { root, clips: asset.animations });
    } else {
      const root = normalize(asset, /birch/.test(name));
      baked.set(name, mergeStatic(root));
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
    actor(name, size, tint) {
      const model = actors.get(name);
      if (!model) return null;
      const actor = cloneSkeleton(model.root);
      const group = new T.Group();
      group.add(actor);
      group.scale.setScalar(size);
      actor.traverse(mesh => {
        if (!mesh.isMesh || !tint || mesh.material.name !== 'Armor') return;
        mesh.material = mesh.material.clone();
        mesh.material.color.lerp(new T.Color(tint), 0.26);
        mesh.userData.actorTint = true;
      });
      const mixer = new T.AnimationMixer(actor);
      const byName = key => model.clips.find(clip => clip.name.toLowerCase().endsWith(`|${key}`));
      const idle = byName('idle');
      const moving = name === 'horse' ? byName('walk') : byName('walking') ?? byName('run');
      const actions = { idle: idle && mixer.clipAction(idle), move: moving && mixer.clipAction(moving) };
      actions.idle?.play();
      return { group, mixer, actions, mode: 'idle' };
    },
  };
}
