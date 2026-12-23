import { expect, it } from 'vitest';
import { AdaptiveResolution, RESOLUTION_STEPS } from '../core/AdaptiveResolution';

/** Run for a number of seconds on hardware whose frame time depends on the share of pixels drawn. */
function run(resolution: AdaptiveResolution, seconds: number, frame: (pixels: number) => number) {
    let changes = 0;
    for (let time = 0; time < seconds * 1000;) {
        const milliseconds = frame(resolution.scale ** 2);
        time += milliseconds;
        if (resolution.record(milliseconds)) changes++;
    }
    return changes;
}

it('stays at full resolution while motion is smooth, on displays of any speed', () => {
    for (const milliseconds of [4, 8.3, 16.7]) {
        const resolution = new AdaptiveResolution();
        expect(run(resolution, 60, () => milliseconds)).toBe(0);
        expect(resolution.scale).toBe(1);
    }
});

it('lowers the resolution until motion is smooth, and no further', () => {
    const resolution = new AdaptiveResolution();
    run(resolution, 10, pixels => 32 * pixels);
    expect(resolution.scale).toBeLessThan(1);
    expect(32 * resolution.scale ** 2).toBeLessThan(22);
    expect(resolution.scale).toBeGreaterThan(RESOLUTION_STEPS[RESOLUTION_STEPS.length - 1]);
    const slow = new AdaptiveResolution();
    run(slow, 60, pixels => 300 * pixels);
    expect(slow.scale).toBe(RESOLUTION_STEPS[RESOLUTION_STEPS.length - 1]);
});

it('returns to full sharpness when fewer pixels do not help, as on a 30 Hz display', () => {
    const resolution = new AdaptiveResolution();
    expect(run(resolution, 40, () => 33.3)).toBe(2);
    expect(resolution.scale).toBe(1);
});

it('sharpens again once there is time to spare', () => {
    const resolution = new AdaptiveResolution();
    run(resolution, 10, pixels => 40 * pixels);
    expect(resolution.scale).toBeLessThan(1);
    run(resolution, 60, pixels => Math.max(16.7, 15 * pixels));
    expect(resolution.scale).toBe(1);
});

it('tries more pixels ever more rarely where they never fit', () => {
    const resolution = new AdaptiveResolution(), frame = (pixels: number) => Math.max(16.7, 30 * pixels);
    run(resolution, 10, frame);
    const early = run(resolution, 120, frame), late = run(resolution, 120, frame);
    expect(early).toBeGreaterThan(0);
    expect(late).toBeLessThan(early);
});

it('ignores hiccups and interruptions, and starts afresh on request', () => {
    const resolution = new AdaptiveResolution();
    for (let index = 0; index < 400; index++) expect(resolution.record(index % 8 ? 16.7 : 90)).toBe(false);
    for (let index = 0; index < 100; index++) expect(resolution.record(5000)).toBe(false);
    run(resolution, 10, pixels => 60 * pixels);
    resolution.interrupt();
    expect(resolution.scale).toBeLessThan(1);
    resolution.reset();
    expect(resolution.scale).toBe(1);
});
