import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { SceneOptions } from '../core/SceneController';
import * as THREE from 'three';
import { EntityCategory, type EntityInfo } from '../core/Entity';
import { SystemId } from '../core/SystemId';
import App from '../App';
import { PREFERENCES_KEY, readPreferences, savePreferences } from '../core/Preferences';
import { TIME_PRESETS } from '../core/TimeConfig';

interface FakeController { prepare: Mock; lock: Mock; visit: Mock; skipTrip: Mock; unlock: Mock; resetView: Mock }
const scene = vi.hoisted(() => ({ settings: null as SceneOptions | null, controller: null as FakeController | null }));

vi.mock('../core/SceneController', () => ({
    createRenderer: async () => ({ dispose: async () => {} }),
    createSceneController: (_mount: HTMLElement, options: SceneOptions) => {
        scene.settings = options;
        const controller = {
            configure: vi.fn(settings => { scene.settings = { ...options, ...settings }; }), dispose: vi.fn(), resetView: vi.fn(), key: vi.fn(), prepare: vi.fn(), skipTrip: vi.fn(),
            visit: vi.fn((entity: EntityInfo) => controller.lock(entity)), unlock: vi.fn(() => options.onLock(null)),
            lock: vi.fn((entity: EntityInfo) => { options.onLock(entity); options.onClosePanels(); }),
        };
        const world = (label: string, category: EntityCategory, parent?: EntityInfo, more: Partial<EntityInfo> = {}): EntityInfo => {
            const mesh = new THREE.Object3D(); parent?.mesh.add(mesh);
            return { id: label.toLowerCase(), label, color: '#08f', radius: 1, system: SystemId.SOLAR_SYSTEM, category, mesh, ...more };
        };
        const earth = world('Earth', EntityCategory.PLANET), jupiter = world('Jupiter', EntityCategory.PLANET);
        options.onEntities([world('Sun', EntityCategory.STAR), earth, jupiter, world('Moon', EntityCategory.MOON, earth), world('Io', EntityCategory.MOON, jupiter), world('Europa', EntityCategory.MOON, jupiter),
            world('Halley', EntityCategory.COMET, undefined, { wide: { label: 'Whole comet', radius: () => 9 } }), world('Quantumania', EntityCategory.PROXY, undefined, { isSystemProxy: true })]);
        scene.controller = controller;
        return controller;
    },
}));

let container: HTMLDivElement;
let root: Root;
let narrow: boolean;

beforeEach(() => {
    localStorage.clear();
    scene.settings = null;
    narrow = false;
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('matchMedia', vi.fn((query: string) => ({ matches: narrow && query.includes('max-width'), addEventListener: vi.fn(), removeEventListener: vi.fn() })));
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
});

async function reload() {
    await act(async () => root.unmount());
    root = createRoot(container);
    await act(async () => root.render(<App />));
}
afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
});

const find = (name: string) => [...container.querySelectorAll('button')].find(button => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === name);
async function click(name: string) {
    const button = find(name);
    expect(button, name).toBeDefined();
    await act(async () => button!.click());
}

const start = () => act(async () => root.render(<App />));
const visit = async (name: string) => { await click('Explore'); await click(name); };
const press = (key: string, target: EventTarget = window) => act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); });
const type = (text: string) => act(async () => {
    const input = container.querySelector<HTMLInputElement>('input[type="search"]')!;
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
    input.dispatchEvent(new Event('input', { bubbles: true }));
});
const names = () => [...container.querySelectorAll('.object-item .name')].map(({ textContent }) => textContent);

describe('panels', () => {
    it('opens one at a time from the toolbar, and gives the focus back on closing', async () => {
        await start();
        await click('Explore');
        expect(document.activeElement).toBe(container.querySelector('input[type="search"]'));
        await click('Settings');
        expect(container.querySelectorAll('.drawer')).toHaveLength(1);
        expect(container.querySelector('.drawer h2')?.textContent).toBe('Settings');
        expect(find('Settings')!.getAttribute('aria-expanded')).toBe('true');
        await click('Close settings');
        expect(container.querySelector('.drawer')).toBeNull();
        expect(document.activeElement).toBe(find('Settings'));
        await click('Help'); await click('Help');
        expect(container.querySelector('.drawer')).toBeNull();
    });

    it('closes from the scene, which learns whether there was anything to close', async () => {
        await start();
        await click('Moments');
        let closed: boolean[] = [];
        await act(async () => { closed = [scene.settings!.onClosePanels(), scene.settings!.onClosePanels()]; });
        expect(closed).toEqual([true, false]);
        expect(container.querySelector('.drawer')).toBeNull();
    });

    it('closes with Escape while typing', async () => {
        await start();
        await click('Explore');
        await press('Escape', container.querySelector('input[type="search"]')!);
        expect(container.querySelector('.drawer')).toBeNull();
    });

    it('answers to keys, but not while typing or for a focused button', async () => {
        await start();
        await press('/');
        expect(container.querySelector('#explore-panel')).not.toBeNull();
        const field = container.querySelector('input[type="search"]')!;
        await press(' ', field); await press('m', field);
        expect(container.querySelector('#explore-panel')).not.toBeNull();
        expect(find('Pause')).toBeDefined();
        await press('m');
        expect(container.querySelector('#moments-panel')).not.toBeNull();
        await press(' ', find('Settings'));
        expect(find('Pause')).toBeDefined();
        await press(' ');
        expect(find('Play')).toBeDefined();
        await press('.'); await press('.'); await press(',');
        expect(scene.settings!.timeScale).toBe(TIME_PRESETS.MIN_1);
    });

    it('says how to bring a hidden interface back', async () => {
        await start();
        await act(async () => scene.settings!.onToggleHUD());
        expect(container.querySelector<HTMLElement>('.hud')!.hidden).toBe(true);
        expect(container.querySelector('.notice')?.textContent).toContain('Press H');
        await press('?');
        expect(container.querySelector<HTMLElement>('.hud')!.hidden).toBe(false);
    });
});

describe('finding a world', () => {
    it('lists what is near and searches everything', async () => {
        await start();
        await click('Explore');
        expect(names()).toEqual(['Sun', 'Earth', 'Jupiter', 'Moon', 'Io', 'Europa', 'Halley', 'Quantumania']);
        await click('Moons');
        expect(names()).toEqual(['Moon', 'Io', 'Europa']);
        await type('jup');
        // Its moons are found with it.
        expect(names()).toEqual(['Jupiter', 'Io', 'Europa']);
        await type('nowhere');
        expect(names()).toEqual([]);
        expect(container.querySelector('.empty')?.textContent).toContain('nowhere');
    });

    it('visits the best match with Enter, and a Moment when no world matches', async () => {
        await start();
        await click('Explore'); await type('eur');
        await press('Enter', container.querySelector('input[type="search"]')!);
        expect(scene.controller!.lock.mock.lastCall![0]).toMatchObject({ label: 'Europa' });
        await click('Explore'); await type('2061');
        expect(container.querySelector('.moment-title')?.textContent).toContain('2061');
        await press('Enter', container.querySelector('input[type="search"]')!);
        expect(scene.controller!.visit.mock.lastCall![0]).toMatchObject({ label: 'Halley' });
        expect(new Date(scene.settings!.epoch * 1000).getUTCFullYear()).toBe(2061);
    });

    it('walks through the list with the arrow keys', async () => {
        await start();
        await click('Explore');
        const field = container.querySelector('input[type="search"]')!;
        await press('ArrowDown', field); await press('ArrowDown', document.activeElement!);
        expect(document.activeElement?.textContent).toBe('Earth');
        await press('ArrowUp', document.activeElement!); await press('ArrowUp', document.activeElement!);
        expect(document.activeElement).toBe(field);
    });

    it('prepares a world that is pointed at for a moment, not those passed over', async () => {
        vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
        await start();
        await click('Explore');
        const point = (name: string, event: string) => act(async () => { find(name)!.dispatchEvent(new PointerEvent(event, { bubbles: true })); });
        await point('Earth', 'pointerover'); await point('Earth', 'pointerout'); await point('Jupiter', 'pointerover');
        await act(async () => { vi.advanceTimersByTime(200); });
        expect(scene.controller!.prepare.mock.calls.map(([{ label }]) => label)).toEqual(['Jupiter']);
        vi.useRealTimers();
    });
});

describe('a visited world', () => {
    it('has a card with live figures, its surroundings and a way out', async () => {
        await start();
        await visit('Jupiter');
        await act(async () => scene.settings!.onLockedInfo({ name: 'Jupiter', orbitalSpeed: 13.07, refDist: 778.5, refName: 'Sun', showOrbitalSpeed: true, viewDistanceKm: 209733 }));
        const card = container.querySelector('.world-card')!;
        expect(card.querySelector('.card-title')?.textContent).toBe('Jupiter');
        const figures = Object.fromEntries([...card.querySelectorAll('.figures > div')].map(row => [row.querySelector('dt')!.textContent, row.querySelector('dd')!.textContent]));
        expect(figures).toEqual({ Diameter: '139,822 km', 'From you': '209,733 km', 'From Sun': '778.5 million km', 'Orbital speed': '13.07 km/s', 'One orbit': '11.9 years', 'Sunlight takes': '43 min 17 s' });
        await click('Io');
        expect(container.querySelector('.world-card .card-title')?.textContent).toBe('Io');
        expect(container.querySelector('.world-card .note')?.textContent).toBe('Moon of Jupiter');
        await click('Jupiter');
        expect(container.querySelector('.world-card .card-title')?.textContent).toBe('Jupiter');
        await click('Leave');
        expect(scene.controller!.unlock).toHaveBeenCalled();
        expect(container.querySelector('.world-card')).toBeNull();
        expect(container.querySelector('.flight-card')).not.toBeNull();
    });

    it('never shows the figures of the world before', async () => {
        await start();
        await visit('Jupiter');
        await act(async () => scene.settings!.onLockedInfo({ name: 'Earth', orbitalSpeed: 30, refDist: 150, refName: 'Sun', showOrbitalSpeed: true, viewDistanceKm: 20000 }));
        expect(container.querySelector('.view-distance dd')?.textContent).toBe('–');
    });

    it('offers its wide view', async () => {
        await start();
        await visit('Halley');
        await click('Whole comet');
        expect(scene.controller!.lock).toHaveBeenLastCalledWith(expect.objectContaining({ label: 'Halley' }), { wide: true });
    });

    it('is a single line on a phone until asked for more, which is remembered', async () => {
        narrow = true;
        await start();
        await visit('Earth');
        expect(container.querySelector('#world-details')).toBeNull();
        // Nothing to fly while circling a world: dragging and pinching do it all.
        expect(container.querySelector<HTMLElement>('.touch-controls')!.hidden).toBe(true);
        await click('Show details');
        expect(container.querySelector('#world-details')?.textContent).toContain('Source: NASA Science');
        await reload(); await visit('Earth');
        expect(container.querySelector('#world-details')).not.toBeNull();
        await click('Hide details');
        await reload(); await visit('Earth');
        expect(container.querySelector('#world-details')).toBeNull();
    });

    it('makes room for an open panel on a phone, but stays beside it on a desk', async () => {
        await start();
        await visit('Earth'); await click('Settings');
        expect(container.querySelector<HTMLElement>('.side')!.hidden).toBe(false);
        narrow = true;
        await reload();
        expect(container.querySelector<HTMLElement>('.touch-controls')!.hidden).toBe(false);
        await click('Settings');
        expect(container.querySelector<HTMLElement>('.side')!.hidden).toBe(true);
        expect(container.querySelector<HTMLElement>('.touch-controls')!.hidden).toBe(true);
    });
});

describe('time', () => {
    const report = (date: string) => act(async () => scene.settings!.onDate(date));

    it('steps through speeds in both directions and shows which', async () => {
        await start();
        expect((find('Slower') as HTMLButtonElement).disabled).toBe(true);
        await click('Faster'); await click('Faster');
        expect(scene.settings!.timeScale).toBe(TIME_PRESETS.MIN_30);
        await click('Date and speed'); await click('Run time backwards');
        expect(scene.settings!.timeScale).toBe(-TIME_PRESETS.MIN_30);
        await click('1 day/s');
        expect(scene.settings!.timeScale).toBe(-TIME_PRESETS.DAY_1);
        expect(container.querySelector('.time-speed')?.textContent).toBe('1 day/s back');
        await click('4 years/s');
        expect((find('Faster') as HTMLButtonElement).disabled).toBe(true);
        await click('Date and speed');
        expect(container.querySelector('.time-panel')).toBeNull();
    });

    it('is live only at the present, in real time, and offers the way back otherwise', async () => {
        await start();
        await report(new Date().toISOString());
        expect(container.querySelector('.live')).not.toBeNull();
        await click('Pause');
        expect(container.querySelector('.live')).toBeNull();
        await click('Play'); await click('Faster');
        await report('1986-03-01T12:34:56.000Z');
        expect(container.querySelector('.simulation-date')?.textContent).toContain('1 Mar 1986 12:34:56');
        await click('Now');
        expect(scene.settings).toMatchObject({ timeScale: 1, paused: false });
        expect(Math.abs(scene.settings!.epoch - Date.now() / 1000)).toBeLessThan(2);
    });

    it('remembers a chosen date but uses the current clock on future loads after Now', async () => {
        const epoch = Date.parse('2001-02-03T04:05:00Z') / 1000;
        savePreferences({ ...readPreferences(), epoch, darkSideFill: 0.7, showLabels: false });
        await start();
        expect(scene.settings).toMatchObject({ epoch, darkSideFill: 0.7, showLabels: false });
        await report(new Date(epoch * 1000).toISOString());
        await click('Now');
        expect(JSON.parse(localStorage.getItem(PREFERENCES_KEY)!)).toMatchObject({ epoch: null });
        await reload();
        expect(Math.abs(scene.settings!.epoch - Date.now() / 1000)).toBeLessThan(2);
    });
});

it('restores changed settings, speed and pause on reload', async () => {
    await start();
    await click('Settings');
    for (const label of ['Low', 'Adaptive resolution', 'Automatic exposure', 'Names', 'Fictional extras', 'Orbit guides', 'Performance measurements']) await click(label);
    await click('Date and speed'); await click('6 hours/s'); await click('Pause');
    const changed = { adaptive: false, autoExposure: false, showLabels: false, fiction: false, showOrbits: false, timeScale: TIME_PRESETS.HOUR_6, paused: true, diagnostics: true };
    expect(readPreferences()).toMatchObject(changed);
    await reload();
    expect(scene.settings).toMatchObject({ ...changed, quality: 'low' });
    await click('Settings');
    expect(find('Low')!.getAttribute('aria-pressed')).toBe('true');
    expect(find('Names')!.getAttribute('aria-pressed')).toBe('false');
    expect(find('Play')).toBeDefined();
});

it('names the destination of a trip and lets it be skipped', async () => {
    await start();
    expect(container.querySelector('.trip')).toBeNull();
    await act(async () => scene.settings!.onTravel!({ name: 'Neptune', progress: 0.25 }));
    expect(container.querySelector('.trip')?.textContent).toContain('Travelling to Neptune');
    expect(container.querySelector<HTMLElement>('.trip-track > span')!.style.transform).toBe('scaleX(0.25)');
    await click('Skip');
    expect(scene.controller!.skipTrip).toHaveBeenCalledOnce();
    await act(async () => scene.settings!.onTravel!(null));
    expect(container.querySelector('.trip')).toBeNull();
});

it('flies the jet without size controls or FTL, and forgets it on reload', async () => {
    await start();
    await click('Fly jet');
    expect(scene.settings).toMatchObject({ jetEnabled: true });
    const card = container.querySelector('.flight-card')!;
    expect(card.querySelector('.card-title')?.textContent).toBe('Jet flight');
    expect(card.querySelector('input')).toBeNull();
    expect(card.textContent).toContain('Add speed, kept on release');
    expect(card.textContent).toContain('Normal cruise is 100 km/s');
    expect(card.textContent).not.toContain('FTL');
    await act(async () => { scene.settings!.onJetFlight!({ throttle: 0.4, boosting: false }); scene.settings!.onSpeed(42.5); });
    expect(card.querySelector('.flight-throttle .value')?.textContent).toBe('40%');
    expect(card.querySelector('.flight-speed .value')?.textContent).toBe('42.5 km/s');
    await click('Exit jet');
    expect(scene.settings).toMatchObject({ jetEnabled: false });
    await click('Fly jet'); await reload();
    expect(scene.settings).toMatchObject({ jetEnabled: false });
});

it('tells what is nearest in free flight, and goes there', async () => {
    await start();
    await act(async () => scene.settings!.onNearest({ name: 'Moon', distance: 12345 }));
    expect(container.querySelector('.nearest-object')?.textContent).toBe('Moon');
    expect(container.querySelector('.nearest-distance')?.textContent).toBe('12,345 km');
    await click('Visit');
    expect(scene.controller!.lock.mock.lastCall![0]).toMatchObject({ label: 'Moon' });
});
