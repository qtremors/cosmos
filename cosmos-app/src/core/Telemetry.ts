import type { JetFlightState } from './JetFlight';
import type { PerformanceSnapshot } from './Performance';
import type { LockedInfo, Trip } from './SceneController';
import { createStore } from './Store';

/** Readings that the scene renews several times a second. */
export const createTelemetry = () => ({
    date: createStore(new Date().toISOString()),
    /** Whether that date is today's, to the second. */
    present: createStore(true),
    /** Of the camera or the jet, in km/s. */
    speed: createStore(0),
    selected: createStore<LockedInfo | null>(null),
    nearest: createStore<{ name: string; distance: number } | null>(null),
    jet: createStore<JetFlightState>({ throttle: 0, boosting: false }),
    trip: createStore<Trip | null>(null),
    performance: createStore<PerformanceSnapshot | null>(null),
});
export type Telemetry = ReturnType<typeof createTelemetry>;
