import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Ecliptic, GeoVector, Body } from 'astronomy-engine';
import { describe, expect, it, vi } from 'vitest';
import { fromEquatorial, readStars, starColor } from '../objects/Sky';
import { SceneAssets } from '../core/SceneAssets';

const file = readFileSync('public/sky/stars.bin');
const catalogue = readStars(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer);
const degreesApart = (a: THREE.Vector3, b: THREE.Vector3) => THREE.MathUtils.radToDeg(a.angleTo(b));

describe('catalogued sky', () => {
    it('shares the ecliptic frame used by the planets', () => {
        // Jupiter's position in both frames, converted independently by Astronomy Engine.
        const vector = GeoVector(Body.Jupiter, new Date('2026-10-08T00:00:00Z'), false);
        const { elon, elat } = Ecliptic(vector);
        const ra = THREE.MathUtils.radToDeg(Math.atan2(vector.y, vector.x));
        const dec = THREE.MathUtils.radToDeg(Math.asin(vector.z / vector.Length()));
        const l = THREE.MathUtils.degToRad(elon), b = THREE.MathUtils.degToRad(elat);
        const expected = new THREE.Vector3(Math.cos(b) * Math.cos(l), Math.sin(b), -Math.cos(b) * Math.sin(l));
        // Ecliptic() uses the equinox of date, which has precessed about 0.37 degrees since J2000.
        expect(degreesApart(fromEquatorial(ra, dec), expected)).toBeLessThan(0.4);
        expect(degreesApart(fromEquatorial(270, 66.5607), new THREE.Vector3(0, 1, 0))).toBeLessThan(0.001);
    });

    it('places real stars, brightest first', () => {
        const position = catalogue.getAttribute('direction'), magnitude = catalogue.getAttribute('magnitude');
        expect(position.count).toBe(24000);
        expect(catalogue.instanceCount).toBe(24000);
        const star = (index: number) => new THREE.Vector3().fromBufferAttribute(position, index);
        expect(degreesApart(star(0), fromEquatorial(101.2872, -16.7161))).toBeLessThan(0.01); // Sirius
        expect(degreesApart(star(1), fromEquatorial(95.988, -52.6957))).toBeLessThan(0.01); // Canopus
        expect(magnitude.getX(0)).toBeCloseTo(-1.44, 1);
        for (let index = 1; index < magnitude.count; index++) expect(magnitude.getX(index)).toBeGreaterThanOrEqual(magnitude.getX(index - 1));
    });

    it('colours hot stars blue and cool stars orange', () => {
        const hot = starColor(-0.2), cool = starColor(1.8);
        expect(hot.b).toBeGreaterThan(hot.r);
        expect(cool.r).toBeGreaterThan(cool.b * 2);
    });
});

it('changes texture filtering without re-uploading images that are still loading', () => {
    const assets = new SceneAssets(), textures: THREE.Texture<HTMLImageElement>[] = [];
    vi.spyOn(THREE.TextureLoader.prototype, 'load').mockImplementation(() => { const texture = new THREE.Texture<HTMLImageElement>(); textures.push(texture); return texture; });
    assets.loadTexture('/a.jpg'); assets.loadTexture('/b.jpg');
    textures[0].image = document.createElement('img');
    // A texture that has not loaded has no image.
    (textures[1] as THREE.Texture).image = null;
    const versions = textures.map(texture => texture.version);
    assets.setMapDetail(4096, 8); assets.setMapDetail(4096, 8);
    expect(textures.map(texture => texture.anisotropy)).toEqual([8, 8]);
    expect(textures.map(texture => texture.version)).toEqual([versions[0] + 1, versions[1]]);
    assets.loadTexture('/c.jpg');
    expect(textures[2].anisotropy).toBe(8);
    assets.dispose(); vi.restoreAllMocks();
});

it('retries a failed binary file and ignores one that arrives after disposal', () => {
    const requests: { load: (data: ArrayBuffer) => void }[] = [];
    vi.spyOn(THREE.FileLoader.prototype, 'load').mockImplementation((_url, load) => { requests.push({ load: load as never }); return undefined as never; });
    const assets = new SceneAssets();
    const received = vi.fn();
    assets.loadBuffer('/a.bin', received);
    assets.retryFailures();
    expect(requests).toHaveLength(1);
    assets.manager.onError?.('/a.bin');
    assets.retryFailures();
    expect(requests).toHaveLength(2);
    requests[1].load(new ArrayBuffer(8));
    expect(received).toHaveBeenCalledTimes(1);
    assets.loadBuffer('/b.bin', received);
    assets.dispose();
    requests[2].load(new ArrayBuffer(8));
    expect(received).toHaveBeenCalledTimes(1);
    vi.restoreAllMocks();
});
