import * as THREE from 'three';
import { detailUniform } from '../core/Detail';
import { noiseFunctions } from './Noise';

const at = (shader: string, chunk: string, code: string) => shader.replace(`#include <${chunk}>`, `#include <${chunk}>\n${code}`);

/** Append a shader edit, keeping any that are already installed on the material. */
function extend(material: THREE.MeshStandardMaterial, key: string, edit: (shader: THREE.WebGLProgramParametersWithUniforms) => void): void {
    const before = material.onBeforeCompile.bind(material);
    const beforeKey = material.customProgramCacheKey.bind(material);
    material.onBeforeCompile = (shader, renderer) => { before(shader, renderer); edit(shader); };
    material.customProgramCacheKey = () => `${beforeKey()}|${key}`;
}

/** Deep, hazy cloud layers darken towards the visible edge. */
export function addLimbDarkening(material: THREE.MeshStandardMaterial, strength: number): void {
    extend(material, 'limb', shader => {
        shader.uniforms.uLimb = { value: strength };
        shader.fragmentShader = at(shader.fragmentShader, 'common', 'uniform float uLimb;');
        shader.fragmentShader = at(shader.fragmentShader, 'lights_fragment_end', 'reflectedLight.directDiffuse *= pow(clamp(dot(normal, normalize(vViewPosition)), 0.02, 1.0), uLimb);');
    });
}

export interface RingShadowUniforms { uRingSun: { value: THREE.Vector3 }; uRingExtent: { value: THREE.Vector2 }; uRingProfile: { value: THREE.Texture } }

/** The shadow that rings cast onto their planet. Lengths are in the mesh's own units. */
export function addRingShadow(material: THREE.MeshStandardMaterial, uniforms: RingShadowUniforms): void {
    extend(material, 'ring-shadow', shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = at(shader.vertexShader, 'common', 'varying vec3 vRingLocal;');
        shader.vertexShader = at(shader.vertexShader, 'begin_vertex', 'vRingLocal = position;');
        shader.fragmentShader = at(shader.fragmentShader, 'common', `varying vec3 vRingLocal;
uniform vec3 uRingSun; uniform vec2 uRingExtent; uniform sampler2D uRingProfile;
float ringLight() {
    float along = -vRingLocal.y / uRingSun.y;
    if (along <= 0.0) return 1.0;
    float where = (length(vRingLocal.xz + uRingSun.xz * along) - uRingExtent.x) / (uRingExtent.y - uRingExtent.x);
    if (where <= 0.0 || where >= 1.0) return 1.0;
    return pow(1.0 - min(texture2D(uRingProfile, vec2(where, 0.5)).a, 0.985), 1.0 / max(abs(uRingSun.y), 0.05));
}`);
        shader.fragmentShader = at(shader.fragmentShader, 'lights_fragment_end', 'reflectedLight.directDiffuse *= ringLight();\nreflectedLight.directSpecular *= ringLight();');
    });
}

/** A stable number per world, so that no two share the same craters. */
export const groundSeed = (name: string): number => [...name].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 997, 7) / 10;

/**
 * Generic cratered ground for worlds without a global map. It is an illustration of texture
 * and keeps the body's overall colour. Positions are taken in the body's own frame.
 */
export function addCrateredGround(material: THREE.MeshStandardMaterial, radius: number, seed: number, relief = 1): void {
    extend(material, 'craters', shader => {
        shader.uniforms.uGroundRadius = { value: radius };
        shader.uniforms.uGroundSeed = { value: seed };
        shader.uniforms.uDetail = detailUniform;
        shader.uniforms.uGroundRelief = { value: relief };
        shader.vertexShader = at(shader.vertexShader, 'common', 'varying vec3 vGround; uniform float uGroundRadius;');
        shader.vertexShader = at(shader.vertexShader, 'begin_vertex', 'vGround = position / uGroundRadius;');
        shader.fragmentShader = at(shader.fragmentShader, 'common', `varying vec3 vGround;
uniform mat3 normalMatrix; uniform float uGroundSeed; uniform float uGroundRelief; uniform float uDetail;
${noiseFunctions}
vec3 groundHash(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
/** A layer of bowl-shaped craters with raised rims: slope in xyz, height in w. */
vec4 craters(vec3 p, float amount) {
    vec3 cell = floor(p), f = fract(p), side = step(0.5, f) * 2.0 - 1.0; vec4 ground = vec4(0.0);
    // Craters are small enough that only the eight nearest cells can reach this point.
    for (int x = 0; x <= 1; x++) for (int y = 0; y <= 1; y++) for (int z = 0; z <= 1; z++) {
        vec3 offset = vec3(x, y, z) * side, seed = groundHash(cell + offset + 100.0);
        if (seed.x > amount) continue;
        float size = 0.08 + 0.35 * seed.y * seed.y * seed.y;
        vec3 away = f - offset - 0.2 - 0.6 * seed.yzx;
        float range = length(away), d = range / size;
        if (d >= 1.6) continue;
        // A flat floor, a wall and a soft outer slope that reaches zero.
        float wall = smoothstep(0.45, 1.0, d), outside = clamp((1.6 - d) / 0.6, 0.0, 1.0);
        float t = clamp((d - 0.45) / 0.55, 0.0, 1.0);
        float height = d < 1.0 ? mix(-0.22, 0.09, wall) : 0.09 * outside * outside;
        float slope = d < 1.0 ? 0.31 * 6.0 * t * (1.0 - t) / 0.55 : -0.3 * outside;
        float fresh = 0.35 + 0.65 * seed.z;
        ground += fresh * vec4(slope * away / max(range, 1e-4), height * size);
    }
    return ground;
}`);
        shader.fragmentShader = at(shader.fragmentShader, 'color_fragment', `vec3 ground = vGround + uGroundSeed;
// Layers fade out before they shrink below a pixel.
float footprint = length(fwidth(vGround));
vec4 relief = vec4(0.0);
if (uGroundRelief > 0.0) {
    relief = craters(ground * 1.7, 0.55) * vec4(vec3(1.0), 0.59);
    if (footprint < 0.06) relief += craters(ground * 6.5 + 9.0, 0.6) * vec4(vec3(0.8), 0.15) * (1.0 - smoothstep(0.02, 0.06, footprint));
    if (uDetail > 0.5 && footprint < 0.02) relief += craters(ground * 19.0 + 23.0, 0.65) * vec4(vec3(0.6), 0.05) * (1.0 - smoothstep(0.006, 0.02, footprint));
}
diffuseColor.rgb *= clamp(0.92 + 0.20 * snoise(ground * 1.4) + 0.11 * snoise(ground * 4.5) + 0.06 * snoise(ground * 15.0) + 1.2 * uGroundRelief * relief.w, 0.4, 1.35);`);
        shader.fragmentShader = at(shader.fragmentShader, 'normal_fragment_maps', `{
    // Tilt the surface by its slope, measured in the body's own frame.
    vec3 upward = normalize(vGround);
    vec3 slope = relief.xyz - upward * dot(relief.xyz, upward);
    normal = normalize(normal - normalMatrix * slope * 0.75 * uGroundRelief);
}`);
    });
}
