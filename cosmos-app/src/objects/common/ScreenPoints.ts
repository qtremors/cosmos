import * as THREE from 'three';
import { Fn, attribute, cameraProjectionMatrix, materialOpacity, modelViewMatrix, uniform, uv, vec4 } from 'three/tsl';
import type { TextureNode } from 'three/webgpu';
import { displayAlpha, displayUniforms } from '../../core/DisplayReferred';
import { CustomMaterial } from '../../materials/CustomMaterial';
import { pixelQuad } from '../../shaders/points';

/** One square, repeated for every instance. WebGPU has no points larger than a pixel, so dots are drawn with these. */
export function squareGeometry(): THREE.InstancedBufferGeometry {
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    return geometry;
}

export interface PointOptions { color: number; size: number; opacity?: number; picture?: TextureNode; blending?: THREE.Blending }

/** Markers that keep their size on screen, whatever their distance. */
export class ScreenPoints extends THREE.Mesh<THREE.InstancedBufferGeometry, CustomMaterial> {
    readonly centres: THREE.InstancedBufferAttribute;

    constructor(count: number, { color, size, opacity = 1, picture, blending = THREE.NormalBlending }: PointOptions) {
        const geometry = squareGeometry(), centres = new THREE.InstancedBufferAttribute(new Float32Array(count * 3), 3);
        geometry.setAttribute('centre', centres);
        geometry.instanceCount = count;
        const uniforms = { uColor: uniform(new THREE.Color(color)), uSize: uniform(size), uInverseExposure: displayUniforms.uInverseExposure, ...(picture && { uPicture: picture }) };
        super(geometry, new CustomMaterial(uniforms, {
            vertex: Fn(() => pixelQuad(cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(attribute<'vec3'>('centre', 'vec3'), 1))), uniforms.uSize))(),
            fragment: Fn(() => {
                const shown = picture ? picture.sample(uv()) : vec4(1);
                return vec4(shown.rgb.mul(uniforms.uColor).mul(uniforms.uInverseExposure), displayAlpha(shown.a.mul(materialOpacity)));
            })(),
        }, { transparent: true, opacity, blending, depthWrite: false }));
        this.centres = centres;
        this.frustumCulled = false;
    }
}
