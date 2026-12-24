import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createSceneController, type SceneOptions } from '../core/SceneController';
import { SceneAssets } from '../core/SceneAssets';
import { SystemManager, SystemId } from '../core/SystemManager';

const probe = vi.hoisted(() => ({ camera: null as THREE.PerspectiveCamera | null, frame: null as FrameRequestCallback | null, now: 1000, disposed: false }));
class FakeRenderer {
    domElement = document.createElement('canvas');
    shadowMap = { enabled: false, type: 0 };
    autoClear = true;
    toneMappingExposure = 1;
    backend = {};
    info = { autoReset: true, reset() {}, render: { drawCalls: 0, triangles: 0 }, memory: { geometries: 0, textures: 0, programs: 0 } };
    setSize() {}
    setPixelRatio() {}
    setRenderTarget() {}
    initTexture() {}
    depth = false;
    setClearColor() {}
    getPixelRatio() { return 1; }
    getDrawingBufferSize(size: THREE.Vector2) { return size.set(64, 32); }
    render(scene: THREE.Object3D, camera: THREE.Camera) {
        scene.updateMatrixWorld(true); camera.updateMatrixWorld(true);
        if (camera instanceof THREE.PerspectiveCamera) probe.camera = camera;
    }
    async compileAsync() {}
    async dispose() { probe.disposed = true; }
}
const create = (settings: SceneOptions) => createSceneController(mount, settings, new FakeRenderer() as unknown as WebGPURenderer);

let mount: HTMLDivElement;
let controller: ReturnType<typeof createSceneController> | undefined;
let options: SceneOptions;
beforeEach(() => {
    probe.now = 1000; probe.disposed = false; probe.camera = null; probe.frame = null;
    vi.spyOn(performance, 'now').mockImplementation(() => probe.now);
    vi.stubGlobal('requestAnimationFrame', (frame: FrameRequestCallback) => { probe.frame = frame; return 1; });
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    vi.spyOn(SceneAssets.prototype, 'loadTexture').mockImplementation(() => new THREE.Texture());
    vi.spyOn(SceneAssets.prototype, 'loadBuffer').mockImplementation(() => {});
    vi.spyOn(SceneAssets.prototype, 'loadModel').mockImplementation(async () => ({ scene: new THREE.Group(), scenes: [], animations: [] }) as never);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ clearRect() {}, fillRect() {}, createRadialGradient: () => ({ addColorStop() {} }) } as never);
    mount = document.createElement('div'); document.body.append(mount);
    options = {
        quality: 'low', showLabels: true, timeScale: 1, paused: false, darkSideFill: 0.15, diagnostics: false,
        epoch: Date.parse('2026-10-20') / 1000, showOrbits: true, fiction: true, autoExposure: true, adaptive: false,
        onDate: vi.fn(), onAssets: vi.fn(), onError: vi.fn(), onEntities: vi.fn(), onSpeed: vi.fn(), onLockedInfo: vi.fn(),
        onNearest: vi.fn(), onSystem: vi.fn(), onLock: vi.fn(), onClosePanels: vi.fn(() => false), onToggleLabels: vi.fn(), onToggleHUD: vi.fn(), onPerformance: vi.fn(),
    };
});
afterEach(() => { controller?.dispose(); controller = undefined; mount.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
function step() { probe.now += 16; probe.frame!(probe.now); }

it('keeps nearest distance available while locked on an object', async () => {
    controller = create(options);
    await Promise.resolve();
    for (let i = 0; i < 20; i++) step();
    const earth = vi.mocked(options.onEntities).mock.lastCall![0].find(entity => entity.label === 'Earth')!;
    controller.lock(earth);
    for (let i = 0; i < 20; i++) step();
    expect(options.onLockedInfo).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Earth' }));
    expect(options.onNearest).toHaveBeenLastCalledWith(expect.objectContaining({ name: 'Earth', distance: expect.any(Number) }));
});

async function startLocked(label: string) {
    controller = create({ ...options, paused: true }); await Promise.resolve(); step();
    const start = probe.camera!.position.clone();
    const world = vi.mocked(options.onEntities).mock.lastCall![0].find(entity => entity.label === label)!;
    controller.lock(world);
    return { start, world, gap: () => probe.camera!.position.distanceTo(world.mesh.getWorldPosition(new THREE.Vector3())) / world.radius };
}

it('flies to a selected world instead of cutting to it, and can be steered on the way', async () => {
    const { start, gap } = await startLocked('Mars');
    step();
    expect(probe.camera!.position.distanceTo(start)).toBeLessThan(0.001);
    expect(gap()).toBeGreaterThan(1000);
    const canvas = mount.querySelector('canvas')!;
    canvas.setPointerCapture = vi.fn();
    const pointer = (type: string, clientX: number) => canvas.dispatchEvent(Object.assign(new MouseEvent(type, { clientX, button: 0, bubbles: true }), { pointerId: 1, isPrimary: true }));
    pointer('pointerdown', 0); pointer('pointermove', 100); pointer('pointerup', 100);
    // The route is direct, whatever else the scene contains.
    const last = probe.camera!.position.clone(); let travelled = 0;
    for (let i = 0; i < 400; i++) { step(); travelled += last.distanceTo(probe.camera!.position); last.copy(probe.camera!.position); }
    expect(travelled).toBeLessThan(start.distanceTo(probe.camera!.position) * 1.01);
    expect(gap()).toBeCloseTo(3, 1);
    expect(options.onLock).toHaveBeenLastCalledWith(expect.objectContaining({ label: 'Mars' }));
});

it('sets the date of a visit and arrives where the world is on that day', async () => {
    const { world, gap } = await startLocked('Halley');
    const before = world.mesh.position.length();
    controller!.visit(world, Date.parse('1986-03-01') / 1000, { wide: true });
    for (let i = 0; i < 500; i++) step();
    expect(world.mesh.position.length()).toBeLessThan(before / 20);
    // Far enough back for the tails.
    expect(gap() * world.radius).toBeCloseTo(world.wide!.radius() * 3, 1);
    controller!.lock(world);
    for (let i = 0; i < 500; i++) step();
    expect(gap()).toBeCloseTo(3, 1);
});

it('hands over in mid-flight when a movement key is pressed', async () => {
    const { start, gap } = await startLocked('Mars');
    for (let i = 0; i < 240; i++) step();
    const before = probe.camera!.position.clone();
    expect(before.distanceTo(start)).toBeGreaterThan(0.1);
    controller!.key('KeyS', true); step(); controller!.key('KeyS', false);
    expect(options.onLock).toHaveBeenLastCalledWith(null);
    expect(probe.camera!.position.distanceTo(before)).toBeLessThan(1e-6);
    for (let i = 0; i < 300; i++) step();
    expect(gap()).toBeGreaterThan(100);
});

it('reports a trip while it lasts, and can skip to its end', async () => {
    options.onTravel = vi.fn();
    const { gap } = await startLocked('Neptune');
    for (let i = 0; i < 100; i++) step();
    const trip = vi.mocked(options.onTravel).mock.lastCall![0]!;
    expect(trip).toMatchObject({ name: 'Neptune' });
    expect(gap()).toBeGreaterThan(100);
    controller!.skipTrip(); step();
    expect(gap()).toBeCloseTo(3, 1);
    expect(options.onTravel).toHaveBeenLastCalledWith(null);
});

it('visits a world that is clicked, but not one that a drag ends on', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { world } = await startLocked('Jupiter');
    controller!.lock(world, { wide: true });
    for (let i = 0; i < 5; i++) step();
    const inView = ({ mesh }: { mesh: THREE.Object3D }) => { const at = mesh.getWorldPosition(new THREE.Vector3()).project(probe.camera!); return Math.abs(at.x) < 0.9 && Math.abs(at.y) < 0.9 && Math.abs(at.z) < 1; };
    const moon = vi.mocked(options.onEntities).mock.lastCall![0].find(entity => entity.mesh.parent === world.mesh && inView(entity))!;
    const place = moon.mesh.getWorldPosition(new THREE.Vector3()).project(probe.camera!);
    const canvas = mount.querySelector('canvas')!; canvas.setPointerCapture = vi.fn();
    const x = (place.x + 1) / 2 * window.innerWidth, y = (1 - place.y) / 2 * window.innerHeight;
    const pointer = (type: string, clientX: number, clientY: number) => canvas.dispatchEvent(Object.assign(new MouseEvent(type, { clientX, clientY, button: 0, bubbles: true }), { pointerId: 1, isPrimary: true, pointerType: 'mouse' }));
    pointer('pointermove', x, y); step();
    expect(canvas.title).toBe(`Visit ${moon.label}`);
    pointer('pointerdown', x - 60, y); pointer('pointermove', x, y); pointer('pointerup', x, y);
    expect(options.onLock).toHaveBeenLastCalledWith(world);
    // The drag has turned the view, so look again.
    step();
    const now = moon.mesh.getWorldPosition(new THREE.Vector3()).project(probe.camera!), nowX = (now.x + 1) / 2 * window.innerWidth, nowY = (1 - now.y) / 2 * window.innerHeight;
    pointer('pointerdown', nowX, nowY); pointer('pointerup', nowX, nowY);
    expect(options.onLock).toHaveBeenLastCalledWith(moon);
});

it('moves closer as two fingers spread', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { gap } = await startLocked('Saturn'), canvas = mount.querySelector('canvas')!; canvas.setPointerCapture = vi.fn();
    const finger = (type: string, pointerId: number, clientX: number) => canvas.dispatchEvent(Object.assign(new MouseEvent(type, { clientX, button: 0, bubbles: true }), { pointerId, isPrimary: pointerId === 1, pointerType: 'touch' }));
    controller!.lock(vi.mocked(options.onEntities).mock.lastCall![0].find(entity => entity.label === 'Saturn')!, { wide: true });
    for (let i = 0; i < 5; i++) step();
    const before = gap();
    finger('pointerdown', 1, 100); finger('pointerdown', 2, 200); finger('pointermove', 2, 250);
    for (let i = 0; i < 200; i++) step();
    // Half as far apart again brings the surface half as near again.
    expect((gap() - 1) / (before - 1)).toBeCloseTo(1 / 1.5, 1);
});

it('arrives at once when motion should be reduced', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    const { gap } = await startLocked('Mars');
    expect(gap()).toBeCloseTo(3, 6);
});

it('holds distance steady with paused objects and a stopped turning jet, but updates it as objects orbit', () => {
    controller = create({ ...options, paused: true, jetEnabled: true });
    for (let i = 0; i < 20; i++) step();
    const initial = vi.mocked(options.onNearest).mock.lastCall![0];
    controller.key('KeyA', true);
    for (let i = 0; i < 120; i++) step();
    controller.key('KeyA', false);
    expect(options.onSpeed).toHaveBeenLastCalledWith(0);
    expect(options.onNearest).toHaveBeenLastCalledWith(initial);
    controller.configure({ ...options, paused: false, jetEnabled: true });
    for (let i = 0; i < 240; i++) step();
    expect(options.onSpeed).toHaveBeenLastCalledWith(0);
    expect(vi.mocked(options.onNearest).mock.lastCall![0]).not.toEqual(initial);
});

it('excludes hidden destinations from next-object navigation in astronomy-only mode', () => {
    controller = create(options); step();
    controller.configure({ ...options, fiction: false }); step();
    probe.camera!.position.copy(SystemManager.QUANTUMANIA_CENTER); step();
    expect(SystemManager.getInstance().currentSystem).toBe(SystemId.QUANTUMANIA);
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN', key: 'n' }));
    expect(options.onLock).not.toHaveBeenCalled();
    controller.resetView(); step();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN', key: 'n' }));
    const calls = vi.mocked(options.onLock).mock.calls;
    const selected = calls[calls.length - 1][0]!;
    expect(selected.system).toBe(SystemId.SOLAR_SYSTEM);
});

it('releases listeners, scene resources, renderer and mounted elements after a construction failure', () => {
    // Fail part of the way through building the world.
    vi.mocked(SceneAssets.prototype.loadTexture).mockImplementation(url => { if (url.includes('saturn')) throw new Error('No texture'); return new THREE.Texture(); });
    const add = vi.spyOn(window, 'addEventListener'), remove = vi.spyOn(window, 'removeEventListener');
    const assetsDispose = vi.spyOn(SceneAssets.prototype, 'dispose');
    const geometryDispose = vi.spyOn(THREE.BufferGeometry.prototype, 'dispose');
    const docRemove = vi.spyOn(document, 'removeEventListener');
    expect(() => create(options)).toThrow('No texture');
    const handlers = add.mock.calls.filter(([name]) => ['keydown', 'keyup', 'blur', 'wheel'].includes(name));
    expect(handlers).toHaveLength(4);
    handlers.forEach(([name, listener]) => expect(remove).toHaveBeenCalledWith(name, listener));
    expect(docRemove).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
    expect(probe.disposed).toBe(true);
    expect(assetsDispose).toHaveBeenCalledOnce();
    expect(geometryDispose).toHaveBeenCalled();
    expect(mount.childElementCount).toBe(0);
    expect(probe.frame).toBeNull();
});

it('suppresses queued updates and clears mounted resources when setup fails after world creation', async () => {
    vi.stubGlobal('requestAnimationFrame', () => { throw new Error('RAF unavailable'); });
    expect(() => create(options)).toThrow('RAF unavailable');
    await Promise.resolve();
    expect(options.onEntities).not.toHaveBeenCalled();
    expect(probe.disposed).toBe(true);
    expect(mount.childElementCount).toBe(0);
});

it('enters jet mode without loading other models, releases controls on blur and exits for object navigation', async () => {
    options.onJetEnabled = vi.fn();
    options.onJetStatus = vi.fn();
    controller = create(options); step();
    await Promise.resolve();
    expect(SceneAssets.prototype.loadModel).not.toHaveBeenCalled();
    controller.configure({ ...options, jetEnabled: true });
    step();
    expect(options.onJetEnabled).toHaveBeenLastCalledWith(true);
    expect(SceneAssets.prototype.loadModel).toHaveBeenCalledWith('/models/Jet.glb');
    expect(document.activeElement).toBe(mount.querySelector('canvas'));
    controller.key('ShiftLeft', true);
    controller.key('KeyW', true);
    for (let i = 0; i < 40; i++) step();
    expect(vi.mocked(options.onSpeed).mock.lastCall![0]).toBeGreaterThan(0.3);
    window.dispatchEvent(new Event('blur'));
    for (let i = 0; i < 24; i++) step();
    expect(options.onSpeed).toHaveBeenLastCalledWith(0);
    const earth = vi.mocked(options.onEntities).mock.lastCall![0].find(entity => entity.label === 'Earth')!;
    controller.lock(earth); step();
    expect(options.onJetEnabled).toHaveBeenLastCalledWith(false);
    expect(options.onLock).toHaveBeenLastCalledWith(earth);
});

it('keeps existing movement, roll, boost and spawn shortcuts active after panel-button clicks', () => {
    options.onJetEnabled = vi.fn();
    controller = create(options); step();
    controller.configure({ ...options, jetEnabled: true }); step();
    const panel = document.createElement('div'); panel.dataset.ui = '';
    const button = document.createElement('button'); panel.append(button); mount.append(panel); button.focus();
    const key = (type: string, code: string, target: HTMLElement = button) => {
        const event = new KeyboardEvent(type, { code, bubbles: true, cancelable: true });
        target.dispatchEvent(event);
        return event;
    };
    const start = probe.camera!.quaternion.clone();
    key('keydown', 'ShiftLeft');
    expect(document.activeElement).toBe(button);
    key('keyup', 'ShiftLeft');
    expect(key('keydown', 'KeyQ').defaultPrevented).toBe(true);
    key('keydown', 'KeyW');
    key('keydown', 'ShiftLeft');
    for (let i = 0; i < 40; i++) step();
    expect(probe.camera!.quaternion.angleTo(start)).toBeGreaterThan(0.1);
    expect(vi.mocked(options.onSpeed).mock.lastCall![0]).toBeGreaterThan(0.3);
    key('keyup', 'KeyQ'); key('keyup', 'ShiftLeft'); key('keyup', 'KeyW');
    for (let i = 0; i < 15; i++) step();
    expect(vi.mocked(options.onSpeed).mock.lastCall![0]).toBeGreaterThan(0);
    key('keydown', 'KeyS');
    for (let i = 0; i < 180; i++) step();
    key('keyup', 'KeyS');
    expect(options.onSpeed).toHaveBeenLastCalledWith(100);
    step(); key('keydown', 'KeyS');
    for (let i = 0; i < 180; i++) step();
    key('keyup', 'KeyS');
    expect(options.onSpeed).toHaveBeenLastCalledWith(0);
    // Space and Enter keep their native button behavior.
    expect(key('keydown', 'Space').defaultPrevented).toBe(false);
    expect(key('keydown', 'Enter').defaultPrevented).toBe(false);
    key('keydown', 'KeyJ');
    expect(options.onJetEnabled).toHaveBeenLastCalledWith(false);
});

it('allows flight letters from settings sliders while preserving slider arrows and text editing', () => {
    controller = create(options); step();
    controller.configure({ ...options, jetEnabled: true }); step();
    const range = document.createElement('input'); range.type = 'range'; mount.append(range); range.focus();
    const steer = new KeyboardEvent('keydown', { code: 'KeyD', bubbles: true, cancelable: true });
    range.dispatchEvent(steer);
    expect(steer.defaultPrevented).toBe(true);
    range.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyD', bubbles: true }));
    const arrow = new KeyboardEvent('keydown', { code: 'ArrowLeft', bubbles: true, cancelable: true });
    range.dispatchEvent(arrow);
    expect(arrow.defaultPrevented).toBe(false);
    const text = document.createElement('input'); mount.append(text); text.focus();
    const typing = new KeyboardEvent('keydown', { code: 'KeyW', bubbles: true, cancelable: true });
    text.dispatchEvent(typing);
    expect(typing.defaultPrevented).toBe(false);
    const forward = probe.camera!.quaternion.clone();
    for (let i = 0; i < 15; i++) step();
    expect(probe.camera!.quaternion.angleTo(forward)).toBeLessThan(1e-6);
});

it('holds boost cruise after Shift release and clears it when the window loses focus', () => {
    options.onJetFlight = vi.fn();
    controller = create(options); step();
    controller.configure({ ...options, jetEnabled: true }); step();
    controller.key('ShiftLeft', true);
    for (let i = 0; i < 60; i++) step();
    controller.key('ShiftLeft', false);
    for (let i = 0; i < 12; i++) step();
    const held = vi.mocked(options.onSpeed).mock.lastCall![0];
    expect(held).toBeGreaterThan(1000);
    for (let i = 0; i < 60; i++) step();
    expect(options.onSpeed).toHaveBeenLastCalledWith(held);
    expect(options.onJetFlight).toHaveBeenLastCalledWith(expect.objectContaining({ boosting: true, throttle: 1 }));
    window.dispatchEvent(new Event('blur'));
    for (let i = 0; i < 12; i++) step();
    expect(options.onSpeed).toHaveBeenLastCalledWith(0);
});
