import type * as THREE from 'three';

/** Shared by every guide, marker and glow whose brightness is a viewing aid rather than reflected light. */
const uniforms = { uInverseExposure: { value: 1 }, uAlphaGamma: { value: 1 } };

/** Call once per frame. Linear blending needs translucency adjusted to look as it does on the canvas. */
export function setDisplayExposure(exposure: number, linearBlending: boolean): void {
    uniforms.uInverseExposure.value = 1 / exposure;
    uniforms.uAlphaGamma.value = linearBlending ? 1.9 : 1;
}

/** Keep an unlit material's appearance steady while automatic exposure compensates for faint sunlight. */
export function displayReferred<T extends THREE.Material>(material: T): T {
    material.onBeforeCompile = shader => {
        Object.assign(shader.uniforms, uniforms);
        shader.fragmentShader = shader.fragmentShader
            .replace('#include <common>', '#include <common>\nuniform float uInverseExposure;\nuniform float uAlphaGamma;')
            .replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb *= uInverseExposure;\ngl_FragColor.a = pow(gl_FragColor.a, uAlphaGamma);\n#include <tonemapping_fragment>');
    };
    material.customProgramCacheKey = () => 'cosmos-display-referred-v1';
    return material;
}

export const displayUniforms = uniforms;
