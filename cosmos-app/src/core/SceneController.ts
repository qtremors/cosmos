import { MIN_DATE, MAX_DATE } from './Ephemeris';
import { WarmUp } from './WarmUp';
import { isDetailed } from './WorldDetail';
import { createWorld } from './World';
import { FrameProfiler, resourceEstimates, type PerformanceSnapshot } from './Performance';
import { orbitalSpeedKmS } from './OrbitalMechanics';
import * as THREE from 'three';
import type { WebGPURenderer } from 'three/webgpu';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { Cosmos } from './SDK';
import { SystemManager, SystemId } from './SystemManager';
import {
    LockTarget,
    createInputState,
    updateInputKey,
    pollGamepad,
    applyInputToCamera,
    lockOffset,
} from './InputHandler';
import { EntityCategory, type EntityInfo } from './Entity';
import { startAnimationLoop, disposeObject3D } from './SceneLifecycle';
import { SceneAssets, type AssetStatus } from './SceneAssets';
import { QUALITY_PRESETS, type QualityLevel } from './Quality';
import { simulationDistanceToKm, VISIBILITY } from './Simulation';
import { RadarBlips } from './RadarBlips';
import { AdaptiveResolution } from './AdaptiveResolution';
import { setDrawingSize } from './ScreenSize';
import { Journey, type Destination, type Obstacle } from './Journey';
import { Pace } from './Pace';
import { Picker } from './Picking';
import { detailUniform } from './Detail';
import { LabelOcclusion } from './LabelOcclusion';
import { OpeningView } from './OpeningView';
import { sunlitArrival } from './ArrivalView';
import { sceneExposure } from './Lighting';
import { setDisplayExposure } from './DisplayReferred';
import { PostProcessing } from './PostProcessing';
import { describeGraphics } from './Renderer';
import { JetFlight, type JetFlightState } from './JetFlight';
import type { JetStatus } from './JetConfig';


export interface LockedInfo {
    name: string; orbitalSpeed: number; refDist: number; refName: string; showOrbitalSpeed: boolean; viewDistanceKm: number;
}
export interface SceneSettings {
    jetEnabled?: boolean;
    quality: QualityLevel; showLabels: boolean; timeScale: number; paused: boolean; darkSideFill: number; diagnostics: boolean; epoch: number; showOrbits: boolean; fiction: boolean; autoExposure: boolean;
    /** Draw fewer pixels while motion would otherwise be uneven. */
    adaptive: boolean;
}
export interface SceneOptions extends SceneSettings {
    onJetEnabled?: (enabled: boolean) => void;
    onJetStatus?: (status: JetStatus) => void;
    onJetFlight?: (state: JetFlightState) => void;
    onDate: (date: string) => void;
    onAssets: (status: AssetStatus) => void;
    onError: (error: string) => void;
    onEntities: (entities: EntityInfo[]) => void;
    onSpeed: (speed: number) => void;
    onLockedInfo: (info: LockedInfo | null) => void;
    onNearest: (nearest: { name: string; distance: number } | null) => void;
    onSystem: (name: string) => void;
    onLock: (entity: EntityInfo | null) => void;
    /** Called often on a trip, and with null at its end. */
    onTravel?: (trip: Trip | null) => void;
    /** Put away open panels. Returns whether there were any. */
    onClosePanels: () => boolean;
    onToggleLabels: () => void;
    onToggleHUD: () => void;
    onPerformance: (snapshot: PerformanceSnapshot) => void;
}
/** A trip under way. */
export interface Trip { name: string; progress: number }
/** Degrees by which the view widens between worlds, which makes speed felt. */
const WIDENING = 9;

/** A press this short, in milliseconds, that moves less than this many pixels, is a click. */
const CLICK_TIME = 400, CLICK_SLACK = 6;
/** Zoom speed that makes a world grow as far as two fingers have spread. */
const PINCH = 75;

/** How to look at a destination: with its surroundings, from the direction of the Sun, or from that of another world. */
export interface View { wide?: boolean; noon?: boolean; from?: string }

/** Shortest frame, in milliseconds, while another window is in use: about 30 per second. */
const BACKGROUND_FRAME = 30;

export type SceneController = ReturnType<typeof createSceneController>;

export { createRenderer } from './Renderer';

/** Owns the renderer it is given, simulation, inputs, assets and teardown independently of React. */
export function createSceneController(mount: HTMLDivElement, options: SceneOptions, renderer: WebGPURenderer) {
    const cleanup: (() => void)[] = [() => { void renderer.dispose(); }];
    try {
        const controller = initializeSceneController(mount, options, renderer, cleanup);
        cleanup.length = 0;
        return controller;
    } catch (error) {
        for (const release of cleanup.reverse()) {
            try { release(); } catch { /* Preserve the original initialization error. */ }
        }
        throw error;
    }
}

function initializeSceneController(mount: HTMLDivElement, options: SceneOptions, renderer: WebGPURenderer, cleanup: (() => void)[]) {
    let disposed = false;
    cleanup.push(() => { disposed = true; });
    const cell = <T,>(current: T) => ({ current });
    const mountRef = cell(mount);
    const qualityRef = cell(options.quality);
    const showOrbitsRef = cell(options.showOrbits);
    const fictionRef = cell(options.fiction);
    const autoExposureRef = cell(options.autoExposure);
    let epoch = options.epoch;
    let simTime = epoch;
    const minTime = Date.parse(MIN_DATE) / 1000;
    const maxTime = Date.parse(MAX_DATE) / 1000;
    const showLabelsRef = cell(options.showLabels);
    const timeScaleRef = cell(options.timeScale);
    const isPausedRef = cell(options.paused);
    const labelRendererRef = cell<CSS2DRenderer | null>(null);
    const cameraRef = cell<THREE.PerspectiveCamera | null>(null);
    const entitiesRef = cell<EntityInfo[]>([]);
    const adaptiveRef = cell(options.adaptive);
    const resolution = new AdaptiveResolution();
    const lockRef = cell<LockTarget | null>(null);
    const lastLockPosition = new THREE.Vector3();
    const inputRef = cell(createInputState());
    const keyboardCodes = new Set<string>();
    const touchCodes = new Set<string>();
    const setKey = (code: string, pressed: boolean, source = touchCodes) => {
        if (pressed) source.add(code); else source.delete(code);
        updateInputKey(inputRef.current, code, keyboardCodes.has(code) || touchCodes.has(code));
    };
    const darkSideFillRef = cell(options.darkSideFill);
    const diagnosticsRef = cell(options.diagnostics);
    const profiler = new FrameProfiler();
    let profileElapsed = 0;
    const lastWallUpdate = cell(performance.now());
    const zoomVelocity = cell(0);
    const isDragging = cell(false);
    const lastMouse = cell({ x: 0, y: 0 });
    const mouseDelta = cell({ x: 0, y: 0 });
    const lastCameraPos = cell(new THREE.Vector3());
    const teleportIndexRef = cell(0);
    const retryAssetsRef = cell(() => {});
    const jet = new JetFlight(options.onJetStatus);
    cleanup.push(() => jet.dispose());
    let jetEnabled = false;
    let opening: OpeningView | null = null;
    let journey: Journey | null = null;
    /** What the present trip leads to: its name, and the worlds that come into view there. */
    let heading: { name: string; worlds: THREE.Object3D[] } | null = null;
    const pace = new Pace();
    let tripReported = 0;
    let obstacles: Obstacle[] = [];
    const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const setJetEnabled = (enabled: boolean) => {
        if (jetEnabled === enabled || !cameraRef.current) return;
        jetEnabled = enabled;
        opening?.leave();
        journey = null;
        resetInput();
        if (enabled) {
            unlockCamera();
            cameraRef.current.fov = Cosmos.CONTROLS.FOV_DEFAULT;
            jet.enter(cameraRef.current);
            void jet.load(assets);
        } else jet.leave(cameraRef.current);
        options.onJetEnabled?.(enabled);
        options.onJetFlight?.({ throttle: 0, boosting: false });
        mount.querySelector('canvas')?.focus();
        lastCameraPos.current.copy(cameraRef.current.position);
        setCameraSpeed(0);
    };
    const { onAssets: setAssetStatus, onError: setSceneError, onEntities: setEntities,
        onSpeed: setCameraSpeed, onLockedInfo: setLockedInfo, onNearest: setNearestObject,
        onSystem: setCurrentSystem, onLock: setLockedEntity, onClosePanels: closePanels } = options;
    /** Set off for a destination, or appear there at once when motion should be reduced. */
    const depart = (camera: THREE.PerspectiveCamera, destination: Destination, name: string) => {
        camera.up.set(0, 1, 0);
        heading = { name, worlds: destination.mesh ? detail.family(destination.mesh) : [] };
        tripReported = 0;
        pace.reset();
        journey = new Journey(camera, destination, obstacles.filter(({ mesh }) => mesh.visible), renderer.toneMappingExposure);
        if (!reducedMotion()) return;
        journey.finish(); journey.update(0); journey = null;
    };
    let pendingVisit: { entity: EntityInfo; view: View } | null = null;
    /** Get a likely destination ready, so that a trip there can begin at once. */
    const prepare = ({ mesh }: EntityInfo) => {
        detail.prepare(detail.family(mesh));
        warmUp.hurry(mesh);
    };
    const lockOnTarget = (entity: EntityInfo, { wide = false, noon = false, from }: View = {}) => {
        pendingVisit = null;
        setJetEnabled(false);
        const { mesh, radius } = entity;
        const camera = cameraRef.current;
        if (!camera) return;
        prepare(entity);
        if (mesh === alienX) void alienX.prepare();
        opening?.leave();
        resetInput();
        const targetPos = mesh.getWorldPosition(new THREE.Vector3());
        lastLockPosition.copy(targetPos);
        const world = entity.system === SystemId.SOLAR_SYSTEM && !entity.isSystemProxy && entity.category !== EntityCategory.EASTER_EGG;
        const elsewhere = entities.find(({ label }) => label === from)?.mesh.getWorldPosition(new THREE.Vector3()).sub(targetPos);
        const relative = entity.viewDirection?.clone() ?? elsewhere ?? (world ? sunlitArrival(targetPos, noon ? 14 : wide && entity.category === EntityCategory.COMET ? 78 : undefined) : null) ?? camera.position.clone().sub(targetPos);
        const distance = Math.max(relative.length(), 1e-6);
        lockRef.current = {
            mesh,
            entityId: entity.id,
            closest: entity.closest,
            distance: (wide && entity.wide ? entity.wide.radius() : radius) * (entity.system === SystemId.QUANTUMANIA ? 1.5 : Cosmos.CAMERA.LOCK_DISTANCE_MULTIPLIER),
            isTop: false,
            theta: Math.atan2(relative.x, relative.z),
            phi: Math.asin(THREE.MathUtils.clamp(relative.y / distance, -1, 1)),
        };
        const lock = lockRef.current;
        depart(camera, { mesh, offset: out => lockOffset(lock, out) }, entity.label);
        lastCameraPos.current.copy(camera.position); setCameraSpeed(0);
        setLockedEntity(entity);
        closePanels();
        mountRef.current?.querySelector('canvas')?.focus();
    };

    const unlockCamera = () => {
        journey = null;
        lockRef.current = null;
        setLockedEntity(null);
    };

    const toggleTopView = (camera: THREE.PerspectiveCamera) => {
        opening?.leave();
        if (lockRef.current?.mesh) {
            lockRef.current.isTop = !lockRef.current.isTop;
        } else {
            // Not quite straight down, which leaves no doubt about which way is up.
            depart(camera, { mesh: null, offset: out => out.set(0, 1000, 1) }, 'the view from above');
        }
    };

    const resetView = () => {
        const camera = cameraRef.current;
        if (!camera) return;
        setJetEnabled(false);
        opening?.leave();
        unlockCamera();
        resetInput();
        statsElapsed = movedFor = 0;
        depart(camera, { mesh: null, offset: out => out.set(0, 500, 800) }, 'the Solar System');
        lastCameraPos.current.copy(camera.position);
        setCameraSpeed(0);
        closePanels();
        mount.querySelector('canvas')?.focus();
        profiler.reset();
    };

    const assets = new SceneAssets(setAssetStatus);
    cleanup.push(() => assets.dispose());
    const post = new PostProcessing();
    cleanup.push(() => post.dispose());
    const resetInput = () => {
        inputRef.current = createInputState();
        keyboardCodes.clear(); touchCodes.clear();
        jet.halt();
        isDragging.current = false;
        mouseDelta.current.x = mouseDelta.current.y = 0;
        zoomVelocity.current = 0;
    };
    const handleVisibility = () => { if (document.hidden) resetInput(); profiler.reset(); lastWallUpdate.current = performance.now(); };
    const handleKeyDown = (e: KeyboardEvent) => {
        if (e.defaultPrevented) return;
        const target = e.target;
        const flightKey = ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyR', 'KeyF', 'KeyQ', 'KeyE', 'ShiftLeft', 'ShiftRight', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code);
        const editing = target instanceof HTMLElement && target.closest('input, textarea, select, [contenteditable="true"]');
        const rangeFlightKey = target instanceof HTMLInputElement && target.type === 'range'
            && (flightKey || e.code === 'KeyJ') && !e.code.startsWith('Arrow');
        if (editing && !rangeFlightKey) return;
        if (e.code === 'Home') { e.preventDefault(); resetView(); return; }
        if (e.key === 'Escape') {
            if (closePanels()) return;
            if (jetEnabled) setJetEnabled(false);
            else unlockCamera();
            return;
        }
        const inUI = target instanceof HTMLElement && target.closest('[data-ui]');
        // Buttons keep native Space/Enter activation; flight keys still work after panel clicks.
        if (inUI && !rangeFlightKey && !flightKey && !['KeyJ', 'KeyH', 'KeyL', 'KeyN', 'KeyT'].includes(e.code)) return;
        if (e.code === 'KeyJ' && !e.repeat) { e.preventDefault(); setJetEnabled(!jetEnabled); return; }
        setKey(e.code, true, keyboardCodes);
        if (flightKey && !e.code.startsWith('Shift') && inUI && target instanceof HTMLButtonElement) renderer.domElement.focus();
        if (flightKey) e.preventDefault();

        if (e.code === 'KeyN' && !e.repeat) {
            e.preventDefault();

            // Get entities for current system (excluding proxies)
            const manager = SystemManager.getInstance();
            const activeSystem = manager.currentSystem;

            const systemEntities = entitiesRef.current.filter(ent =>
                ent.system === activeSystem && !ent.isSystemProxy && (fictionRef.current || (ent.system === SystemId.SOLAR_SYSTEM && ent.category !== EntityCategory.EASTER_EGG))
            );

            if (systemEntities.length > 0) {
                teleportIndexRef.current = (teleportIndexRef.current + 1) % systemEntities.length;
                const target = systemEntities[teleportIndexRef.current];

                if (target && target.mesh) {
                    lockOnTarget(target);
                }
            }
            return;
        }

        if (e.repeat) return;
        if (e.key.toLowerCase() === 'l') options.onToggleLabels();
        if (e.key.toLowerCase() === 'h') options.onToggleHUD();
        if (e.key.toLowerCase() === 't' && cameraRef.current) {
            setJetEnabled(false);
            toggleTopView(cameraRef.current);
        }
    };



    const handleKeyUp = (e: KeyboardEvent) => {
        setKey(e.code, false, keyboardCodes);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', resetInput);
    document.addEventListener('visibilitychange', handleVisibility);
    cleanup.push(() => {
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
        window.removeEventListener('blur', resetInput);
        document.removeEventListener('visibilitychange', handleVisibility);
    });

    // --- MOUSE WHEEL (Momentum Zoom) ---
    const handleWheel = (e: WheelEvent) => {
        // Don't capture wheel events inside radar panels (allow scrolling)
        const target = e.target as HTMLElement;
        if (target.closest('[data-ui]')) {
            return;
        }

        e.preventDefault();
        const dir = e.deltaY > 0 ? 1 : -1;
        const force = e.shiftKey ? 20.0 : 5.0;
        zoomVelocity.current += dir * force;
    };
    window.addEventListener('wheel', handleWheel, { passive: false });
    cleanup.push(() => window.removeEventListener('wheel', handleWheel));

    const scene = new THREE.Scene();
    cleanup.push(() => disposeObject3D(scene));
    scene.background = new THREE.Color(0x000000);

    const camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.001, 300000);
    cameraRef.current = camera;

    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = true;

    // LABELS
    const labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(window.innerWidth, window.innerHeight);
    labelRenderer.domElement.style.position = 'absolute';
    labelRenderer.domElement.style.top = '0px';
    labelRenderer.domElement.style.pointerEvents = 'none';
    cleanup.push(() => mount.replaceChildren());
    mount.replaceChildren(renderer.domElement, labelRenderer.domElement);
    labelRendererRef.current = labelRenderer;

    camera.layers.enable(0);
    camera.layers.enable(1);
    camera.layers.enable(2);

    const {
        sun, sky, mercury, venus, earth, mars, jupiter, saturn, uranus, neptune, pluto,
        belt, kuiperBelt, trojans, dwarfPlanets, explorer, theKyln, solarHeliosphere, solarBeacon, quantumania, orbitPaths,
        alienX, blackHole, cosmicEntity, detail, streaks, renderWorld, entities,
    } = createWorld(scene, assets);
    scene.add(jet.scene);
    // The likeliest destinations come first, then what is met between them, and then smaller worlds.
    const detailed = entities.filter(({ mesh }) => isDetailed(mesh)), planets = detailed.filter(({ category }) => category === EntityCategory.PLANET);
    const comets = detailed.filter(({ category }) => category === EntityCategory.COMET), others = detailed.filter(entity => !planets.includes(entity) && !comets.includes(entity));
    const lit = (scene: THREE.Scene, objects: THREE.Object3D[]) => objects.map(object => ({ object, scene }));
    const meshes = (list: EntityInfo[]) => list.map(({ mesh }) => mesh);
    const warmUp = new WarmUp([
        ...lit(renderWorld.interstellar, [streaks]), ...lit(renderWorld.solar, [...meshes(planets), detail.glints, ...meshes(comets)]),
        // Seen from the outer planets. Quantumania is only a beacon as yet.
        ...lit(renderWorld.interstellar, [solarBeacon, blackHole]), ...lit(renderWorld.quantum, [quantumania]),
        ...lit(renderWorld.solar, [sun, belt, kuiperBelt, trojans, solarHeliosphere, orbitPaths[0], explorer, theKyln, ...meshes(others)]),
    ]);
    detail.drawable = world => warmUp.isReady(world);
    const worlds = entities.filter(entity => entity.system === SystemId.SOLAR_SYSTEM && !entity.isSystemProxy && entity.category !== EntityCategory.EASTER_EGG && 'radius' in entity.mesh)
        .map(({ mesh }) => ({ mesh, radius: Number((mesh as THREE.Object3D & { radius: number }).radius) }));
    const labelOcclusion = new LabelOcclusion(scene, worlds);
    obstacles = entities.filter(entity => !entity.isSystemProxy).map(({ mesh, radius }) => {
        const world = worlds.find(entry => entry.mesh === mesh);
        // Belts are mostly empty, and the radii of fictional places are viewing distances.
        return world ? { ...world, solid: true } : { mesh, radius, solid: false };
    });
    earth.update(simTime, camera);
    opening = new OpeningView(camera, earth, earth.radius, reducedMotion());
    cleanup.push(() => { quantumania.dispose(); cosmicEntity.dispose(); alienX.dispose(); blackHole.dispose(); sky.dispose(); });
    entitiesRef.current = entities;
    SystemManager.getInstance().updateCurrentSystem(camera.position);

    queueMicrotask(() => { if (!disposed) setEntities(entitiesRef.current.filter(entity => fictionRef.current || (entity.system === SystemId.SOLAR_SYSTEM && entity.category !== EntityCategory.EASTER_EGG))); });

    const radarBlips = new RadarBlips(document.querySelector<HTMLElement>('#radar-container .radar-viewport'), entities, Cosmos.RADAR.RANGE);
    cleanup.push(() => radarBlips.dispose());

    // Reset FOV
    camera.fov = Cosmos.CONTROLS.FOV_DEFAULT;
    camera.updateProjectionMatrix();

    let activePointer: number | null = null;
    /** Fingers on the view. Two of them zoom. */
    const fingers = new Map<number, { x: number; y: number }>();
    let spread = 0;
    const measureSpread = () => { const [a, b] = fingers.values(); return Math.hypot(a.x - b.x, a.y - b.y); };
    /** Where a press began, while it may still turn out to be a click rather than a drag. Its time is the event's, as slow frames delay handlers. */
    let pressed: { x: number; y: number; at: number } | null = null;
    /** Where the pointer rests, and whether it has moved since the last look at what is there. */
    const pointer = { x: 0, y: 0, inside: false, moved: false };
    let pointedAt: EntityInfo | null = null;
    const picker = new Picker();
    const findEntity = (clientX: number, clientY: number): EntityInfo | null => {
        const x = clientX - window.innerWidth / 2, y = window.innerHeight / 2 - clientY;
        const named = showLabelsRef.current ? labelOcclusion.at(x, y) : null;
        const pickable = entities.filter(({ mesh, isSystemProxy, system, category }) => mesh.visible && !isSystemProxy && 'radius' in mesh
            && system === SystemId.SOLAR_SYSTEM && category !== EntityCategory.ASTEROID && (fictionRef.current || category !== EntityCategory.EASTER_EGG));
        const found = named ? entities.find(({ mesh }) => mesh === named) : picker.pick(pickable, camera, x, y, window.innerHeight);
        // The world being visited fills the view, so pressing it again would only get in the way of looking around.
        return found && found.mesh !== lockRef.current?.mesh ? found : null;
    };
    const handleMouseDown = (e: PointerEvent) => {
        if (e.pointerType === 'touch') {
            fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (fingers.size === 2) { spread = measureSpread(); isDragging.current = false; pressed = null; }
        }
        if (e.button === 0 && e.isPrimary) {
            e.preventDefault();
            renderer.domElement.focus();
            activePointer = e.pointerId;
            renderer.domElement.setPointerCapture(e.pointerId);
            isDragging.current = true;
            opening?.hold();
            lastMouse.current = { x: e.clientX, y: e.clientY };
            pressed = { ...lastMouse.current, at: e.timeStamp };
        }
    };

    const handleMouseUp = (e: PointerEvent) => {
        fingers.delete(e.pointerId);
        if (e.type === 'pointerup' && pressed && e.pointerId === activePointer && e.timeStamp - pressed.at < CLICK_TIME && !jetEnabled) {
            const entity = findEntity(e.clientX, e.clientY);
            if (entity) lockOnTarget(entity);
        }
        pressed = null;
        if (e.pointerId !== activePointer) return;
        isDragging.current = false;
        activePointer = null;
    };

    const handlePointerLeave = () => { pointer.inside = false; pointer.moved = true; };

    const handleMouseMove = (e: PointerEvent) => {
        if (e.pointerType !== 'touch') Object.assign(pointer, { x: e.clientX, y: e.clientY, inside: true, moved: true });
        if (pressed && Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > CLICK_SLACK) pressed = null;
        const finger = fingers.get(e.pointerId);
        if (finger) {
            finger.x = e.clientX; finger.y = e.clientY;
            if (fingers.size === 2) {
                const now = measureSpread();
                // As far as the fingers have spread, the world grows.
                if (spread > 0 && now > 0) zoomVelocity.current -= Math.log(now / spread) * PINCH;
                spread = now;
                return;
            }
        }
        if (!isDragging.current || e.pointerId !== activePointer) return;
        const dx = e.clientX - lastMouse.current.x;
        const dy = e.clientY - lastMouse.current.y;

        lastMouse.current = { x: e.clientX, y: e.clientY };

        mouseDelta.current.x += dx;
        mouseDelta.current.y += dy;
    };

    renderer.domElement.tabIndex = 0;
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.setAttribute('aria-label', 'Space exploration view. Use WASD to move and N to visit the next object.');
    renderer.domElement.addEventListener('pointerdown', handleMouseDown);
    renderer.domElement.addEventListener('pointerup', handleMouseUp);
    renderer.domElement.addEventListener('pointercancel', handleMouseUp);
    renderer.domElement.addEventListener('lostpointercapture', handleMouseUp);
    renderer.domElement.addEventListener('pointermove', handleMouseMove);
    renderer.domElement.addEventListener('pointerleave', handlePointerLeave);
    cleanup.push(() => {
        renderer.domElement.removeEventListener('pointerleave', handlePointerLeave);
        renderer.domElement.removeEventListener('pointerdown', handleMouseDown);
        renderer.domElement.removeEventListener('pointerup', handleMouseUp);
        renderer.domElement.removeEventListener('pointercancel', handleMouseUp);
        renderer.domElement.removeEventListener('lostpointercapture', handleMouseUp);
        renderer.domElement.removeEventListener('pointermove', handleMouseMove);
    });

    const onWinResize = () => {
        if (cameraRef.current) {
            cameraRef.current.aspect = window.innerWidth / window.innerHeight;
            cameraRef.current.updateProjectionMatrix();
        }
        renderer.setSize(window.innerWidth, window.innerHeight);
        labelRenderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onWinResize);
    cleanup.push(() => window.removeEventListener('resize', onWinResize));

    let elapsedTime = 0;
    let statsElapsed = 0;
    let movedFor = 0; // The clock that moves the camera, so a steady speed reads steadily.
    let appliedQuality: QualityLevel | null = null;
    const targetPosition = new THREE.Vector3();
    const referencePosition = new THREE.Vector3();
    const referenceRotation = new THREE.Quaternion();
    lastCameraPos.current.copy(camera.position);
    const solarObjects = [sun, mercury, venus, earth, mars, belt, kuiperBelt, trojans, jupiter, saturn, uranus, neptune, pluto, ...dwarfPlanets];
    const orbitGuides: THREE.Object3D[] = [];
    for (const object of solarObjects) object.traverse(child => { if (child.userData.orbitGuide) orbitGuides.push(child); });
    const planetPositions = [mercury.position, venus.position, earth.position, mars.position, jupiter.position, saturn.position, uranus.position, neptune.position, pluto.position];
    renderer.onDeviceLost = () => {
        if (disposed) return;
        stopAnimation();
        setSceneError('The 3D view lost its graphics connection. Reload to continue exploring.');
    };
    retryAssetsRef.current = () => {
        assets.retryFailures();
        quantumania.retryFailedModels();
        cosmicEntity.retryFailedModels();
        if (jetEnabled) void jet.load(assets);
    };
    if (options.jetEnabled) setJetEnabled(true);
    const stopAnimation = startAnimationLoop((delta, passed) => {
        const frameStart = performance.now();
        const wallDelta = Math.max(0, (frameStart - lastWallUpdate.current) / 1000);
        lastWallUpdate.current = frameStart;
        const animationDelta = isPausedRef.current ? 0 : delta;
        elapsedTime += animationDelta;
        const tripDelta = pace.step(passed);
        statsElapsed += wallDelta;
        movedFor += delta;
        if (appliedQuality !== qualityRef.current) {
            appliedQuality = qualityRef.current;
            const preset = QUALITY_PRESETS[appliedQuality];
            renderer.shadowMap.enabled = preset.shadows;
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, preset.pixelRatio));
            renderer.setSize(window.innerWidth, window.innerHeight);
            scene.traverse(object => {
                if (object instanceof THREE.PointLight && object.castShadow) {
                    object.shadow.mapSize.set(preset.shadowSize, preset.shadowSize);
                    object.shadow.needsUpdate = true;
                }
            });
            belt.setCount(preset.asteroids);
            kuiperBelt.setCount(Math.round(preset.asteroids / 4));
            sky.setCount(preset.stars);
            sky.setFaceSize(preset.skySize);
            trojans.setCount(preset.asteroids / 4);
            assets.setMapDetail(preset.mapWidth, preset.anisotropy);
            resolution.reset();
            detailUniform.value = Number(preset.fineDetail);
            blackHole.setRaySteps(preset.raySteps);
        }

        if (!isPausedRef.current) simTime = Math.min(maxTime, Math.max(minTime, simTime + wallDelta * timeScaleRef.current));
        const time = simTime;



        // Visibility rules (LOD):
        // 1. Solar System
        // Show if:
        // - Inside Solar Radius
        // - Inside the extended solar visibility range
        // - Locked onto any Solar object
        const sunDist = camera.position.distanceTo(SystemManager.SOLAR_SYSTEM_CENTER);
        const lockedEntity = lockRef.current?.mesh ? entitiesRef.current.find(e => e.id === lockRef.current?.entityId) : null;
        const isLockedToSolar = lockedEntity?.system === SystemId.SOLAR_SYSTEM;

        const showSolarSystem = (sunDist < VISIBILITY.SOLAR_RANGE) || isLockedToSolar;

        // Toggle Solar System (3D Objects vs Beacon)
        solarObjects.forEach(obj => obj.visible = showSolarSystem);
        orbitPaths.forEach(p => { p.update(time, camera.position); p.visible = showSolarSystem && showOrbitsRef.current; });

        solarBeacon.update(camera.position);

        // Heliosphere Visibility Rule: Hide when locked onto an object inside the system
        // (Enforced after update call below)

        // 2. Quantumania System
        const nexusDist = camera.position.distanceTo(SystemManager.QUANTUMANIA_CENTER);
        const isLockedToQuantum = lockedEntity?.system === SystemId.QUANTUMANIA;

        // Show if close (Radius + 500 buffer) OR locked onto it
        const showQuantumania = fictionRef.current && ((nexusDist < SystemManager.QUANTUMANIA_RADIUS + VISIBILITY.QUANTUMANIA_BUFFER) || isLockedToQuantum);

        // Hide Quantumania heliosphere if locked onto an object inside it (except proxy)
        // (Enforced after update call below)

        // Keep ephemerides current so distant selections/date jumps use the correct state.
        {
            sun.update(time, camera, elapsedTime);
            mercury.update(time, camera);
            venus.update(time, camera);
            earth.update(time, camera, elapsedTime);
            mars.update(time, camera);
            belt.update(time, camera, wallDelta);
            kuiperBelt.update(time, camera, wallDelta);
            jupiter.update(time, camera, elapsedTime);
            trojans.update(time, camera, wallDelta, Math.atan2(-jupiter.position.z, jupiter.position.x));
            saturn.update(time, camera, elapsedTime);
            uranus.update(time, camera, elapsedTime);
            neptune.update(time, camera, elapsedTime);
            pluto.update(time, camera);
            for (const dwarf of dwarfPlanets) dwarf.update(time, camera, elapsedTime);
            explorer.visible = theKyln.visible = fictionRef.current && showSolarSystem;
            explorer.update(time, camera, isPausedRef.current ? 0 : delta);
            theKyln.update(time, camera, animationDelta, elapsedTime);
        }
        solarHeliosphere.update(time, camera);
        if (!fictionRef.current || !showSolarSystem || isLockedToSolar) {
            solarHeliosphere.visible = false;
        }

        // Update Quantumania system (pass visibility flag)
        quantumania.setVisible(showQuantumania);
        quantumania.visible = fictionRef.current;
        if (fictionRef.current) quantumania.update(time, camera, elapsedTime);
        quantumania.updateResidency(wallDelta);

        // ENFORCE VISIBILITY for Quantumania
        const isLockedToQuantumInside = isLockedToQuantum && lockedEntity?.isSystemProxy !== true;
        if (isLockedToQuantumInside) {
            quantumania.heliosphere.visible = false;
        }

        // Track current system based on camera position
        const systemManager = SystemManager.getInstance();
        if (systemManager.updateCurrentSystem(camera.position)) {
            // System changed - update UI
            setCurrentSystem(systemManager.getCurrentSystemName());
        }

        // Update planet positions for Explorer collision avoidance
        explorer.updatePlanetPositions(planetPositions);

        // Interstellar Easter Eggs (always visible/updated)
        if (fictionRef.current) alienX.update(camera, elapsedTime, wallDelta);
        blackHole.update(time, camera, elapsedTime);
        if (fictionRef.current) cosmicEntity.update(time, camera, elapsedTime, animationDelta);
        else cosmicEntity.suspend();
        alienX.visible = blackHole.visible = fictionRef.current;
        for (const guide of orbitGuides) guide.visible = showOrbitsRef.current;
        cosmicEntity.updateResidency(wallDelta);

        // Every world has taken its place for a new date by now.
        if (pendingVisit) lockOnTarget(pendingVisit.entity, pendingVisit.view);

        // Follow the target's translation exactly, including large time/date changes.
        // Camera smoothing then affects only the relative orbit, not orbital tracking.
        if (lockRef.current?.mesh) {
            lockRef.current.mesh.getWorldPosition(targetPosition);
            camera.position.add(referencePosition.copy(targetPosition).sub(lastLockPosition));
            lastLockPosition.copy(targetPosition);
        }
        if (opening) lastCameraPos.current.add(opening.update(delta, referencePosition));

        // 2. INPUT PROCESSING
        if (touchCodes.has('ZoomIn')) zoomVelocity.current -= 60 * delta;
        if (touchCodes.has('ZoomOut')) zoomVelocity.current += 60 * delta;
        // Travel speed and near clipping follow local physical dimensions.
        let clearance = Infinity;
        for (const entity of entitiesRef.current) {
            if (entity.isSystemProxy || !entity.mesh.visible || !('radius' in entity.mesh)) continue;
            entity.mesh.getWorldPosition(targetPosition);
            clearance = Math.min(clearance, Math.max(Number(entity.mesh.radius) * 0.1, camera.position.distanceTo(targetPosition) - Number(entity.mesh.radius)));
        }
        const flightSpeed = Math.max(1e-6, Math.min(Cosmos.CONTROLS.FLY_SPEED, clearance * 0.5));
        camera.near = Math.max(1e-8, Math.min(1, clearance * 0.01)); camera.updateProjectionMatrix();
        const pad = pollGamepad();
        if (jetEnabled) jet.update(camera, delta, inputRef.current, mouseDelta.current, zoomVelocity, pad, flightSpeed);
        if (journey) { referencePosition.copy(camera.position); referenceRotation.copy(camera.quaternion); }
        const isMoving = !jetEnabled && applyInputToCamera(
            camera,
            inputRef.current,
            delta,
            mouseDelta.current,
            zoomVelocity,
            lockRef.current,
            pad, flightSpeed
        );

        if (isMoving) opening?.leave();
        if (journey && isMoving) {
            // Taking the controls ends the journey where it is.
            camera.position.copy(referencePosition); camera.quaternion.copy(referenceRotation);
            journey = null;
        }
        journey?.update(tripDelta, !lockRef.current || detail.isReady(lockRef.current.mesh) && warmUp.isReady(lockRef.current.mesh));
        streaks.position.copy(camera.position);
        streaks.update(journey?.emptiness ?? 0, delta);
        if (!jetEnabled) camera.fov = Cosmos.CONTROLS.FOV_DEFAULT + WIDENING * streaks.shown;
        // Auto-Unlock on Move
        if (isMoving && lockRef.current) {
            unlockCamera();
        }

        const pixelRatio = renderer.getPixelRatio();
        // A window in the background is paced on purpose, so its frames say nothing about speed.
        if (!adaptiveRef.current) resolution.reset();
        // Sharpness that changed on a trip would show, and what a trip costs says little about the view at its end.
        else if (document.hasFocus() && !journey) resolution.record(wallDelta * 1000);
        else resolution.interrupt();
        setDrawingSize(window.innerHeight * pixelRatio * resolution.scale, pixelRatio * resolution.scale);
        const onTheWay = journey && !journey.departing ? heading?.worlds ?? null : null;
        assets.admitPicture(renderer, map => !onTheWay || onTheWay.some(world => isDetailed(world) && world.parts.maps.includes(map)));
        detail.update(camera, wallDelta, onTheWay);

        renderer.toneMappingExposure = sceneExposure(camera.position, entitiesRef.current, lockedEntity ?? null, showSolarSystem, autoExposureRef.current);
        // Adjust to the light of the next world on the way, not all at once.
        if (journey) renderer.toneMappingExposure = journey.exposure * (renderer.toneMappingExposure / journey.exposure) ** journey.progress;
        if (journey?.done) journey = null;
        if (!journey && heading) { heading = null; options.onTravel?.(null); }
        if (journey && heading && (tripReported -= wallDelta) <= 0) {
            tripReported = 0.1;
            options.onTravel?.({ name: heading.name, progress: journey.progress });
        }
        // Keep the visibility aid stable as exposure compensates for weaker sunlight.
        const fill = darkSideFillRef.current / renderer.toneMappingExposure;
        renderWorld.fill.intensity = fill;
        earth.setDarkSideFill(fill);
        renderer.info.autoReset = false;
        renderer.info.reset();
        const bloom = QUALITY_PRESETS[qualityRef.current].bloom;
        setDisplayExposure(renderer.toneMappingExposure);
        if (sky.prepare(renderer)) blackHole.refreshSky();
        blackHole.captureSky(renderer, renderWorld.interstellar, camera);
        post.begin(renderer, resolution.scale);
        warmUp.update(renderer, camera, wallDelta, !journey && !jetEnabled && !isMoving && Math.abs(zoomVelocity.current) < 0.01, detail.held);
        renderWorld.render(renderer, camera, showSolarSystem, showQuantumania);
        warmUp.afterDrawing();
        // The jet is lit for legibility at any exposure, so it is drawn over the finished frame.
        // Nothing comes between it and its chase camera.
        if (jetEnabled) post.drawOver(renderer, jet.scene, camera);
        post.end(renderer, bloom);

        // Toggle labels visibility
        if (labelRendererRef.current) {
            // Names fade out between worlds, where they would only race across the view.
            const faded = streaks.shown > 0.6, display = showLabelsRef.current && !faded ? 'block' : 'none', opacity = String(Math.round((1 - streaks.shown / 0.6) * 20) / 20);
            const { style } = labelRendererRef.current.domElement;
            if (style.display !== display) style.display = display;
            if (!faded && style.opacity !== opacity) style.opacity = opacity;
        }
        if (showLabelsRef.current && streaks.shown <= 0.6) {
            labelOcclusion.update(camera, window.innerWidth, window.innerHeight, lockRef.current?.mesh ?? null);
            labelRenderer.render(scene, camera);
        }

        // Tell what a click would visit. Worlds move by themselves, but looking again only when the pointer does is enough.
        if (pointer.moved && !isDragging.current) {
            pointer.moved = false;
            const entity = pointer.inside && !jetEnabled && !journey ? findEntity(pointer.x, pointer.y) : null;
            if (entity !== pointedAt) {
                pointedAt = entity;
                renderer.domElement.style.cursor = entity ? 'pointer' : '';
                renderer.domElement.title = entity ? `Visit ${entity.label}` : '';
                labelOcclusion.highlight(entity?.mesh ?? null);
                if (entity) prepare(entity);
            }
        }

        // STATS HUD UPDATE (throttled to avoid excessive re-renders)
        if (statsElapsed >= 1 / 6) {
            options.onDate(new Date(simTime * 1000).toISOString());
            const speedKmS = jetEnabled ? jet.speedKmS : simulationDistanceToKm(camera.position.distanceTo(lastCameraPos.current)) / Math.max(movedFor, 1e-6);
            statsElapsed = movedFor = 0;
            lastCameraPos.current.copy(camera.position);
            setCameraSpeed(jetEnabled ? Number(speedKmS.toFixed(2)) : Math.round(speedKmS));
            if (jetEnabled) options.onJetFlight?.({ throttle: jet.throttle, boosting: jet.boosting });

            // Update locked object info
            if (lockRef.current?.mesh) {
                const targetPos = targetPosition;
                lockRef.current.mesh.getWorldPosition(targetPos);

                // Find entity to determine which system it belongs to
                const entity = entitiesRef.current.find(e => e.id === lockRef.current?.entityId);
                const entitySystem = entity?.system || SystemId.SOLAR_SYSTEM;

                const orbit = entity?.mesh.userData.orbit;
                const hasOrbit = orbit && typeof orbit.axisKm === 'number' && typeof orbit.periodDays === 'number';
                const refName = hasOrbit ? orbit.parent : entitySystem === SystemId.QUANTUMANIA ? 'Nexus (visual scale)' : 'Origin (visual scale)';
                const refPoint = referencePosition;
                if (hasOrbit && entity?.category === EntityCategory.MOON && entity.mesh.parent) entity.mesh.parent.getWorldPosition(refPoint);
                else refPoint.copy(entitySystem === SystemId.QUANTUMANIA ? SystemManager.QUANTUMANIA_CENTER : SystemManager.SOLAR_SYSTEM_CENTER);
                const visualDistance = targetPos.distanceTo(refPoint);
                const physicalDistance = hasOrbit ? visualDistance / orbit.visualAxis * orbit.axisKm : simulationDistanceToKm(visualDistance);
                const speed = hasOrbit ? (orbit.speedKmS ?? orbitalSpeedKmS(orbit.axisKm, orbit.periodDays, physicalDistance)) : 0;
                setLockedInfo({
                    name: entity?.label || 'Unknown',
                    orbitalSpeed: Math.round(speed * 100) / 100,
                    refDist: Math.round(physicalDistance / 1000) / 1000,
                    refName,
                    showOrbitalSpeed: Boolean(hasOrbit),
                    viewDistanceKm: simulationDistanceToKm(camera.position.distanceTo(targetPos)),
                });
            } else {
                setLockedInfo(null);
            }

            // Keep nearest-object distance available in both flight and orbit views.
            let closest: { name: string; distance: number } | null = null;
            let minDist = Infinity;
            const sysManager = SystemManager.getInstance();
            const mySystemId = sysManager.currentSystem;
            const observerPosition = jetEnabled ? jet.position : camera.position;

            entitiesRef.current.forEach(ent => {
                // Filter to current system + interstellar objects only
                if (ent.mesh && !ent.isSystemProxy && (fictionRef.current || (ent.system === SystemId.SOLAR_SYSTEM && ent.category !== EntityCategory.EASTER_EGG)) &&
                    (ent.system === mySystemId || ent.system === SystemId.INTERSTELLAR)) {
                    const pos = targetPosition;
                    ent.mesh.getWorldPosition(pos);
                    const dist = observerPosition.distanceTo(pos);
                    if (dist < minDist) {
                        minDist = dist;
                        closest = {
                            name: ent.label,
                            distance: Math.round(simulationDistanceToKm(dist))
                        };
                    }
                }
            });
            setNearestObject(closest);
        }

        radarBlips.update(camera, systemManager.currentSystem, fictionRef.current, lockRef.current?.entityId);
        if (diagnosticsRef.current) {
            profiler.record(frameStart, performance.now() - frameStart);
            profileElapsed += wallDelta;
            if (profileElapsed >= 1) {
                profileElapsed = 0;
                const heap = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
                options.onPerformance({
                    quality: qualityRef.current, system: systemManager.getCurrentSystemName(),
                    ...profiler.timings(), ...resourceEstimates(scene), renderTargetMiB: post.memoryMiB, resolutionScale: resolution.scale,
                    graphics: describeGraphics(renderer), drawCalls: renderer.info.render.drawCalls, triangles: renderer.info.render.triangles,
                    geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures,
                    programs: renderer.info.memory.programs,
                    jsHeapMiB: heap ? Math.round(heap.usedJSHeapSize / 1048576 * 100) / 100 : null,
                    ...assets.metrics,
                    modelParseMs: Math.round(assets.metrics.modelParseMs * 100) / 100,
                    modelParseMaxMs: Math.round(assets.metrics.modelParseMaxMs * 100) / 100,
                    residentModels: [...quantumania.getEntities()].filter(entity => 'loaded' in entity.mesh && entity.mesh.loaded).length + cosmicEntity.residentModelCount,
                    cameraPosition: camera.position.toArray(), simulationTime: simTime,
                    dateUTC: new Date(simTime * 1000).toISOString(), cameraNear: camera.near,
                    lockedTargetPosition: lockRef.current?.mesh?.getWorldPosition(targetPosition).toArray() ?? null,
                });
            }
        }
    // Half the speed is plenty for a window that is only in the corner of the eye.
    }, () => document.hasFocus() ? 0 : BACKGROUND_FRAME);

    cleanup.push(stopAnimation);
    const dispose = () => {
        if (disposed) return;
        disposed = true;
        stopAnimation();
        resetInput();
        assets.dispose();
        quantumania.dispose();
        cosmicEntity.dispose();
        alienX.dispose();
        blackHole.dispose();
        sky.dispose();
        jet.dispose();
        post.dispose();
        disposeObject3D(scene);
        radarBlips.dispose();
        entitiesRef.current = [];
        lockRef.current = null;
        cameraRef.current = null;
        labelRendererRef.current = null;
        retryAssetsRef.current = () => {};
        window.removeEventListener('keydown', handleKeyDown);
        window.removeEventListener('keyup', handleKeyUp);
        window.removeEventListener('wheel', handleWheel);
        renderer.domElement.removeEventListener('pointerdown', handleMouseDown);
        renderer.domElement.removeEventListener('pointerup', handleMouseUp);
        renderer.domElement.removeEventListener('pointercancel', handleMouseUp);
        renderer.domElement.removeEventListener('lostpointercapture', handleMouseUp);
        renderer.domElement.removeEventListener('pointermove', handleMouseMove);
        window.removeEventListener('blur', resetInput);
        document.removeEventListener('visibilitychange', handleVisibility);
        window.removeEventListener('resize', onWinResize);
        mount.replaceChildren();
        void renderer.dispose();
    };
    return {
        dispose,
        lock: lockOnTarget,
        /** Call when a visit seems likely, for example when a world is pointed at in a list. */
        prepare: (entity: EntityInfo) => { if (!journey && !jetEnabled) prepare(entity); },
        /** End the present trip at its destination. */
        skipTrip: () => { journey?.finish(); },
        /** Go to a date in seconds, and visit a world where it is once the next frame has moved it there. */
        visit: (entity: EntityInfo, date: number, view: View) => { simTime = date; pendingVisit = { entity, view }; },
        unlock: unlockCamera,
        retry: () => retryAssetsRef.current(),
        configure: (settings: SceneSettings) => {
            setJetEnabled(settings.jetEnabled ?? false);
            if (qualityRef.current !== settings.quality || diagnosticsRef.current !== settings.diagnostics) profiler.reset();
            diagnosticsRef.current = settings.diagnostics;
            qualityRef.current = settings.quality;
            showLabelsRef.current = settings.showLabels;
            timeScaleRef.current = settings.timeScale;
            isPausedRef.current = settings.paused;
            darkSideFillRef.current = settings.darkSideFill;
            autoExposureRef.current = settings.autoExposure;
            adaptiveRef.current = settings.adaptive;
            showOrbitsRef.current = settings.showOrbits;
            if (settings.epoch !== epoch) { epoch = settings.epoch; simTime = Math.min(maxTime, Math.max(minTime, epoch)); }
            if (settings.fiction !== fictionRef.current) {
                fictionRef.current = settings.fiction;
                setEntities(entities.filter(entity => settings.fiction || (entity.system === SystemId.SOLAR_SYSTEM && entity.category !== EntityCategory.EASTER_EGG)));
                if (!settings.fiction && lockRef.current) {
                    const locked = entities.find(entity => entity.id === lockRef.current?.entityId);
                    if (locked?.system !== SystemId.SOLAR_SYSTEM || locked.category === EntityCategory.EASTER_EGG) resetView();
                }
            }
        },
        key: setKey,
        resetView,
    };
}
