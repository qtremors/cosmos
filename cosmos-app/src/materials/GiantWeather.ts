import * as THREE from 'three';
import { Fn, If, abs, atan, cos, dot, exp, float, fract, fwidth, length, mix, positionGeometry, sin, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';
import { fineDetail } from '../core/Detail';
import { LUMINANCE, snoise, type Float, type Vec2, type Vec3 } from '../shaders/functions';
import type { SunlitMaterial } from './SunlitMaterial';

/** A storm that turns in place, by its position and half its size on the map. */
interface Storm { at: readonly [number, number]; size: readonly [number, number]; turn: number }

export interface Weather {
    /** Eastward drift at a latitude in radians: radians per second, far faster than the real winds so that it can be seen. */
    wind: (latitude: Float) => Float;
    storm?: Storm;
    /** Contrast of the fine streaks that appear up close. */
    streaks: number;
    /** Changes the map's colour. `place` lies on a sphere of radius 1 and drifts with the wind. */
    paint?: (color: Vec3, place: Vec3, drifting: Vec3, footprint: Float) => Vec3;
}

/** Seconds before the clouds' drift starts afresh. Two copies half a period apart hide the return. */
const PERIOD = 80;

const degrees = (value: number): number => value * Math.PI / 180;
/** A stream centred on one latitude. */
const jet = (latitude: Float, at: number, width: number): Float => exp(latitude.sub(degrees(at)).div(degrees(width)).pow(2).negate());

/** Around the axis, by an angle towards the east. */
const eastward = (place: Vec3, angle: Float): Vec3 => {
    const c = cos(angle), s = sin(angle);
    return vec3(place.x.mul(c).add(place.z.mul(s)), place.y, place.z.mul(c).sub(place.x.mul(s)));
};

const hexagon: Weather['paint'] = (color, place) => {
    // Saturn's six-sided jet stream, 78 degrees north.
    const around = atan(place.z, place.x), side = fract(around.div(Math.PI / 3)).sub(0.5).mul(Math.PI / 3);
    const from = length(place.xz).mul(cos(side)).div(Math.cos(degrees(77.2)) * Math.cos(Math.PI / 6) * 1.06).toVar();
    const north = smoothstep(0.9, 0.93, place.y).toVar();
    const inside = smoothstep(1.02, 0.94, from), stream = exp(from.sub(1).mul(16).pow(2).negate());
    const rings = sin(from.mul(34)).mul(0.035).add(1);
    const polar = mix(color, color.mul(vec3(0.80, 0.84, 0.86)), inside).mul(rings).mul(stream.mul(-0.24).add(1)).mul(smoothstep(0.16, 0.05, from).mul(-0.45).add(1));
    return mix(color, polar, north);
};

/** Bright methane ice high above the haze, drawn out along the wind. */
const cirrus = (drifting: Vec3, latitude: Float, at: number, width: number, seed: number, amount: number): Float => {
    const streak = snoise(vec3(drifting.x.mul(2.6), drifting.y.mul(15), drifting.z.mul(2.6)).add(seed)).mul(0.62).add(snoise(vec3(drifting.x.mul(8), drifting.y.mul(42), drifting.z.mul(8)).add(seed)).mul(0.3)).add(snoise(vec3(drifting.x.mul(26), drifting.y.mul(95), drifting.z.mul(26)).add(seed)).mul(0.16));
    return smoothstep(float(1 - amount), float(1.6 - amount), streak).mul(jet(latitude, at, width));
};

export const WEATHER = {
    JUPITER: {
        // Fast eastward at the equator, then by turns west and east towards the poles.
        wind: latitude => jet(latitude, 0, 8).mul(0.0011).add(jet(latitude, 24, 3).mul(0.0014)).sub(jet(latitude, 17, 3).mul(0.0007)).sub(jet(latitude, -19, 3.5).mul(0.0008)).add(jet(latitude, -28, 4).mul(0.0007)),
        storm: { at: [0.3665, 0.389], size: [0.033, 0.036], turn: 0.016 }, streaks: 1,
    },
    SATURN: { wind: latitude => jet(latitude, 0, 20).mul(0.0015).add(jet(latitude, 47, 5).mul(0.0006)).add(jet(latitude, -47, 5).mul(0.0006)), streaks: 0.42, paint: hexagon },
    URANUS: {
        wind: latitude => jet(latitude, 0, 18).mul(-0.0006).add(jet(latitude, 55, 18).mul(0.0009)).add(jet(latitude, -55, 18).mul(0.0009)), streaks: 0.12,
        paint: (color, place, drifting) => {
            const latitude = place.y.asin().toVar();
            // A pale hood lies over the pole that has turned towards the Sun, with a brighter edge.
            const hood = smoothstep(degrees(38), degrees(52), latitude).mul(0.20).add(jet(latitude, 45, 4).mul(0.10));
            const bands = sin(latitude.mul(15)).mul(0.025).add(1);
            const lit = mix(color.mul(vec3(0.83, 0.95, 0.99)).mul(bands), vec3(0.72, 0.86, 0.88), hood);
            return mix(lit, vec3(0.92, 0.96, 0.96), cirrus(drifting, latitude, 32, 7, 3, 0.3).mul(0.55));
        },
    },
    NEPTUNE: {
        wind: latitude => jet(latitude, 0, 28).mul(-0.0016).add(jet(latitude, -70, 12).mul(0.0012)).add(jet(latitude, 70, 12).mul(0.0012)), streaks: 0.22,
        paint: (color, place, drifting) => {
            const latitude = place.y.asin().toVar();
            // Voyager's pictures were stretched to a deep blue. Its true colour is nearly that of Uranus.
            const tone = smoothstep(0.02, 0.32, dot(color, LUMINANCE)).toVar();
            const bands = sin(latitude.mul(11).add(0.6)).mul(0.035).add(1);
            const sea = mix(vec3(0.17, 0.37, 0.58), vec3(0.30, 0.55, 0.72), tone).mul(bands).toVar();
            // A dark spot like the one that Voyager 2 saw, with white clouds pushed up along its southern edge.
            const spot = eastward(drifting, float(0.7)).toVar(), east = atan(spot.z.negate(), spot.x).div(0.30).toVar(), north = latitude.add(degrees(20)).div(0.13).toVar();
            const inside = east.mul(east).add(north.mul(north)).toVar();
            sea.assign(mix(sea, vec3(0.085, 0.20, 0.38), smoothstep(1.25, 0.35, inside).mul(0.75)));
            const companion = exp(north.add(1.15).add(east.mul(east).mul(-0.35)).mul(3.6).pow(2).negate()).mul(smoothstep(1.2, 0.2, abs(east))).mul(snoise(drifting.mul(vec3(14, 40, 14))).mul(0.45).add(0.65));
            const clouds = cirrus(drifting, latitude, -42, 9, 5, 0.62).add(cirrus(drifting, latitude, 27, 7, 11, 0.55)).add(cirrus(drifting, latitude, -70, 5, 17, 0.4)).add(companion.max(0)).clamp(0, 1);
            return mix(sea, vec3(0.88, 0.93, 0.96), clouds.mul(0.8));
        },
    },
} satisfies Record<string, Weather>;

/** Clouds that drift along their own latitudes. Returns the clock that moves them, in seconds. */
export function addWeather(material: SunlitMaterial, { wind, storm, streaks, paint }: Weather): UniformNode<'float'> {
    const picture = material.map!, time = uniform(0);
    picture.wrapS = THREE.RepeatWrapping;
    material.map = null;
    const map = texture(picture);
    material.colorNode = Fn(() => {
        const at = uv().toVar(), place = positionGeometry.normalize().toVar(), latitude = at.y.sub(0.5).mul(Math.PI).toVar();
        const footprint = length(fwidth(place)).toVar(), speed = wind(latitude).toVar();
        const offset = storm && at.sub(vec2(...storm.at)).div(vec2(...storm.size)).toVar();
        // The stream flows around a storm rather than through it.
        if (offset) speed.mulAssign(smoothstep(0.7, 1.7, length(offset)));
        const color = vec3(0).toVar();
        for (const start of [0, 0.5]) {
            const phase = fract(time.div(PERIOD).add(start)).toVar(), since = phase.sub(0.5).mul(PERIOD).toVar(), share = abs(phase.mul(2).sub(1)).oneMinus();
            const angle = speed.mul(since).toVar(), drifting = eastward(place, angle.negate()).toVar();
            let where: Vec2 = at.sub(vec2(angle.div(Math.PI * 2), 0));
            if (offset && storm) {
                const turn = since.mul(storm.turn).mul(smoothstep(1.15, 0.25, length(offset))), c = cos(turn), s = sin(turn);
                where = where.add(vec2(offset.x.mul(c).sub(offset.y.mul(s)), offset.x.mul(s).add(offset.y.mul(c))).sub(offset).mul(vec2(...storm.size)));
            }
            const shade = float(1).toVar(), bent = vec2(0).toVar();
            // Eddies and streaks too fine for the map.
            If(fineDetail.and(footprint.lessThan(0.006)), () => {
                const near = smoothstep(0.006, 0.002, footprint).toVar(), eddy = snoise(drifting.mul(vec3(17, 46, 17)).add(vec3(0, time.mul(0.01), 0))).toVar();
                bent.assign(vec2(eddy, snoise(drifting.mul(vec3(23, 60, 23)).add(31)).mul(0.6)).mul(near).mul(0.0011 * streaks));
                const streak = snoise(vec3(drifting.x.mul(34), drifting.y.mul(210).add(eddy.mul(1.6)), drifting.z.mul(34))).toVar();
                const finer = snoise(vec3(drifting.x.mul(105), drifting.y.mul(520).add(eddy.mul(2.5)), drifting.z.mul(105))).mul(smoothstep(0.002, 0.0007, footprint));
                shade.addAssign(streak.mul(0.09).add(finer.mul(0.07)).mul(near).mul(streaks));
            });
            // The slope of the plain coordinates picks the right level of detail across the seam as well.
            const seen = map.sample(where.add(bent)).rgb.toVar();
            color.addAssign((paint ? paint(seen, place, drifting, footprint) : seen).mul(shade).mul(share));
        }
        return color;
    })();
    return time;
}
