import { Fn, If, abs, dot, exp, float, floor, max, min, sqrt, step, vec3, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';

export type Float = Node<'float'>;
export type Vec2 = Node<'vec2'>;
export type Vec3 = Node<'vec3'>;
export type Vec4 = Node<'vec4'>;

/** Weights that turn linear light into perceived brightness. */
export const LUMINANCE = vec3(0.2126, 0.7152, 0.0722);

const mod289 = (x: Vec4): Vec4 => x.sub(floor(x.mul(1 / 289)).mul(289));
const permute = (x: Vec4): Vec4 => mod289(x.mul(34).add(1).mul(x));

/** Simplex noise in three dimensions, from about -1 to 1. */
export const snoise = Fn(([v]: [Vec3]) => {
    const i = floor(v.add(dot(v, vec3(1 / 3)))).toVar();
    const x0 = v.sub(i).add(dot(i, vec3(1 / 6))).toVar();
    // The order of the coordinates picks one of six tetrahedra.
    const g = step(x0.yzx, x0.xyz).toVar(), l = vec3(1).sub(g).toVar();
    const i1 = min(g.xyz, l.zxy).toVar(), i2 = max(g.xyz, l.zxy).toVar();
    const x1 = x0.sub(i1).add(1 / 6).toVar(), x2 = x0.sub(i2).add(1 / 3).toVar(), x3 = x0.sub(0.5).toVar();
    i.assign(i.sub(floor(i.mul(1 / 289)).mul(289)));
    const p = permute(permute(permute(vec4(0, i1.z, i2.z, 1).add(i.z)).add(i.y).add(vec4(0, i1.y, i2.y, 1))).add(i.x).add(vec4(0, i1.x, i2.x, 1))).toVar();
    // Gradients are 7 x 7 points on a square, folded onto an octahedron.
    const j = p.sub(floor(p.mul(1 / 49)).mul(49)).toVar();
    const column = floor(j.mul(1 / 7)).toVar(), row = floor(j.sub(column.mul(7))).toVar();
    const x = column.mul(2 / 7).sub(13 / 14).toVar(), y = row.mul(2 / 7).sub(13 / 14).toVar();
    const h = vec4(1).sub(abs(x)).sub(abs(y)).toVar();
    const b0 = vec4(x.xy, y.xy).toVar(), b1 = vec4(x.zw, y.zw).toVar();
    const s0 = floor(b0).mul(2).add(1), s1 = floor(b1).mul(2).add(1);
    const sh = step(h, vec4(0)).negate().toVar();
    const a0 = b0.xzyw.add(s0.xzyw.mul(sh.xxyy)).toVar(), a1 = b1.xzyw.add(s1.xzyw.mul(sh.zzww)).toVar();
    const p0 = vec3(a0.xy, h.x).toVar(), p1 = vec3(a0.zw, h.y).toVar(), p2 = vec3(a1.xy, h.z).toVar(), p3 = vec3(a1.zw, h.w).toVar();
    const norm = vec4(1.79284291400159).sub(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)).mul(0.85373472095314)).toVar();
    const m = max(vec4(0.6).sub(vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3))), vec4(0)).toVar();
    m.mulAssign(m);
    m.mulAssign(m);
    return dot(m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)).mul(norm)).mul(42);
}).setLayout({ name: 'snoise', type: 'float', inputs: [{ name: 'v', type: 'vec3' }] });

/** Three repeatable random numbers for each whole-numbered cell. */
export const hash3 = Fn(([cell]: [Vec3]) => {
    const p = cell.mul(vec3(0.1031, 0.1030, 0.0973)).fract().toVar();
    p.addAssign(dot(p, p.yxz.add(33.33)));
    return p.xxy.add(p.yxx).mul(p.zyx).fract();
}).setLayout({ name: 'hash3', type: 'vec3', inputs: [{ name: 'cell', type: 'vec3' }] });

/**
 * Column of air towards a direction, relative to looking straight up from the ground.
 * x is the planet's radius and h the height, both in scale heights (Schüler's Chapman fit).
 */
export const airColumn = Fn(([x, h, cosZenith]: [Float, Float, Float]) => {
    const c = sqrt(x.add(h)).toVar(), result = float(0).toVar();
    If(cosZenith.greaterThanEqual(0), () => {
        result.assign(c.div(c.mul(cosZenith).add(1)).mul(exp(h.negate())));
    }).Else(() => {
        const x0 = sqrt(max(float(1).sub(cosZenith.mul(cosZenith)), 0)).mul(x.add(h)).toVar();
        const below = c.div(float(1).sub(c.mul(cosZenith))).mul(exp(h.negate()));
        result.assign(min(sqrt(x0).mul(2).mul(exp(min(x.sub(x0), 30))).sub(below), 1e6));
    });
    return result;
}).setLayout({ name: 'airColumn', type: 'float', inputs: [{ name: 'x', type: 'float' }, { name: 'h', type: 'float' }, { name: 'cosZenith', type: 'float' }] });

