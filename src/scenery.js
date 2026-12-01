// SPDX-License-Identifier: Apache-2.0
import * as T from 'three';

const skySample = `
  vec3 skyColor(vec3 direction) {
    vec3 ray = normalize(direction);
    vec3 mist = vec3(.55, .60, .61);
    vec3 clear = vec3(.23, .36, .48);
    float height = clamp(ray.y, 0., 1.);
    vec3 sky = mix(mist, clear, smoothstep(-.04, .95, ray.y));
#ifdef VALLEY_SKY
    float longitude = fract(atan(ray.z, ray.x) * .15915494 + .52);
    float latitude = .08 + asin(height) * .535;
    vec3 clouds = textureLod(valleySky, vec2(longitude, latitude), 1.3).rgb;
    float edge = min(longitude, 1.-longitude);
    if (edge < .10) {
      vec3 wrapped = textureLod(valleySky, vec2(1.-longitude, latitude), 1.3).rgb;
      clouds = mix(clouds, wrapped, .5 * (1.-smoothstep(0.,.10,edge)));
    }
    sky = mix(sky, mix(clouds*.91, clouds, height), smoothstep(-.035, .15, ray.y));
#endif
    return sky;
  }
`;

export function distantValley(scene, config, texture) {
  const sky = new T.Mesh(new T.SphereGeometry(216, 28, 18), new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false,
    defines: texture ? { VALLEY_SKY: 1 } : {},
    uniforms: { valleySky: { value: texture } },
    vertexShader: `varying vec3 skyRay;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.);
        skyRay = world.xyz - cameraPosition;
        gl_Position = projectionMatrix * viewMatrix * world;
      }`,
    fragmentShader: `varying vec3 skyRay;
      uniform sampler2D valleySky;
      ${skySample}
      void main() {
        gl_FragColor = vec4(skyColor(skyRay), 1.);
        #include <colorspace_fragment>
      }`,
  }));
  sky.position.set(config.width / 2, 0, config.depth / 2);
  sky.renderOrder = 10;
  scene.add(sky);

  const terrain = new T.PlaneGeometry(394, 390, 68, 70);
  terrain.rotateX(-Math.PI / 2);
  terrain.translate(config.width / 2, 0, config.depth / 2);
  const positions = terrain.attributes.position;
  const woods = new T.Color('#626848');
  const fields = new T.Color('#93916c');
  const shade = new T.Color();
  const colors = [];
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i) - config.width / 2;
    const z = positions.getZ(i) - config.depth / 2;
    const distance = Math.hypot(x, z);
    const outskirts = T.MathUtils.smoothstep(distance, 70, 146);
    const folds = 3 * Math.cos(z * .073 - x * .078) + 1.6 * Math.sin(z * .18 + x * .13);
    const heights = Math.sin(x * .041 + z * .025) * 6.8 + folds + 8.3;
    positions.setY(i, -4.4 + outskirts * heights);
    shade.copy(woods).lerp(fields, T.MathUtils.smoothstep(Math.sin(x * .06 + z * .008) + Math.cos(z * .05) * .36, -.64, .53));
    colors.push(shade.r, shade.g, shade.b);
  }
  terrain.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  terrain.computeVertexNormals();
  scene.add(new T.Mesh(terrain, new T.MeshStandardMaterial({ color: '#b6b7a5', roughness: 1, vertexColors: true })));
}

export function riverSurface(config, fogMask, texture, time) {
  const material = new T.ShaderMaterial({
    defines: texture ? { VALLEY_SKY: 1 } : {},
    uniforms: {
      time, valleySky: { value: texture }, visibilityMask: { value: fogMask },
      fieldSize: { value: new T.Vector2(config.width, config.depth) },
    },
    vertexShader: `varying vec3 worldPosition;
      varying vec2 riverUv;
      void main() {
        worldPosition = (modelMatrix * vec4(position, 1.)).xyz;
        riverUv = uv;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPosition, 1.);
      }`,
    fragmentShader: `uniform float time;
      uniform sampler2D valleySky, visibilityMask;
      uniform vec2 fieldSize;
      varying vec3 worldPosition;
      varying vec2 riverUv;
      ${skySample}
      void main() {
        vec2 water = worldPosition.xz;
        vec3 eye = normalize(cameraPosition - worldPosition);
        float phase = water.y * 3.5 + water.x * 6.7 - time * 1.95;
        float small = water.y * 10.3 - water.x * 13.1 + time * 2.5;
        float swells = water.y * .93 + water.x * 2.9 - time * 1.5;
        vec3 normal = normalize(vec3(
          .035*cos(phase) + .017*cos(small) + .048*cos(swells),
          1.,
          .03*sin(phase) + .016*sin(small) + .05*cos(swells)));
        float shore = min(riverUv.x, 1.-riverUv.x);
        float depth = smoothstep(.02, .32, shore + sin(water.y*.39)*.021);
        float fresnel = pow(clamp(1.-dot(normal,eye),0.,1.), 4.);
        float current = .5+.5*sin(water.y*.18 + sin(water.x*1.84)*1.2 - time*.3);
        vec3 bed = mix(vec3(.125,.139,.083), vec3(.038,.072,.068), depth);
        bed *= .93 + current*.16;
        vec3 reflected = skyColor(reflect(-eye, normal));
        vec3 glint = normalize(vec3(-.48,.54,.39));
        float sparkle = pow(max(0., dot(normal, normalize(glint+eye))), 140.);
        vec3 color = mix(bed, reflected, .13 + fresnel*.49) + vec3(.15,.13,.087)*sparkle;
        vec2 visibility = vec2(water.x/fieldSize.x, 1.-water.y/fieldSize.y);
        float shroud = texture2D(visibilityMask,visibility).a*.24;
        float haze = 1. - exp(-length(cameraPosition-worldPosition)*.0025);
        color = mix(color*(1.-shroud),vec3(.47,.52,.53),haze*.56);
        gl_FragColor = vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const river = new T.Mesh(new T.PlaneGeometry(config.riverRight - config.riverLeft + 1.7, config.depth + 86), material);
  river.rotation.x = -Math.PI / 2;
  river.position.set((config.riverLeft + config.riverRight) / 2, -.13, config.depth / 2);
  return river;
}

export function meadowTufts(scene, config, heightAt, trailAt, random, time, count) {
  const position = [];
  const colors = [];
  // Crossed tapered blades with dark bases. Opaque geometry avoids sorting
  // artifacts when the same camera moves between the valley and ground level.
  for (let i = 0; i < 5; i++) {
    const turn = i * 2.4;
    const width = .018 + random() * .021;
    const x = Math.sin(turn) * (i ? .13 : 0);
    const z = Math.cos(turn) * (i ? .13 : 0);
    const dx = Math.cos(turn) * width;
    const dz = Math.sin(turn) * width;
    const height = .16 + random() * .19;
    position.push(x-dx,0,z-dz, x+dx,0,z+dz, x+dx*.35,height*.60,z+dz*.35,
      x-dx,0,z-dz, x+dx*.35,height*.60,z+dz*.35, x-dx*.43,height*.62,z-dz*.43,
      x-dx*.43,height*.62,z-dz*.43, x+dx*.35,height*.60,z+dz*.35, x*1.72,height,z*1.72);
    for (const shade of [.52,.55,.83,.52,.83,.80,.80,.83,1]) colors.push(shade, shade, shade*.87);
  }
  const tuft = new T.BufferGeometry();
  tuft.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  tuft.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  const stems = new T.MeshBasicMaterial({ color: '#c7c9b4', side: T.DoubleSide, vertexColors: true });
  stems.onBeforeCompile = shader => {
    shader.uniforms.windTime = time;
    shader.vertexShader = 'uniform float windTime;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
        vec3 place = instanceMatrix[3].xyz;
        float breeze = sin(place.x*.37+place.z*.19+windTime*1.3);
        float fade = 1.-smoothstep(25., 64., distance(cameraPosition,place));
        transformed.x += breeze * position.y * position.y * 1.3;
        transformed *= max(.003,fade);`);
  };
  const field = new T.InstancedMesh(tuft, stems, count);
  const at = new T.Object3D();
  const dark = new T.Color('#89955e');
  const light = new T.Color('#c6b982');
  const shade = new T.Color();
  let accepted = 0;
  for (let i = 0; i < count * 4 && accepted < count; i++) {
    const x = config.width * random(), z = config.depth * random();
    if (x > config.riverLeft - 1.4 && x < config.riverRight + 1.4 || trailAt(x, z, config) > .36) continue;
    const swath = .56 + .27 * Math.sin(x*.39 + Math.sin(z*.18)*2) + .12 * Math.sin(z*.43);
    if (random() > swath) continue;
    at.position.set(x, heightAt(x, z, config) + .014, z);
    at.rotation.y = random() * Math.PI * 2;
    const scale = .42 + random() ** 2 * .8;
    at.scale.set(scale * (1.1 + random()*.7), scale, scale * 1.4);
    at.updateMatrix();
    field.setMatrixAt(accepted, at.matrix);
    field.setColorAt(accepted++, shade.copy(dark).lerp(light, random() ** 2));
  }
  field.count = accepted;
  scene.add(field);
}
