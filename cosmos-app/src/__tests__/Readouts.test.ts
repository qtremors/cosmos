import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { kindOf, listDestinations, matchRank } from '../core/Destinations';
import { EntityCategory, type EntityInfo } from '../core/Entity';
import { formatDate, formatDistance, formatLightTime, formatPeriod, formatSpeed, formatTime } from '../core/Format';
import { createStore } from '../core/Store';
import { SystemId } from '../core/SystemId';
import { SPEEDS, TIME_PRESETS, isSpeed, speedName, stepSpeed } from '../core/TimeConfig';

it('writes quantities as a person would say them', () => {
    expect([0.25, 384400, 4_321_000, 149_597_871, 1.4075e9, 9.4607e12 * 4.25].map(formatDistance))
        .toEqual(['0.25 km', '384,400 km', '4.32 million km', '149.6 million km', '1.41 billion km', '4.25 light-years']);
    expect(formatDistance(NaN)).toBe('–');
    expect([384400, 149_597_871, 1.4075e9].map(formatLightTime)).toEqual(['1.3 s', '8 min 19 s', '1 h 18 min']);
    expect([0.32, 27.32, 687, 10759].map(formatPeriod)).toEqual(['7.7 hours', '27.3 days', '687 days', '29.5 years']);
    expect([9.784, 1234.5, 299792.458].map(formatSpeed)).toEqual(['9.78 km/s', '1,235 km/s', '1× light speed']);
    expect([formatDate('1986-03-01T23:59:00Z'), formatDate('1986-03-01', true), formatTime('1986-03-01T23:59:07.000Z')]).toEqual(['1 Mar 1986', '1 March 1986', '23:59:07']);
});

describe('speeds of time', () => {
    it('include every preset once, from slow to fast', () => {
        expect(SPEEDS.map(({ value }) => value)).toEqual(Object.values(TIME_PRESETS).sort((a, b) => a - b));
    });

    it('step up and down without passing the ends, also backwards', () => {
        expect([stepSpeed(1, 1), stepSpeed(1, -1), stepSpeed(TIME_PRESETS.MAX_SPEED, 1)]).toEqual([60, 1, TIME_PRESETS.MAX_SPEED]);
        expect([stepSpeed(-60, 1), stepSpeed(-60, -1)]).toEqual([-1800, -1]);
        // A speed from an older version joins the list again.
        expect(stepSpeed(64800, 1)).toBe(60);
        expect([isSpeed(-86400), isSpeed(64800)]).toEqual([true, false]);
        expect([speedName(1), speedName(-86400), speedName(5)]).toEqual(['Real time', '1 day/s back', '5×']);
    });
});

it('tells listeners only about real changes', () => {
    const store = createStore<{ name: string; distance: number } | null>(null), heard = vi.fn(), stop = store.subscribe(heard);
    store.set({ name: 'Moon', distance: 1 });
    const kept = store.get();
    store.set({ name: 'Moon', distance: 1 });
    expect(store.get()).toBe(kept);
    store.set({ name: 'Moon', distance: 2 }); store.set(null); store.set(null);
    expect(heard).toHaveBeenCalledTimes(3);
    stop(); store.set({ name: 'Io', distance: 3 });
    expect(heard).toHaveBeenCalledTimes(3);
});

describe('destinations', () => {
    const entity = (label: string, category: EntityCategory, more: Partial<EntityInfo> = {}): EntityInfo =>
        ({ id: label, label, category, color: '#fff', radius: 1, system: SystemId.SOLAR_SYSTEM, mesh: new THREE.Object3D(), ...more });
    const mars = entity('Mars', EntityCategory.PLANET), phobos = entity('Phobos', EntityCategory.MOON);
    mars.mesh.add(phobos.mesh);
    const all = [mars, phobos, entity('Makemake', EntityCategory.DWARF_PLANET), entity('Kuiper Belt', EntityCategory.ASTEROID),
        entity('Mars Base', EntityCategory.STRUCTURE, { system: SystemId.QUANTUMANIA }), entity('Quantumania', EntityCategory.PROXY, { isSystemProxy: true }),
        entity('Black Hole', EntityCategory.EASTER_EGG, { system: SystemId.INTERSTELLAR })];
    const list = (query = '', system = SystemId.SOLAR_SYSTEM) => listDestinations(all, system, query).map(({ label, entities }) => `${label}: ${entities.map(entity => entity.label).join(', ')}`);

    it('are those around, and the ways elsewhere', () => {
        expect(list()).toEqual(['Planets: Mars', 'Dwarf planets: Makemake', 'Moons: Phobos', 'Belts: Kuiper Belt', 'Places: Quantumania, Black Hole']);
        expect(list('', SystemId.QUANTUMANIA)).toEqual(['Structures: Mars Base', 'Places: Quantumania, Black Hole']);
    });

    it('are found everywhere, best match first', () => {
        expect(list('mars')).toEqual(['Planets: Mars', 'Structures: Mars Base', 'Moons: Phobos']);
        expect(list('base')).toEqual(['Structures: Mars Base']);
        expect(list('hole')).toEqual(['Places: Black Hole']);
        expect(list('zzz')).toEqual([]);
        expect([matchRank('Šumava', 'sum'), matchRank('Churyumov-Gerasimenko', 'gera'), matchRank('Titan', 'x')]).toEqual([1, 2, null]);
    });

    it('have a kind', () => expect(all.map(kindOf)).toEqual(['Planet', 'Moon', 'Dwarf planet', 'Small bodies', 'Structure', 'Star system', 'Fictional']));
});
