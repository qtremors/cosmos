import { afterEach, expect, it } from 'vitest';
import { LineBasicNodeMaterial, MeshBasicNodeMaterial } from 'three/webgpu';
import { displayReferred, displayUniforms, setDisplayExposure } from '../core/DisplayReferred';

afterEach(() => setDisplayExposure(1));

it('shares one exposure across every guide and marker', () => {
    for (const material of [new LineBasicNodeMaterial(), new MeshBasicNodeMaterial()]) {
        const inputs = new Set<unknown>();
        displayReferred(material).outputNode!.traverse(node => { inputs.add(node); });
        expect(inputs).toContain(displayUniforms.uInverseExposure);
    }
    setDisplayExposure(900);
    expect(displayUniforms.uInverseExposure.value).toBeCloseTo(1 / 900);
});
