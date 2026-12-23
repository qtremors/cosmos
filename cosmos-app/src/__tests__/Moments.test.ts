import * as THREE from 'three';
import { expect, it } from 'vitest';
import { BODY_DATA } from '../core/BodyData';
import { sunlitArrival } from '../core/ArrivalView';
import { bodyOrientation, bodyState, MAX_DATE, MIN_DATE } from '../core/Ephemeris';
import { MOMENTS } from '../core/Moments';
import { UNITS_PER_AU, kmToUnits } from '../core/PhysicalScale';
import { visibleDiscFraction } from '../core/SolarOcclusion';

const at = (id: string) => Date.parse(MOMENTS.find(moment => moment.id === id)!.date) / 1000;
const sunHeight = (name: string, time: number) => {
    const north = new THREE.Vector3(0, 1, 0).applyQuaternion(bodyOrientation(name, time, false));
    return 90 - THREE.MathUtils.radToDeg(north.angleTo(bodyState(name, time).position.clone().negate()));
};

it('lists supported dates in order, each for a world that exists', () => {
    const dates = MOMENTS.map(({ date }) => Date.parse(date));
    expect(dates).toEqual([...dates].sort((a, b) => a - b));
    expect(new Set(MOMENTS.map(({ id }) => id)).size).toBe(MOMENTS.length);
    for (const { date, target } of MOMENTS) {
        expect(Date.parse(date)).toBeGreaterThan(Date.parse(MIN_DATE));
        expect(Date.parse(date)).toBeLessThan(Date.parse(MAX_DATE));
        expect(BODY_DATA[target], target).toBeDefined();
    }
});

it('has the Moon wholly in Earth’s shadow for the lunar eclipse', () => {
    const time = at('lunar-eclipse'), moon = bodyState('Moon', time).position, sun = bodyState('Earth', time).position.clone().add(moon).negate(), earth = moon.clone().negate();
    expect(visibleDiscFraction(Math.asin(kmToUnits(695700) / sun.length()), Math.asin(kmToUnits(6378.137) / earth.length()), earth.angleTo(sun))).toBe(0);
});

it('lets the Moon’s shadow fall on Earth for the solar eclipse', () => {
    const time = at('solar-eclipse'), moon = bodyState('Moon', time).position, sunward = bodyState('Earth', time).position.clone().negate().normalize();
    expect(moon.dot(sunward)).toBeGreaterThan(0);
    const missKm = moon.clone().addScaledVector(sunward, -moon.dot(sunward)).length() / kmToUnits(1);
    // Published gamma is 0.142 Earth radii.
    expect(missKm / 6378.137).toBeCloseTo(0.142, 1);
});

it('shows Saturn’s rings edge-on in May 2025 and its northern summer in 2017', () => {
    expect(Math.abs(sunHeight('Saturn', at('ring-plane')))).toBeLessThan(0.1);
    expect(sunHeight('Saturn', at('cassini'))).toBeGreaterThan(26);
});

it('finds the bright comets near the Sun, and 67P still far out when Philae landed', () => {
    for (const { date, target, wide } of MOMENTS.filter(moment => moment.wide)) expect(bodyState(target, Date.parse(date) / 1000).position.length() / UNITS_PER_AU, `${target} ${wide}`).toBeLessThan(1);
    expect(bodyState('Churyumov-Gerasimenko', at('philae')).position.length() / UNITS_PER_AU).toBeCloseTo(2.99, 1);
});

it('arrives from the side it is asked to', () => {
    const position = new THREE.Vector3(200, 0, 0), towardsSun = new THREE.Vector3(-1, 0, 0);
    const angle = (degrees?: number) => THREE.MathUtils.radToDeg(sunlitArrival(position, degrees)!.angleTo(towardsSun));
    expect(angle(14)).toBeLessThan(21);
    expect(angle()).toBeCloseTo(49.5, 0);
    expect(angle(78)).toBeGreaterThan(70);
});
