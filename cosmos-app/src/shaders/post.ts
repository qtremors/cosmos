import { Fn, If, acesFilmicToneMapping, dot, float, fract, max, min, sRGBTransferOETF, screenCoordinate, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { TextureNode, UniformNode } from 'three/webgpu';
import type { Float, Vec3 } from './functions';

type Texel = UniformNode<'vec2'>;

/** Keep only light brighter than the display can show. Exposure comes first so that "bright" means bright in the final picture. */
const isolateBright = Fn(([light, exposure]: [Vec3, Float]) => {
    const c = min(light.mul(exposure), 40).toVar();
    const peak = max(c.r, max(c.g, c.b)).toVar();
    const soft = peak.sub(0.6).clamp(0, 0.8).toVar();
    c.mulAssign(max(peak.sub(1), soft.mul(soft).div(1.6)).div(max(peak, 1e-4)));
    // Damp isolated bright pixels, which would otherwise flicker as they move.
    return c.div(peak.mul(0.25).add(1));
}).setLayout({ name: 'isolateBright', type: 'vec3', inputs: [{ name: 'light', type: 'vec3' }, { name: 'exposure', type: 'float' }] });

/** 13-tap downsample. The first pass is given the exposure, and also isolates bright light. */
export const downsample = (source: TextureNode, texel: Texel, exposure?: Float) => Fn(() => {
    const at = uv();
    const fetch = (x: number, y: number): Vec3 => {
        const light = max(source.sample(at.add(vec2(x, y).mul(texel))).rgb, vec3(0));
        return exposure ? isolateBright(light, exposure) : light;
    };
    const sum = (offsets: [number, number][]) => offsets.map(([x, y]) => fetch(x, y)).reduce((total, light) => total.add(light));
    const inner = sum([[-1, -1], [1, -1], [-1, 1], [1, 1]]).add(fetch(0, 0)).mul(0.125);
    const edges = sum([[-2, 0], [2, 0], [0, -2], [0, 2]]).mul(0.0625);
    const corners = sum([[-2, -2], [2, -2], [-2, 2], [2, 2]]).mul(0.03125);
    return vec4(inner.add(edges).add(corners), 1);
})();

/** 9-tap tent filter, added onto the next larger level. */
export const upsample = (source: TextureNode, texel: Texel) => Fn(() => {
    const at = uv(), sum = vec3(0).toVar();
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) {
        sum.addAssign(source.sample(at.add(vec2(x, y).mul(texel))).rgb.mul((x ? 1 : 2) * (y ? 1 : 2) / 16));
    }
    return vec4(sum, 1);
})();

/** Scene and bloom to the display's colours. The overlay is already display-referred. */
export const composite = (scene: TextureNode, exposure: Float, bloom: { light: TextureNode; strength: Float }, overlay: { picture: TextureNode; shown: UniformNode<'bool'> }) => Fn(() => {
    const at = uv();
    // Bloom is already exposed, so it joins after the scene's own exposure.
    const light = scene.sample(at).rgb.mul(exposure).add(bloom.light.sample(at).rgb.mul(bloom.strength));
    const color = (sRGBTransferOETF(acesFilmicToneMapping(light, float(1))) as Vec3).toVar();
    // Half a step of noise hides banding in dark gradients.
    const noise = fract(fract(dot(screenCoordinate.xy, vec2(0.06711056, 0.00583715))).mul(52.9829189));
    color.addAssign(noise.sub(0.5).div(255));
    If(overlay.shown, () => {
        const front = overlay.picture.sample(at).toVar();
        // Colours are premultiplied by coverage; encode them without it.
        const encoded = sRGBTransferOETF(front.rgb.div(max(front.a, 1e-4)).clamp(0, 1)) as Vec3;
        color.assign(color.mul(front.a.oneMinus()).add(encoded.mul(front.a)));
    });
    return vec4(color, 1);
})();
