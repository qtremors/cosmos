import { Discard, Fn, If, abs, asin, atan, attribute, cameraProjectionMatrix, cameraViewMatrix, dot, exp, float, max, mix, positionGeometry, pow, smoothstep, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { CubeTextureNode, TextureNode, UniformNode } from 'three/webgpu';
import { snoise, type Float, type Vec3 } from './functions';
import { pixelQuad } from './points';

const square = (x: Float): Float => x.mul(x);

/** Turns with the camera but never comes closer. Depth is unused, which keeps it clear of the adaptive near plane. */
export const directionVertex = Fn(() => {
    const clip = cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(positionGeometry, 0)).xyz, 1)).toVar();
    return vec4(clip.xy, 0, clip.w);
})();

const fbm = (p: Vec3, octaves: number): Float => {
    let sum: Float = float(0), weight = 0.5, at: Vec3 = p;
    for (let octave = 0; octave < octaves; octave++) {
        sum = sum.add(snoise(at).mul(weight));
        at = at.mul(2.03).add(17.3);
        weight *= 0.52;
    }
    return sum;
};

/** Runs once into a cube map. Large-scale brightness is measured; fine structure is procedural. */
export const milkyWay = (brightness: TextureNode, toGalactic: UniformNode<'mat3'>) => Fn(() => {
    const g = toGalactic.mul(positionGeometry.normalize()).toVar();
    const longitude = atan(g.y, g.x), latitude = asin(g.z.clamp(-1, 1)).toVar();
    const warped = g.add(vec3(fbm(g.mul(7), 3), fbm(g.mul(7).add(31), 3), fbm(g.mul(7).add(57), 3)).mul(0.02)).toVar();
    const at = vec2(float(0.5).sub(atan(warped.y, warped.x).div(6.283185307)), asin(warped.normalize().z.clamp(-1, 1)).div(3.14159265).add(0.5));
    // An explicit level avoids a mipmap seam where longitude wraps.
    const light = brightness.sample(at).level(float(0)).r.toVar();

    const plane = exp(square(latitude.div(0.14)).negate()).toVar();
    const bulge = exp(square(longitude.div(0.45)).add(square(latitude.div(0.2))).negate());
    const clouds = fbm(g.mul(9), 7);
    // Dust gathers in thin branching lanes along the plane.
    const lanes = float(1).sub(abs(fbm(g.mul(vec3(6, 6, 13)).add(4), 7)).mul(2.6));
    const dust = smoothstep(0.35, 1, lanes).mul(exp(square(latitude.div(0.09)).negate()));

    light.mulAssign(max(0, clouds.mul(0.9).add(1)));
    const color = mix(vec3(0.66, 0.79, 1), vec3(1, 0.80, 0.58), bulge.mul(1.2).add(plane.mul(0.25)).clamp(0, 1)).toVar();
    color.mulAssign(pow(light, 1.25).mul(0.34));
    color.mulAssign(mix(vec3(1), vec3(0.30, 0.20, 0.14), dust.mul(0.85)));
    // Scattered star-forming regions.
    const nebulae = smoothstep(0.42, 0.75, fbm(g.mul(16).add(90), 4)).mul(plane).mul(smoothstep(0.05, 0.3, light));
    color.addAssign(vec3(0.10, 0.018, 0.035).mul(nebulae));
    // Reach black before the edge of the strip that is drawn.
    color.mulAssign(float(1).sub(smoothstep(0.38, 0.50, abs(latitude))));
    return vec4(color, 1);
})();

export const backdrop = (sky: CubeTextureNode, inverseExposure: Float) => vec4(sky.sample(positionGeometry).rgb.mul(inverseExposure), 1);

/** Stars are drawn as small quads because WebGPU has no points larger than a pixel. */
export const stars = (pixelRatio: Float, inverseExposure: Float) => {
    const magnitude = attribute<'float'>('magnitude', 'float');
    // Compress the enormous real brightness range so that faint stars still register.
    const color = varying(attribute<'vec3'>('starColor', 'vec3').mul(pow(10, magnitude.sub(1).mul(-0.232)).mul(2.2)));
    const corner = varying(positionGeometry.xy);
    return {
        vertex: Fn(() => {
            // Directions only: catalogued stars are too distant for any parallax here.
            const view = cameraViewMatrix.mul(vec4(attribute<'vec3'>('direction', 'vec3').mul(200_000), 0)).xyz;
            const size = smoothstep(3.5, -1.5, magnitude).mul(2.6).add(2.2).mul(pixelRatio);
            return pixelQuad(cameraProjectionMatrix.mul(vec4(view, 1)), size);
        })(),
        fragment: Fn(() => {
            const glow = exp(dot(corner, corner).mul(-3)).sub(0.05).toVar();
            If(glow.lessThanEqual(0), () => { Discard(); });
            return vec4(color.mul(glow).mul(inverseExposure), 1);
        })(),
    };
};
