import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { UNITS_PER_AU, kmToUnits } from '../core/PhysicalScale';
import { SceneAssets } from '../core/SceneAssets';
import { disposeObject3D } from '../core/SceneLifecycle';
import { pixelRadius, setDrawingSize } from '../core/ScreenSize';
import { SphereDetail, sphereLevel } from '../core/SphereDetail';
import { MAPS, SurfaceMap, type MapInfo, type Picture } from '../core/SurfaceMap';
import { WorldDetail, isDetailed } from '../core/WorldDetail';
import { SURFACES } from '../materials/MoonSurfaces';
import { apparentMagnitude } from '../objects/common/Glints';
import { Moon } from '../objects/common/Moon';
import { Mars } from '../objects/solar/Mars';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); setDrawingSize(1080, 1); });

const bitmap = (width = 8, height = 4) => ({ width, height, close: vi.fn() }) as unknown as ImageBitmap;
const settle = () => new Promise(resolve => setTimeout(resolve));

describe('size on screen', () => {
    it('measures the outline that perspective really shows', () => {
        setDrawingSize(1000, 1);
        const camera = new THREE.PerspectiveCamera(90);
        // At 45 degrees from the centre a sphere's edge reaches the top of the screen.
        expect(pixelRadius(camera, 1, Math.SQRT2)).toBeCloseTo(500);
        expect(pixelRadius(camera, 1, 100)).toBeCloseTo(5, 2);
        expect(pixelRadius(camera, 1, 0.5)).toBe(Infinity);
        camera.zoom = 2;
        expect(pixelRadius(camera, 1, 100)).toBeCloseTo(10, 2);
    });

    it('keeps the corners of every sphere within a quarter of a pixel of a circle', () => {
        for (let pixels = 1; pixels < 3000; pixels *= 1.3) {
            const segments = SphereDetail.geometry(1, sphereLevel(pixels)).parameters.widthSegments;
            expect(pixels * (1 - Math.cos(Math.PI / segments))).toBeLessThan(0.25);
        }
    });

    it('does not flicker between two levels at the border', () => {
        const above = sphereLevel(51), below = sphereLevel(49);
        expect(above).toBe(below + 1);
        expect(sphereLevel(49, above)).toBe(above);
        expect(sphereLevel(30, above)).toBe(below);
        // Two levels at once when leaving quickly.
        expect(sphereLevel(5, 4)).toBe(0);
    });
});

describe('sphere detail', () => {
    it('swaps and frees geometry, and hides only the surface', () => {
        const mesh = new THREE.Mesh(SphereDetail.geometry(1), new THREE.MeshBasicMaterial()), detail = new SphereDetail(mesh, 1, 0.5);
        const coarse = mesh.geometry, disposed = vi.spyOn(coarse, 'dispose');
        detail.show(3);
        expect(mesh.geometry).toBe(coarse);
        detail.show(400);
        expect(mesh.geometry.parameters.widthSegments).toBe(128);
        expect(disposed).toHaveBeenCalledOnce();
        const fine = mesh.geometry;
        detail.show(0.2);
        // Labels and moons hang from the mesh, so it stays in the scene. Nothing is rebuilt for a hidden world.
        expect([mesh.visible, mesh.material.visible, mesh.geometry]).toEqual([true, false, fine]);
        detail.show(1);
        expect([mesh.material.visible, mesh.geometry.parameters.widthSegments]).toEqual([true, 16]);
    });
});

describe('surface maps', () => {
    const info: MapInfo = { url: '/a.jpg', average: 0x808080, width: 4096 };
    const setup = () => {
        const pictures: { resolve: (picture: Picture) => void; reject: () => void; width: number }[] = [];
        const map = new SurfaceMap(info, (_info, width) => new Promise((resolve, reject) => { pictures.push({ resolve, reject, width }); }));
        return { map, pictures, image: () => map.texture.image as { width: number } };
    };

    it('fetches a picture on approach, and lets it go only after a while far away', async () => {
        const { map, pictures, image } = setup();
        map.follow(2, 1);
        expect(pictures).toHaveLength(0);
        expect(image().width).toBe(1);
        map.follow(5, 1); map.follow(80, 1);
        expect(pictures).toHaveLength(1);
        const picture = bitmap(), disposed = vi.spyOn(map.texture, 'dispose');
        pictures[0].resolve(picture); await settle();
        expect([map.resident, map.texture.image, map.texture.flipY]).toEqual([true, picture, false]);
        expect(disposed).toHaveBeenCalledOnce();
        // Copied to the graphics card: the decoded picture is no longer needed, but its size is.
        map.texture.onUpdate!(map.texture);
        expect(picture.close).toHaveBeenCalledOnce();
        expect(image()).toEqual({ width: 8, height: 4 });
        for (let second = 0; second < 15; second++) map.follow(1, 1);
        map.follow(2, 1); // A brief look back starts the wait again.
        for (let second = 0; second < 15; second++) map.follow(1, 1);
        expect(map.resident).toBe(true);
        for (let second = 0; second < 6; second++) map.follow(1, 1);
        expect([map.resident, image().width]).toEqual([false, 1]);
        map.follow(9, 1);
        expect(pictures).toHaveLength(2);
    });

    it('closes a picture that arrives too late', async () => {
        const { map, pictures } = setup(), late = bitmap();
        map.need(); map.dispose();
        pictures[0].resolve(late); await settle();
        expect(late.close).toHaveBeenCalledOnce();
        expect(map.resident).toBe(false);
    });

    it('waits for a retry after a failure instead of asking every frame', async () => {
        const { map, pictures } = setup();
        map.follow(50, 1); pictures[0].reject(); await settle();
        map.follow(50, 1); map.follow(50, 1);
        expect(pictures).toHaveLength(1);
        map.retry();
        expect(pictures).toHaveLength(2);
    });

    it('shows the present picture until one of another size replaces it', async () => {
        const { map, pictures } = setup(), large = bitmap(4096);
        map.need(); pictures[0].resolve(large); await settle();
        map.configure(1, 8192);
        expect(pictures).toHaveLength(1); // Nothing changes for this file.
        map.configure(4, 2048);
        expect([pictures.length, pictures[1].width, map.texture.image]).toEqual([2, 2048, large]);
        pictures[1].reject(); await settle();
        expect([map.resident, map.texture.image]).toEqual([true, large]);
    });

    it('decodes off the main thread, shrinks large files on request and reports only failures', async () => {
        const made = vi.fn(async () => bitmap()), changes = vi.fn();
        vi.stubGlobal('createImageBitmap', made);
        vi.stubGlobal('fetch', vi.fn(async (url: string) => { if (url.includes('mars')) throw new Error('offline'); return { blob: async () => new Blob() }; }));
        const assets = new SceneAssets(changes);
        assets.setMapDetail(2048, 1);
        assets.loadMap(MAPS.EARTH).need(); assets.loadMap(MAPS.MOON).need();
        await vi.waitFor(() => expect(made).toHaveBeenCalledTimes(2));
        const uploads: THREE.Texture[] = [], renderer = { initTexture: (map: THREE.Texture) => { uploads.push(map); } }, [day, luna] = [MAPS.EARTH, MAPS.MOON].map(info => assets.loadMap(info));
        await settle();
        // One at a time, and only what is wanted right now.
        expect([day.resident, luna.resident]).toEqual([false, false]);
        assets.admitPicture(renderer, map => map === luna);
        assets.admitPicture(renderer, map => map === luna);
        expect([uploads, day.settled, luna.settled]).toEqual([[luna.texture], false, true]);
        assets.admitPicture(renderer);
        expect(uploads).toEqual([luna.texture, day.texture]);
        const [earth, moon] = made.mock.calls as unknown as [Blob, ImageBitmapOptions][];
        expect(earth[1]).toMatchObject({ resizeWidth: 2048, imageOrientation: 'flipY' });
        expect(moon[1]).not.toHaveProperty('resizeWidth');
        expect(changes).not.toHaveBeenCalled();
        const mars = assets.loadMap(MAPS.MARS); mars.need();
        await vi.waitFor(() => expect(changes).toHaveBeenLastCalledWith(expect.objectContaining({ loading: false, failed: [MAPS.MARS.url] })));
        vi.stubGlobal('fetch', vi.fn(async () => ({ blob: async () => new Blob() })));
        assets.retryFailures();
        await vi.waitFor(() => expect(changes).toHaveBeenLastCalledWith(expect.objectContaining({ failed: [] })));
        assets.admitPicture(renderer);
        expect(mars.resident).toBe(true);
        // A picture still waiting for its turn is closed, not leaked.
        const venus = assets.loadMap(MAPS.VENUS); venus.need(); await settle();
        const waiting = await made.mock.results[made.mock.results.length - 1].value as ImageBitmap;
        await vi.waitFor(() => { assets.dispose(); expect(waiting.close).toHaveBeenCalled(); });
    });
});

describe('glints', () => {
    const at = (au: number) => new THREE.Vector3(au * UNITS_PER_AU, 0, 0);

    it('matches the brightness that planets have in the night sky', () => {
        // Jupiter and Mars at opposition, and the full Moon. Observed: -2.9, -2.9 and -12.7.
        expect(apparentMagnitude(0.538, kmToUnits(69911), at(5.2), at(1))).toBeCloseTo(-2.7, 0);
        expect(apparentMagnitude(0.17, kmToUnits(3389.5), at(1.38), at(1))).toBeCloseTo(-2.8, 0);
        expect(apparentMagnitude(0.12, kmToUnits(1737.4), at(1 + 384400 / 149597870.7), at(1))).toBeCloseTo(-12.7, 0);
        // A world between us and the Sun shows its dark side.
        expect(apparentMagnitude(0.689, kmToUnits(6051.8), at(0.72), at(1))).toBeGreaterThan(5);
    });

    it('hands over from a point of light to a shape as a world comes closer', () => {
        setDrawingSize(1000, 1);
        const assets = new SceneAssets(), mars = new Mars(assets), camera = new THREE.PerspectiveCamera(45);
        const need = vi.spyOn(SurfaceMap.prototype, 'need').mockImplementation(() => {});
        const worlds = [mars, ...mars.moons], detail = new WorldDetail([mars]);
        expect(worlds.every(isDetailed)).toBe(true);
        mars.position.set(1.5 * UNITS_PER_AU, 0, 0);
        const surface = mars.parts.spheres[0].mesh, look = (radii: number) => {
            camera.position.set(mars.position.x - mars.radius * radii, 0, 0);
            detail.update(camera, 0.016);
            return { shape: surface.material.visible, glints: detail.glints.geometry.instanceCount };
        };
        expect(look(100_000)).toEqual({ shape: false, glints: 1 });
        const centre = new THREE.Vector3().fromBufferAttribute(detail.glints.geometry.getAttribute('centre'), 0).add(detail.glints.position);
        expect(centre.distanceTo(mars.position)).toBeLessThan(mars.radius * 0.1);
        expect(look(900).shape).toBe(true);
        expect(look(10)).toEqual({ shape: true, glints: 0 });
        expect(need).toHaveBeenCalled();
        // On a trip elsewhere it is passed without fetching anything.
        need.mockClear();
        detail.update(camera, 0.016, []);
        expect(need).not.toHaveBeenCalled();
        detail.update(camera, 0.016, detail.family(mars));
        expect(need).toHaveBeenCalled();
        expect(detail.family(mars)).toEqual(worlds);
        // The planet that a moon circles belongs to the view as well.
        expect(detail.family(worlds[worlds.length - 1])).toContain(mars);
        disposeObject3D(mars); disposeObject3D(detail.glints); assets.dispose();
    });

    it('stays a point of light until its shaders are ready, unless it is too large to miss', () => {
        setDrawingSize(1000, 1);
        const assets = new SceneAssets(), mars = new Mars(assets), camera = new THREE.PerspectiveCamera(45), detail = new WorldDetail([mars]);
        vi.spyOn(SurfaceMap.prototype, 'need').mockImplementation(() => {});
        mars.position.set(1.5 * UNITS_PER_AU, 0, 0);
        let ready = false;
        detail.drawable = () => ready;
        const look = (radii: number, heading: THREE.Object3D[] | null = null) => {
            camera.position.set(mars.position.x - mars.radius * radii, 0, 0);
            detail.update(camera, 0.016, heading);
            return [mars.parts.spheres[0].mesh.material.visible, detail.glints.geometry.instanceCount, detail.held.length];
        };
        expect(look(100_000)).toEqual([false, 1, 0]);
        expect(look(100)).toEqual([false, 1, 1]);
        // Passed closely on a trip, it still must not stop the picture.
        expect(look(10, [])).toEqual([false, 1, 1]);
        ready = true;
        expect(look(100)).toEqual([true, 0, 0]);
        ready = false;
        expect(look(10)).toEqual([true, 0, 0]);
        // Once drawn it is ready, whoever prepared it.
        expect(look(100, [])).toEqual([true, 0, 0]);
        disposeObject3D(mars); disposeObject3D(detail.glints); assets.dispose();
    });
});

it('gives every listed moon ground of its own and leaves Titan under its haze', () => {
    for (const name of ['Io', 'Europa', 'Iapetus', 'Triton', 'Mimas']) {
        const moon = new Moon({ name });
        expect(SURFACES[name]).toBeDefined();
        expect(moon.material.colorNode).not.toBeNull();
        disposeObject3D(moon);
    }
    expect(new Moon({ name: 'Titan', clouded: true }).material.colorNode).toBeNull();
});
