export type Point = readonly [x: number, y: number, z: number];

/** Part of a body. `blend` is how far its surface flows into the parts listed before it. */
export type Part =
    /** An ellipsoid, with a radius along each axis. */
    | { at: Point; radii: Point; blend: number }
    /** A limb that changes thickness along its length. */
    | { from: Point; to: Point; start: number; end: number; blend: number };

const { max, min, sqrt } = Math;
const length = (x: number, y: number, z: number) => sqrt(x * x + y * y + z * z);

const distanceTo = (part: Part, x: number, y: number, z: number): number => {
    if ('at' in part) {
        const { at, radii } = part;
        const px = (x - at[0]) / radii[0], py = (y - at[1]) / radii[1], pz = (z - at[2]) / radii[2];
        const scaled = length(px, py, pz);
        // The centre has no direction out, so use the thinnest one.
        if (scaled < 1e-6) return -min(...radii);
        return scaled * (scaled - 1) / length(px / radii[0], py / radii[1], pz / radii[2]);
    }
    const { from, to, start, end } = part;
    const ax = to[0] - from[0], ay = to[1] - from[1], az = to[2] - from[2];
    const px = x - from[0], py = y - from[1], pz = z - from[2];
    const along = max(0, min(1, (px * ax + py * ay + pz * az) / (ax * ax + ay * ay + az * az)));
    return length(px - ax * along, py - ay * along, pz - az * along) - (start + (end - start) * along);
};

/** Distance to the surface of a left-right symmetric body described by its +x half; negative inside. */
export function bodyDistance(parts: readonly Part[], x: number, y: number, z: number): number {
    const side = Math.abs(x);
    let distance = Infinity;
    for (const part of parts) {
        const next = distanceTo(part, side, y, z), overlap = max(part.blend - Math.abs(distance - next), 0);
        distance = min(distance, next) - (overlap ? overlap * overlap / (4 * part.blend) : 0);
    }
    return distance;
}

const BLOCK = 4;

/** Corners, the direction each one faces, and triangles. Plain numbers, so that a worker can make them and hand them over. */
export interface Skin { positions: Float32Array<ArrayBuffer>; normals: Float32Array<ArrayBuffer>; indices: Uint32Array<ArrayBuffer> }

/** One closed skin over all the parts, without seams where they meet. */
export function smoothSkin(parts: readonly Part[], bounds: { half: number; bottom: number; top: number; back: number; front: number }, cell: number): Skin {
    // Whole blocks, with the middle of the body on a grid line.
    const blocks = (size: number) => Math.ceil(size / cell / BLOCK) * BLOCK;
    const half = blocks(bounds.half), cells = [half * 2, blocks(bounds.top - bounds.bottom), blocks(bounds.front - bounds.back)];
    const [nx, ny, nz] = cells.map(count => count + 1);
    const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
    const X = (i: number) => (i - half) * cell, Y = (j: number) => bounds.bottom + j * cell, Z = (k: number) => bounds.back + k * cell;

    // Measure only near the surface, against the parts that reach it. The rest needs no more than its sign.
    const blockAt = (i: number, j: number, k: number) => at(...[i, j, k].map(value => Math.floor(value / BLOCK)) as [number, number, number]);
    const nearby = new Map<number, Part[]>();
    const field = new Float32Array(nx * ny * nz), reach = BLOCK * cell * sqrt(3);
    for (let k = 0; k < nz; k += BLOCK) for (let j = 0; j < ny; j += BLOCK) for (let i = half; i < nx; i += BLOCK) {
        const middle = [X(i + BLOCK / 2), Y(j + BLOCK / 2), Z(k + BLOCK / 2)] as const, rough = bodyDistance(parts, ...middle);
        const close = Math.abs(rough) > reach ? [] : parts.filter(part => distanceTo(part, ...middle) < rough + part.blend + 2 * reach);
        nearby.set(blockAt(i, j, k), close);
        for (let c = k; c < min(k + BLOCK, nz); c++) for (let b = j; b < min(j + BLOCK, ny); b++) for (let a = i; a < min(i + BLOCK, nx); a++) {
            const distance = close.length ? bodyDistance(close, X(a), Y(b), Z(c)) : rough;
            field[at(a, b, c)] = field[at(2 * half - a, b, c)] = distance;
        }
    }

    // Surface nets: a vertex in each cell that the surface crosses, and a quad around each edge it crosses.
    const positions: number[] = [], normals: number[] = [], indices: number[] = [], vertices = new Map<number, number>();
    const slope = (parts: readonly Part[], x: number, y: number, z: number, e = cell / 4): Point => [
        bodyDistance(parts, x + e, y, z) - bodyDistance(parts, x - e, y, z),
        bodyDistance(parts, x, y + e, z) - bodyDistance(parts, x, y - e, z),
        bodyDistance(parts, x, y, z + e) - bodyDistance(parts, x, y, z - e),
    ].map(value => value / (2 * e)) as unknown as Point;
    const corners = Array.from({ length: 8 }, (_, corner) => [corner & 1, corner >> 1 & 1, corner >> 2] as const);
    const edges = corners.flatMap((a, from) => [1, 2, 4].filter(axis => !(from & axis)).map(axis => [a, corners[from | axis], from, from | axis] as const));
    const vertex = (i: number, j: number, k: number): number => {
        const key = at(i, j, k), known = vertices.get(key);
        if (known !== undefined) return known;
        const close = nearby.get(blockAt(i < half ? 2 * half - 1 - i : i, j, k))!;
        const values = corners.map(([a, b, c]) => field[at(i + a, j + b, k + c)]);
        let x = 0, y = 0, z = 0, crossings = 0;
        for (const [a, b, from, to] of edges) {
            if (values[from] < 0 === values[to] < 0) continue;
            const t = values[from] / (values[from] - values[to]);
            x += a[0] + (b[0] - a[0]) * t; y += a[1] + (b[1] - a[1]) * t; z += a[2] + (b[2] - a[2]) * t;
            crossings++;
        }
        x = X(i + x / crossings); y = Y(j + y / crossings); z = Z(k + z / crossings);
        // Settle on the exact surface, staying near the cell.
        const distance = bodyDistance(close, x, y, z), [dx, dy, dz] = slope(close, x, y, z), steepness = length(dx, dy, dz) || 1;
        const step = max(-cell / 2, min(cell / 2, distance / steepness)) / steepness;
        x -= dx * step; y -= dy * step; z -= dz * step;
        const index = positions.length / 3;
        positions.push(x, y, z); normals.push(dx / steepness, dy / steepness, dz / steepness);
        vertices.set(key, index);
        return index;
    };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const inside = field[at(i, j, k)] < 0;
        const quad = (next: number, a: () => number, b: () => number, c: () => number, d: () => number) => {
            if (inside === next < 0) return;
            const face = [a(), b(), c(), d()];
            if (!inside) face.reverse();
            indices.push(face[0], face[1], face[2], face[0], face[2], face[3]);
        };
        quad(field[at(i + 1, j, k)], () => vertex(i, j - 1, k - 1), () => vertex(i, j, k - 1), () => vertex(i, j, k), () => vertex(i, j - 1, k));
        quad(field[at(i, j + 1, k)], () => vertex(i - 1, j, k - 1), () => vertex(i - 1, j, k), () => vertex(i, j, k), () => vertex(i, j, k - 1));
        quad(field[at(i, j, k + 1)], () => vertex(i - 1, j - 1, k), () => vertex(i, j - 1, k), () => vertex(i, j, k), () => vertex(i - 1, j, k));
    }
    return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) };
}
