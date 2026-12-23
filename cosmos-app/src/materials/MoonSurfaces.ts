import { Fn, If, Loop, abs, acos, dot, float, floor, fract, length, max, mix, sin, smoothstep, step, vec2, vec3 } from 'three/tsl';
import { hash3, snoise, type Float, type Vec2, type Vec3 } from '../shaders/functions';
import type { Ground } from './PlanetSurface';

/*
 * What spacecraft found on worlds that have no map here: where the bright and dark ground lies, and the marks
 * each world is known for. Shapes are drawn by hand from published descriptions and are not measurements.
 *
 * Moons keep one face towards their planet: +x looks at it, +y is north, and +z leads along the orbit.
 */

type Paint = NonNullable<Ground['paint']>;
type Place = readonly [number, number, number];

const at = ([x, y, z]: Place): Vec3 => { const size = Math.hypot(x, y, z); return vec3(x / size, y / size, z / size); };
/** Angle between two places, in radians. */
const angleFrom = (place: Vec3, from: Place): Float => acos(dot(place, at(from)).clamp(-1, 1));
/** 1 on a line and 0 beside it, never thinner than a pixel but fainter instead. */
const stroke = (distance: Float, width: Float, footprint: Float): Float => {
    const drawn = max(width, footprint);
    return smoothstep(0, drawn, abs(distance)).oneMinus().mul(width.div(drawn));
};

/** Noise with detail at every size, for coastlines and stains instead of blobs. */
const rough = Fn(([p]: [Vec3]) => snoise(p).add(snoise(p.mul(2.13).add(7)).mul(0.5)).add(snoise(p.mul(4.7).add(3)).mul(0.27)).add(snoise(p.mul(10.3).add(11)).mul(0.15)))
    .setLayout({ name: 'rough', type: 'float', inputs: [{ name: 'p', type: 'vec3' }] }) as (p: Vec3) => Float;

/** Long cracks that follow great circles and fade in and out along the way. */
const cracks = Fn(([place, seed, count, width, footprint]: [Vec3, Float, Float, Float, Float]) => {
    const bent = place.add(vec3(snoise(place.mul(2.2)), snoise(place.mul(2.2).add(19)), snoise(place.mul(2.2).add(41))).mul(0.055)).toVar();
    const most = float(0).toVar();
    Loop(20, ({ i }) => {
        const random = hash3(vec3(float(i).add(seed), seed.mul(3.7), float(i).mul(1.9))).toVar();
        If(float(i).lessThan(count), () => {
            const across = random.mul(2).sub(1).normalize();
            const distance = dot(bent, across).sub(random.y.sub(0.5).mul(0.9)).toVar();
            const along = snoise(place.mul(1.5).add(random.mul(30)));
            most.assign(max(most, stroke(distance, width.mul(random.z.add(0.5)), footprint).mul(smoothstep(-0.25, 0.25, along))));
        });
    });
    return most;
}).setLayout({ name: 'cracks', type: 'float', inputs: ['place', 'seed', 'count', 'width', 'footprint'].map(name => ({ name, type: name === 'place' ? 'vec3' : 'float' })) });

/** Distance to the nearest of many scattered spots, in spot sizes, and a random number that belongs to it. */
const spots = Fn(([p, amount]: [Vec3, Float]) => {
    const cell = floor(p).toVar(), f = fract(p).toVar(), side = step(0.5, f).mul(2).sub(1).toVar(), nearest = vec2(9, 0).toVar();
    Loop(8, ({ i }) => {
        const offset = vec3(float(i.mod(2)), float(i.div(2).mod(2)), float(i.div(4))).mul(side).toVar();
        const seed = hash3(cell.add(offset).add(57)).toVar();
        const size = seed.y.mul(seed.y).mul(0.34).add(0.1);
        const distance = length(f.sub(offset).sub(0.2).sub(seed.zxy.mul(0.6))).div(size).toVar();
        If(seed.x.lessThan(amount).and(distance.lessThan(nearest.x)), () => { nearest.assign(vec2(distance, seed.z)); });
    });
    return nearest;
}).setLayout({ name: 'spots', type: 'vec2', inputs: [{ name: 'p', type: 'vec3' }, { name: 'amount', type: 'float' }] }) as (p: Vec3, amount: Float | number) => Vec2;

/** Fresh craters: a bright centre in a splash of rays. */
const splashes = (place: Vec3, scale: number, amount: number): Float => {
    const spot = spots(place.mul(scale), amount).toVar();
    const rays = snoise(place.mul(scale * 7)).mul(0.35).add(0.65);
    return smoothstep(0.55, 0.2, spot.x).add(smoothstep(1.7, 0.3, spot.x).mul(rays).mul(0.45)).clamp(0, 1);
};

/** Ridges side by side, like a ploughed field, in patches that each run their own way. */
const grooves = (place: Vec3, scale: number, pitch: number, footprint: Float): Float => {
    const uneven = snoise(place.mul(scale * 1.7)).toVar();
    const patch = hash3(floor(place.mul(scale).add(uneven.mul(0.45)))).toVar(), way = patch.mul(2).sub(1).normalize();
    const ridges = sin(dot(place, way).add(uneven.mul(0.02)).mul(patch.x.mul(0.8).add(0.6)).mul(pitch));
    // Too fine to draw from afar, where only their average remains.
    return ridges.mul(smoothstep(1.6, 0.5, footprint.mul(pitch))).mul(patch.z).mul(0.5).add(0.5);
};

const io: Paint = (place, _color, footprint) => {
    const broad = rough(place.mul(1.7).add(5)).toVar(), fine = rough(place.mul(6).add(11)).toVar();
    // Sulphur, with frost of sulphur dioxide lying white around the equator and brown poles.
    const color = mix(vec3(0.74, 0.53, 0.16), vec3(0.95, 0.85, 0.52), smoothstep(-0.5, 0.75, broad.add(fine.mul(0.2)))).toVar();
    color.assign(mix(color, vec3(0.60, 0.30, 0.10), smoothstep(0.1, 0.95, rough(place.mul(2.4).add(31))).mul(0.65)));
    color.assign(mix(color, vec3(0.33, 0.20, 0.10), smoothstep(0.55, 0.95, abs(place.y).add(fine.mul(0.08))).mul(0.75)));
    for (const [scale, amount] of [[4, 0.55], [8.5, 0.5]]) {
        const vent = spots(place.mul(scale), amount).toVar();
        // Fallout colours the ground around some of the dark lava lakes.
        const halo = smoothstep(1.7, 0.4, vent.x.add(fine.mul(0.2))).mul(0.6);
        color.assign(mix(color, mix(vec3(0.95, 0.92, 0.8), vec3(0.72, 0.28, 0.08), step(0.6, vent.y)), halo));
        color.assign(mix(color, vec3(0.055, 0.04, 0.035), smoothstep(0.55, 0.38, vent.x.add(fine.mul(0.16)))));
    }
    // The red ring that the plume of Pele rains down.
    const pele = angleFrom(place, [-0.25, -0.33, -0.95]).add(fine.mul(0.03)).toVar();
    color.assign(mix(color, vec3(0.62, 0.16, 0.05), stroke(pele.sub(0.33), float(0.11), footprint).mul(0.85)));
    return mix(color, vec3(0.05, 0.035, 0.03), smoothstep(0.07, 0.045, pele));
};

const europa: Paint = (place, _color, footprint) => {
    // Broken, stained ice between plains of clean ice.
    const stained = smoothstep(-0.05, 0.9, rough(place.mul(1.9).add(3)));
    const color = mix(vec3(0.86, 0.83, 0.76), vec3(0.55, 0.36, 0.23), stained.mul(0.75)).toVar();
    const wide = cracks(place, float(2), float(9), float(0.024), footprint).toVar();
    color.assign(mix(color, vec3(0.30, 0.145, 0.075), wide.mul(0.9)));
    color.assign(mix(color, vec3(0.34, 0.18, 0.10), cracks(place, float(37), float(20), float(0.011), footprint).mul(0.85)));
    // The widest have a clean stripe down the middle.
    color.assign(mix(color, vec3(0.80, 0.74, 0.65), smoothstep(0.72, 0.95, wide).mul(0.6)));
    return mix(color, vec3(0.95, 0.95, 0.93), splashes(place, 2.3, 0.12));
};

const ganymede: Paint = (place, _color, footprint) => {
    // Old dark regions, torn apart by paler bands of ridges.
    const young = smoothstep(-0.3, 0.12, rough(place.mul(1.35).add(8))).toVar();
    const pale = mix(vec3(0.36, 0.31, 0.26), vec3(0.68, 0.62, 0.54), grooves(place, 3.1, 120, footprint)).mul(rough(place.mul(3.4).add(21)).mul(0.16).add(1));
    const color = mix(vec3(0.27, 0.225, 0.18).mul(rough(place.mul(6)).mul(0.15).add(1)), pale, young).toVar();
    color.assign(mix(color, vec3(0.74, 0.74, 0.73), smoothstep(0.66, 0.9, abs(place.y).add(snoise(place.mul(5)).mul(0.06))).mul(0.55)));
    return mix(color, vec3(0.90, 0.89, 0.86), splashes(place, 2.4, 0.4).max(splashes(place.add(5), 6, 0.45).mul(0.7)));
};

const callisto: Paint = (place, _color, footprint) => {
    const color = mix(vec3(0.20, 0.16, 0.125), vec3(0.36, 0.30, 0.24), smoothstep(-0.9, 0.9, rough(place.mul(3).add(4)))).toVar();
    // Ice dug up by impacts of every size.
    for (const [scale, amount, strength] of [[2.6, 0.5, 0.8], [7, 0.55, 0.75], [17, 0.6, 0.6]]) color.assign(mix(color, vec3(0.78, 0.76, 0.72), splashes(place.add(scale), scale, amount).mul(strength)));
    // Valhalla: a pale scar inside dozens of rings.
    const valhalla = angleFrom(place, [0.52, 0.25, 0.82]).add(snoise(place.mul(9)).mul(0.012)).toVar();
    const rings = stroke(fract(valhalla.mul(17)).sub(0.5), float(0.16), footprint.mul(17)).mul(smoothstep(0.75, 0.2, valhalla));
    color.assign(mix(color, vec3(0.58, 0.54, 0.48), rings.mul(0.5)));
    return mix(color, vec3(0.70, 0.66, 0.60), smoothstep(0.17, 0.08, valhalla).mul(0.8));
};

const enceladus: Paint = (place, _color, footprint) => {
    const color = mix(vec3(0.93, 0.95, 0.97), vec3(0.80, 0.86, 0.92), smoothstep(-0.2, 0.7, snoise(place.mul(3)))).toVar();
    color.assign(mix(color, vec3(0.58, 0.72, 0.82), cracks(place, float(11), float(14), float(0.009), footprint).mul(0.5)));
    // The four "tiger stripes" beside the south pole, where the jets rise.
    const south = smoothstep(-0.84, -0.93, place.y), across = place.x.add(place.z.mul(0.25)).add(snoise(place.mul(7)).mul(0.018)).toVar();
    for (const offset of [-0.19, -0.065, 0.06, 0.185]) color.assign(mix(color, vec3(0.24, 0.50, 0.62), stroke(across.sub(offset), float(0.026), footprint).mul(south)));
    return color;
};

const iapetus: Paint = place => {
    // Dark dust gathers on the side that meets it first; the poles stay clean.
    const swept = place.z.sub(place.y.mul(place.y).mul(0.75)).add(rough(place.mul(3)).mul(0.15));
    return mix(vec3(0.78, 0.72, 0.62), vec3(0.085, 0.055, 0.04), smoothstep(-0.05, 0.2, swept));
};

const triton: Paint = place => {
    const edge = place.y.add(rough(place.mul(3.2)).mul(0.14)).toVar();
    // Northern ground wrinkled like the skin of a melon.
    const cell = spots(place.mul(9).add(rough(place.mul(4)).mul(0.25)), 1).x, melon = mix(vec3(0.42, 0.43, 0.43), vec3(0.66, 0.64, 0.60), smoothstep(0.5, 1.5, cell));
    const color = mix(mix(vec3(0.92, 0.77, 0.69), vec3(0.78, 0.68, 0.66), smoothstep(-0.6, 0.6, rough(place.mul(2.2).add(9)))), melon, smoothstep(-0.03, 0.09, edge)).toVar();
    // Soot from geysers, drawn out by the wind across the pink southern ice.
    const soot = smoothstep(0.15, 1.7, rough(place.mul(vec3(1.7, 7.5, 1.7)).add(3))).mul(smoothstep(0, -0.15, edge));
    return mix(color, vec3(0.34, 0.25, 0.21), soot.mul(0.75));
};

/** Bright cliffs that criss-cross the side facing away from the direction of travel. */
const wisps = (ground: Place, count: number): Paint => (place, _color, footprint) => {
    const trailing = smoothstep(0.15, -0.55, place.z).toVar();
    const color = vec3(...ground).mul(trailing.mul(-0.3).add(1)).toVar();
    const cliffs = cracks(place, float(5), float(count), float(0.02), footprint).add(cracks(place.add(0.4), float(23), float(count), float(0.012), footprint).mul(0.7));
    return mix(color, vec3(0.93, 0.93, 0.92), cliffs.clamp(0, 1).mul(trailing));
};

const tethys: Paint = (place, color, footprint) => {
    // Ithaca Chasma runs most of the way around, at right angles to the great basin.
    const chasm = dot(place, at([0.35, 0.8, -0.45])).add(snoise(place.mul(3)).mul(0.03));
    return color.mul(stroke(chasm, float(0.045), footprint).mul(-0.32).add(1));
};

/** Ovals of ridges and troughs of every width, as if ground had been combed. */
const coronae: Paint = (place, color, footprint) => {
    const result = color.mul(rough(place.mul(3)).mul(0.07).add(1)).toVar();
    const bend = rough(place.mul(2.6).add(4)).toVar();
    for (const [centre, size] of [[[0.1, -0.35, 0.95], 0.46], [[-0.2, -0.98, 0.05], 0.4], [[0.25, -0.3, -0.9], 0.48]] as [Place, number][]) {
        // Straighter sides than a circle has.
        const offset = place.sub(at(centre)).toVar(), wide = max(abs(offset.x.add(offset.y.mul(0.4))), max(abs(offset.y), abs(offset.z)));
        const from = mix(length(offset), wide, 0.5).add(bend.mul(0.035)).toVar();
        // Noise along one direction only gives bands without a regular beat. The finest go first with distance.
        const band = (pitch: number, seed: number): Float => snoise(vec3(from.mul(pitch), bend.mul(0.5), seed)).mul(smoothstep(1.4, 0.4, footprint.mul(pitch)));
        const ridges = band(9, 2).mul(0.55).add(band(23, 5).mul(0.4)).add(band(55, 9).mul(0.25));
        const ground = mix(vec3(0.40, 0.40, 0.39), vec3(0.70, 0.70, 0.68), smoothstep(-0.8, 0.8, ridges));
        result.assign(mix(result, ground, smoothstep(size, size - 0.05, from.add(bend.mul(0.03))).mul(0.8)));
    }
    return result;
};

const ariel: Paint = (place, color, footprint) => {
    const valleys = cracks(place, float(8), float(11), float(0.03), footprint).toVar();
    // Smooth, darker floors between pale walls.
    const walls = mix(color, vec3(0.78, 0.76, 0.73), valleys.mul(0.6));
    return mix(mix(walls, color.mul(0.72), smoothstep(0.75, 0.95, valleys)), vec3(0.88, 0.87, 0.85), splashes(place, 3.4, 0.35).mul(0.8));
};

const umbriel: Paint = (place, _color, footprint) => {
    const ground = mix(vec3(0.27, 0.27, 0.275), vec3(0.38, 0.38, 0.375), smoothstep(-0.8, 0.9, rough(place.mul(2.6))));
    // Wunda, a bright ring of unknown origin.
    return mix(ground, vec3(0.82, 0.82, 0.80), stroke(angleFrom(place, [0.1, 0.13, -0.98]).sub(0.09), float(0.045), footprint));
};

const titania: Paint = (place, color, footprint) => {
    const canyon = cracks(place, float(14), float(5), float(0.028), footprint);
    return mix(color.mul(canyon.mul(-0.3).add(1)), vec3(0.80, 0.77, 0.72), splashes(place, 3.1, 0.3).mul(0.6));
};

const oberon: Paint = place => {
    const uneven = rough(place.mul(5)).toVar(), spot = spots(place.mul(2.7), 0.45).toVar(), reach = spot.x.add(uneven.mul(0.22)).toVar();
    const plain = mix(vec3(0.43, 0.385, 0.35), vec3(0.54, 0.49, 0.45), smoothstep(-0.8, 0.8, rough(place.mul(1.9).add(6))));
    const ground = mix(plain, vec3(0.70, 0.66, 0.62), smoothstep(1.5, 0.3, reach).mul(0.6));
    // Something dark welled up on the floors of some of its craters.
    return mix(ground, vec3(0.20, 0.15, 0.125), smoothstep(0.42, 0.16, reach).mul(smoothstep(0.35, 0.6, spot.y)).mul(0.8));
};

const charon: Paint = (place, _color, footprint) => {
    const ground = mix(vec3(0.42, 0.41, 0.40), vec3(0.58, 0.57, 0.56), smoothstep(-0.7, 0.9, rough(place.mul(2.4).add(9)).add(place.y.mul(0.35)))).toVar();
    // A belt of canyons north of smoother plains, and the red stain of Mordor on the pole.
    ground.mulAssign(stroke(place.y.add(snoise(place.mul(4)).mul(0.09)).sub(0.04), float(0.05), footprint).mul(-0.4).add(1));
    return mix(ground, vec3(0.30, 0.165, 0.11), smoothstep(0.74, 0.93, place.y.add(rough(place.mul(4)).mul(0.07))).mul(0.85));
};

const ceres: Paint = (place, color) => {
    // The salt deposits of Occator.
    const main = angleFrom(place, [0.4, 0.34, 0.85]), beside = angleFrom(place, [0.31, 0.35, 0.88]);
    return mix(color.mul(0.72), vec3(0.95, 0.96, 0.98), smoothstep(0.035, 0.012, main).add(smoothstep(0.028, 0.01, beside).mul(0.8)).clamp(0, 1));
};

const makemake: Paint = place => mix(vec3(0.80, 0.62, 0.48), vec3(0.58, 0.36, 0.24), smoothstep(-0.5, 0.9, rough(place.mul(1.8).add(6))));
const eris: Paint = place => mix(vec3(0.93, 0.92, 0.89), vec3(0.80, 0.78, 0.73), smoothstep(-0.3, 0.9, rough(place.mul(2.1).add(2))));
const haumea: Paint = place => mix(vec3(0.88, 0.88, 0.89), vec3(0.50, 0.29, 0.22), smoothstep(0.55, 0.2, angleFrom(place, [0.9, 0.15, 0.4]).add(snoise(place.mul(4)).mul(0.12))).mul(0.8));

const phobos: Paint = (place, color, footprint) => {
    // Grooves of unequal width and spacing that start and stop, most of them near the crater Stickney.
    const across = dot(place, at([0.75, 0.35, -0.55])).add(rough(place.mul(1.8)).mul(0.035)).toVar();
    const groove = (pitch: number, seed: number): Float => stroke(snoise(vec3(across.mul(pitch), seed, 0)), float(0.16), footprint.mul(pitch))
        .mul(smoothstep(-0.1, 0.5, snoise(place.mul(2.3).add(seed * 5))));
    const cut = groove(9, 3).mul(0.7).add(groove(17, 8).mul(0.6)).clamp(0, 1);
    return color.mul(rough(place.mul(3.3)).mul(0.1).add(1)).mul(cut.mul(-0.24).add(1));
};

/** Black, tarry dust with a little ice showing where it has slipped. */
const soot: Paint = (place, color) => {
    const patches = rough(place.mul(3.1).add(13)).toVar();
    return mix(color.mul(patches.mul(0.22).add(1.5)), vec3(0.34, 0.36, 0.38), smoothstep(1.05, 1.5, patches).mul(0.6));
};
const COMET_GROUND = { relief: 0.4, paint: soot };

/** Marks of each world. Anything not listed is plain, cratered ground. */
export const SURFACES: Readonly<Record<string, Omit<Ground, 'seed'>>> = {
    Io: { relief: 0, paint: io },
    Europa: { relief: 0.12, paint: europa },
    Ganymede: { relief: 0.5, paint: ganymede },
    Callisto: { relief: 0.9, paint: callisto },
    Mimas: { basins: [{ at: [0.05, 0, 1], size: 0.35, depth: 1.5 }] },
    Enceladus: { relief: 0.25, paint: enceladus },
    Tethys: { basins: [{ at: [-0.3, 0.55, 0.78], size: 0.42, depth: 0.8 }], paint: tethys },
    Dione: { relief: 0.8, paint: wisps([0.74, 0.73, 0.71], 9) },
    Rhea: { paint: wisps([0.72, 0.70, 0.66], 6) },
    Iapetus: { basins: [{ at: [0.3, 0.55, 0.78], size: 0.4, depth: 0.7 }], paint: iapetus },
    Miranda: { relief: 0.8, paint: coronae },
    Ariel: { relief: 0.55, paint: ariel },
    Umbriel: { paint: umbriel },
    Titania: { relief: 0.7, basins: [{ at: [0.5, -0.2, 0.84], size: 0.2 }], paint: titania },
    Oberon: { paint: oberon },
    Triton: { relief: 0.12, paint: triton },
    Charon: { relief: 0.7, paint: charon },
    Phobos: { basins: [{ at: [0.65, 0, 0.76], size: 0.42, depth: 1.4 }], paint: phobos },
    Deimos: { relief: 0.35 },
    Ceres: { basins: [{ at: [0.38, 0.34, 0.86], size: 0.1 }], paint: ceres },
    Eris: { relief: 0.4, paint: eris },
    Haumea: { relief: 0.4, paint: haumea },
    Makemake: { relief: 0.35, paint: makemake },
    Halley: COMET_GROUND, Encke: COMET_GROUND, 'Churyumov-Gerasimenko': COMET_GROUND, 'Hale-Bopp': COMET_GROUND, NEOWISE: COMET_GROUND,
};
