import * as THREE from 'three';
import { texture as textureNode, uniform } from 'three/tsl';
import { localLightUniforms, updateLocalLight } from '../../core/LocalLight';
import { kmToUnits } from '../../core/PhysicalScale';
import { CustomMaterial } from '../../materials/CustomMaterial';
import { planetRings } from '../../shaders/rings';

export interface RingBand { fromKm: number; toKm: number; opacity: number }

export interface RingSystem {
    /** Radii covered by the profile, from its first to its last texel. */
    innerKm: number;
    outerKm: number;
    /** Colour, with opacity seen face-on in alpha, from the inner to the outer edge. */
    profile: THREE.Texture;
    /** 0 for icy boulders, 1 for fine dust that is brightest when backlit. */
    forward?: number;
    /** Replaces the profile's hue while keeping its brightness. */
    tint?: THREE.Color;
}

const PROFILE_SIZE = 2048;

/** A ring profile made from measured band positions. Ringlets thinner than a texel are widened to one. */
export function bandProfile(innerKm: number, outerKm: number, color: THREE.Color, bands: RingBand[]): THREE.DataTexture {
    const data = new Uint8Array(PROFILE_SIZE * 4);
    const srgb = color.clone().convertLinearToSRGB();
    const texelKm = (outerKm - innerKm) / PROFILE_SIZE;
    for (let index = 0; index < PROFILE_SIZE; index++) {
        const from = innerKm + index * texelKm;
        const opacity = bands.reduce((most, band) => band.fromKm < from + texelKm && band.toKm > from ? Math.max(most, band.opacity) : most, 0);
        data.set([srgb.r * 255, srgb.g * 255, srgb.b * 255, opacity * 255], index * 4);
    }
    const texture = new THREE.DataTexture(data, PROFILE_SIZE, 1);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.magFilter = THREE.LinearFilter;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.generateMipmaps = true;
    texture.needsUpdate = true;
    return texture;
}

/** Sunlit rings in a planet's equatorial plane, shadowed by the planet itself. */
export class PlanetRings extends THREE.Mesh<THREE.RingGeometry, CustomMaterial> {
    constructor(radius: number, flattening: number, rings: RingSystem) {
        const inner = kmToUnits(rings.innerKm), outer = kmToUnits(rings.outerKm);
        const light = localLightUniforms();
        // The straight edges of the mesh cut inside a circle; the shader trims the overlap.
        const geometry = new THREE.RingGeometry(inner * 0.99, outer * 1.002, 192, 1);
        geometry.rotateX(-Math.PI / 2);
        const uniforms = {
            ...light, uRadius: uniform(radius), uFlattening: uniform(flattening), uForward: uniform(rings.forward ?? 0),
            uExtent: uniform(new THREE.Vector2(inner / radius, outer / radius)), uProfile: textureNode(rings.profile),
            uTint: uniform(rings.tint ? new THREE.Vector4(rings.tint.r, rings.tint.g, rings.tint.b, 1) : new THREE.Vector4()),
        };
        super(geometry, new CustomMaterial(uniforms, { fragment: planetRings(uniforms) }, {
            side: THREE.DoubleSide, transparent: true, depthWrite: false,
            blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        }));
        this.onBeforeRender = (_renderer, _scene, camera) => updateLocalLight(light, this, camera, radius);
    }
}
