import * as THREE from 'three';
import { expect, it } from 'vitest';
import { displayReferred, displayUniforms, setDisplayExposure } from '../core/DisplayReferred';

it('patches the built-in unlit shaders and shares one exposure across them', () => {
    for (const [material, name] of [[new THREE.LineBasicMaterial(), 'basic'], [new THREE.MeshBasicMaterial(), 'basic'], [new THREE.PointsMaterial(), 'points']] as const) {
        const shader = { uniforms: {} as Record<string, THREE.IUniform>, vertexShader: '', fragmentShader: THREE.ShaderLib[name].fragmentShader };
        displayReferred(material).onBeforeCompile(shader as THREE.WebGLProgramParametersWithUniforms, null!);
        expect(shader.fragmentShader).toContain('uniform float uInverseExposure;');
        expect(shader.fragmentShader.indexOf('gl_FragColor.rgb *= uInverseExposure;')).toBeLessThan(shader.fragmentShader.indexOf('#include <tonemapping_fragment>'));
        expect(shader.uniforms.uInverseExposure).toBe(displayUniforms.uInverseExposure);
    }
    setDisplayExposure(900, true);
    expect(displayUniforms.uInverseExposure.value).toBeCloseTo(1 / 900);
    setDisplayExposure(1, false);
    expect(displayUniforms).toEqual({ uInverseExposure: { value: 1 }, uAlphaGamma: { value: 1 } });
});
