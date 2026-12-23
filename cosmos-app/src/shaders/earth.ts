import { Fn, If, abs, cross, dot, exp, float, floor, fract, length, max, mix, positionGeometry, pow, sin, smoothstep, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import type { TextureNode, UniformNode } from 'three/webgpu';
import { fineDetail } from '../core/Detail';
import type { LocalLightUniforms } from '../core/LocalLight';
import { airColumn, hash3, snoise, type Float } from './functions';

export type EarthUniforms = {
    /** Aid that brightens the dark side. */
    uFill: UniformNode<'float'>;
    uTime: UniformNode<'float'>;
    uScaleHeight: UniformNode<'float'>; uGas: UniformNode<'vec3'>;
    uDayTexture: TextureNode; uNightTexture: TextureNode; uCloudTexture: TextureNode;
    /** Red: terrain height. Green: water. */
    uSurfaceTexture: TextureNode;
};

export const earthSurface = ({ uCamera, uSun, uSunlight, uFill, uTime, uScaleHeight, uGas, uDayTexture, uNightTexture, uCloudTexture, uSurfaceTexture }: LocalLightUniforms & EarthUniforms, sunVisible: Float) => Fn(() => {
    const at = uv().toVar();
    const up = varying(positionGeometry.normalize()).normalize().toVar();
    const cosLatitude = max(length(up.xz), 0.02).toVar();
    const east = vec3(up.z, 0, up.x.negate()).div(cosLatitude).toVar(), north = cross(up, east).toVar();
    const view = uCamera.sub(up).normalize().toVar(), sunHeight = dot(up, uSun).toVar();

    const day = uDayTexture.sample(at).rgb.toVar(), cloudMap = uCloudTexture.sample(at).r.toVar();
    const ragged = float(0).toVar();
    // Fine noise sharpens the edges of clouds.
    If(fineDetail.and(cloudMap.greaterThan(0.05)), () => { ragged.assign(snoise(up.mul(90)).mul(0.6).add(snoise(up.mul(230)).mul(0.4))); });
    const cloud = smoothstep(0.12, 0.95, cloudMap.add(ragged.mul(0.16).mul(smoothstep(0.05, 0.4, cloudMap)))).toVar();

    const color = vec3(0).toVar();
    // No light at all reaches the ground beyond twilight.
    If(sunHeight.greaterThan(-0.13), () => {
        const water = smoothstep(0.35, 0.75, uSurfaceTexture.sample(at).g).toVar();
        // Terrain relief, exaggerated so mountain ranges read from orbit.
        const terrain = (x: number, y: number): Float => uSurfaceTexture.sample(at.add(vec2(x / 2048, y / 1024))).r;
        const relief = east.mul(terrain(1, 0).sub(terrain(-1, 0))).div(cosLatitude).add(north.mul(terrain(0, 1).sub(terrain(0, -1))));
        const normal = up.sub(relief.mul(water.oneMinus()).mul(2.4)).normalize();

        // The shadow that clouds cast along the Sun's direction.
        const toSun = vec2(dot(uSun, east).div(cosLatitude.mul(6.2831853)), dot(uSun, north).div(3.14159265)).toVar();
        const towardsSun = uCloudTexture.sample(at.add(toSun.mul(0.010))).r;
        const shadow = smoothstep(0.15, 1, uCloudTexture.sample(at.add(toSun.mul(0.006).div(max(sunHeight, 0.25)))).r).toVar();

        // Sunlight crossing more air near the terminator turns red.
        const irradiance = uSunlight.div(Math.PI).toVar();
        const sunlight = exp(uGas.add(0.03).negate().mul(airColumn(uScaleHeight.reciprocal(), 0, sunHeight))).mul(irradiance).mul(sunVisible).toVar();
        const direct = max(dot(normal, uSun), 0).mul(smoothstep(-0.02, 0.06, sunHeight));
        const skylight = vec3(0.030, 0.050, 0.085).mul(irradiance).mul(smoothstep(-0.12, 0.35, sunHeight)).toVar();

        // The map's oceans are nearly black; deep water scatters some blue back.
        const ground = mix(day, day.mul(0.8).add(vec3(0.001, 0.006, 0.016)), water);
        color.assign(ground.mul(sunlight.mul(direct).mul(shadow.mul(0.72).oneMinus()).add(skylight)));

        // The Sun's reflection, spread by waves, only on open water.
        const halfway = view.add(uSun).normalize().toVar(), facing = max(dot(up, halfway), 0).toVar();
        const alphaSq = pow(ragged.mul(0.03).add(0.33), 4).toVar();
        const spread = alphaSq.div(pow(facing.mul(facing).mul(alphaSq.sub(1)).add(1), 2).mul(Math.PI));
        const fresnel = pow(max(dot(view, halfway), 0).oneMinus(), 5).mul(0.98).add(0.02);
        color.addAssign(sunlight.mul(spread).mul(fresnel).mul(0.6).mul(water).mul(max(sunHeight, 0)).mul(shadow.oneMinus()));

        const cloudLight = cloudMap.sub(towardsSun).mul(0.9).add(0.80).clamp(0.45, 1.1);
        color.assign(mix(color, sunlight.mul(max(sunHeight, 0)).mul(cloudLight).add(skylight.mul(1.6)).mul(0.88), cloud.mul(0.94)));
    });

    const lights = uNightTexture.sample(at).rgb.toVar();
    // The map tints dark land blue; only the lights themselves are warm.
    const city = smoothstep(0.004, 0.09, lights.r.sub(lights.g.mul(0.5)));
    color.addAssign(vec3(1, 0.62, 0.28).mul(city).mul(2.4).mul(smoothstep(-0.16, 0, sunHeight).oneMinus()).mul(cloud.mul(0.85).oneMinus()));
    // Lightning flickers inside thick clouds between the tropics.
    If(fineDetail.and(sunHeight.lessThan(0)).and(cloud.greaterThan(0.3)).and(abs(up.y).lessThan(0.6)), () => {
        const cell = floor(up.mul(17)).toVar(), storm = hash3(cell.add(60)).toVar();
        const beat = uTime.mul(storm.y.mul(0.5).add(0.5)).toVar(), flash = hash3(vec3(floor(beat), storm.z.mul(50), storm.x.mul(90))).toVar();
        If(storm.x.greaterThan(0.72).and(flash.x.greaterThan(0.86)), () => {
            const since = fract(beat).toVar(), centre = cell.add(flash.zyx.mul(0.5).add(0.25)).div(17).normalize();
            const flicker = exp(since.mul(-9)).mul(smoothstep(-0.2, 0.6, sin(since.mul(70))));
            color.addAssign(vec3(0.62, 0.72, 1).mul(exp(length(up.sub(centre)).mul(-85))).mul(flicker).mul(cloud).mul(2.2).mul(smoothstep(0, -0.1, sunHeight)));
        });
    });
    color.addAssign(mix(day, vec3(0.7), cloud).mul(uFill).mul(0.2));
    return vec4(color, 1);
})();
