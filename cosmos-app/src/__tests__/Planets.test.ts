import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { sunlitArrival } from '../core/ArrivalView';
import { localLightUniforms, updateLocalLight } from '../core/LocalLight';
import { UNITS_PER_AU, kmToUnits } from '../core/PhysicalScale';
import { SceneAssets } from '../core/SceneAssets';
import { installSolarOcclusion } from '../core/SolarOcclusion';
import { addCrateredGround, addLimbDarkening, groundSeed } from '../materials/PlanetSurface';
import { AIR, Atmosphere } from '../objects/common/Atmosphere';
import { PlanetRings, bandProfile } from '../objects/common/PlanetRings';
import { Saturn } from '../objects/solar/Saturn';

const render = (mesh: THREE.Mesh, camera: THREE.Camera) => mesh.onBeforeRender(null!, null!, camera, null!, null!, null!);

describe('planet lighting', () => {
    it('keeps camera and Sun directions exact far from the origin, inside a rotated and flattened frame', () => {
        const radius = kmToUnits(6378), mesh = new THREE.Object3D(), camera = new THREE.PerspectiveCamera();
        mesh.position.set(30 * UNITS_PER_AU, 0, 0); mesh.rotation.y = Math.PI / 2; mesh.scale.y = 0.9;
        camera.position.copy(mesh.position).add(new THREE.Vector3(0, radius * 0.9 * 3, 0));
        mesh.updateMatrixWorld(); camera.updateMatrixWorld();
        const light = localLightUniforms();
        updateLocalLight(light, mesh, camera, radius);
        // Three polar radii above the pole, even though the pole is closer to the centre.
        expect(light.uCamera.value.distanceTo(new THREE.Vector3(0, 3, 0))).toBeLessThan(1e-6);
        expect(light.uSun.value.distanceTo(new THREE.Vector3(0, 0, -1))).toBeLessThan(1e-6);
        expect(light.uSunlight.value).toBeCloseTo(5 / 900);
    });

    it('draws the far side of an atmosphere once the camera is inside it', () => {
        const air = new Atmosphere(1, { scaleHeightKm: 100, topKm: 74798.93535, haze: [0.1, 0.1, 0.1] });
        const camera = new THREE.PerspectiveCamera();
        const at = (z: number) => { camera.position.set(0, 0, z); camera.updateMatrixWorld(); render(air, camera); return air.material.side; };
        expect(at(3)).toBe(THREE.FrontSide);
        expect(air.material.depthTest).toBe(true);
        expect(at(1.05)).toBe(THREE.BackSide);
        expect(air.material.depthTest).toBe(false);
        expect(at(3)).toBe(THREE.FrontSide);
    });

    it('adds eclipses without discarding a material’s own shader edits or render hook', () => {
        const material = new THREE.MeshStandardMaterial();
        addLimbDarkening(material, 0.3);
        addCrateredGround(material, 2, groundSeed('Io'));
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(1), material), hook = vi.fn();
        mesh.onBeforeRender = hook;
        installSolarOcclusion(mesh, []);
        const shader = { ...THREE.ShaderLib.standard, uniforms: {} as Record<string, unknown> };
        material.onBeforeCompile(shader as never, null!);
        expect(shader.fragmentShader).toContain('solarVisibility()');
        expect(shader.fragmentShader).toContain('uLimb);');
        expect(shader.fragmentShader).toContain('craters(ground');
        expect(Object.keys(shader.uniforms)).toEqual(expect.arrayContaining(['uLimb', 'uGroundRadius', 'uSolarRelative']));
        for (const key of ['limb', 'craters', 'solar-occlusion']) expect(material.customProgramCacheKey()).toContain(key);
        render(mesh, new THREE.PerspectiveCamera());
        expect(hook).toHaveBeenCalledTimes(1);
    });

    it('eclipses atmospheres but leaves rings to their own shadow', () => {
        const air = new Atmosphere(1, AIR.EARTH);
        installSolarOcclusion(air, []);
        expect(air.material.fragmentShader).toContain('uOccluders[8]');
        expect(air.material.fragmentShader).not.toContain('float solarVisibility() { return 1.0; }');
        const rings = new PlanetRings(1, 0.9, { innerKm: 1, outerKm: 2, profile: new THREE.Texture() });
        const before = rings.onBeforeRender;
        installSolarOcclusion(rings, []);
        expect(rings.onBeforeRender).toBe(before);
    });
});

it('arrives over the sunlit side of a world, with its terminator in view', () => {
    const position = new THREE.Vector3(-3, 0.4, 5).multiplyScalar(UNITS_PER_AU);
    const phase = THREE.MathUtils.radToDeg(sunlitArrival(position)!.angleTo(position.clone().negate()));
    expect(phase).toBeGreaterThan(35);
    expect(phase).toBeLessThan(65);
    expect(sunlitArrival(new THREE.Vector3())).toBeNull();
});

describe('ring profiles', () => {
    it('keeps ringlets that are narrower than one texel', () => {
        const data = bandProfile(40000, 64000, new THREE.Color(0xffffff), [{ fromKm: 50000, toKm: 50001, opacity: 1 }]).image.data as Uint8Array;
        const opaque = Array.from({ length: 2048 }, (_, index) => data[index * 4 + 3]).filter(alpha => alpha === 255);
        expect(opaque).toHaveLength(1);
        expect(data[Math.floor(10000 / 24000 * 2048) * 4 + 3]).toBe(255);
    });

    it('lies in Saturn’s equator and casts its shadow in the same frame', () => {
        const assets = new SceneAssets();
        vi.spyOn(assets, 'loadTexture').mockReturnValue(new THREE.Texture());
        const saturn = new Saturn(assets), rings: PlanetRings[] = [];
        saturn.traverse(object => { if (object instanceof PlanetRings) rings.push(object); });
        expect(rings).toHaveLength(1);
        const box = new THREE.Box3().setFromObject(rings[0]);
        expect(box.max.y - box.min.y).toBeLessThan(1e-9);
        expect(box.max.x / saturn.radius).toBeCloseTo(141120 / 60268, 1);
        assets.dispose(); vi.restoreAllMocks();
    });
});
