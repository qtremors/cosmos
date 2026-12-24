import { TIME_PRESETS } from './TimeConfig';

/** A date worth travelling to, and where to look. */
export interface Moment {
    id: string;
    title: string;
    note: string;
    /** UTC. */
    date: string;
    /** Label of the world to visit. */
    target: string;
    /** Step back to the world's wide view. */
    wide?: boolean;
    /** Arrive on the side that faces the Sun squarely, to see a shadow cross it. */
    noon?: boolean;
    /** Arrive from the direction of this world. */
    from?: string;
    /** Speed of time on arrival. */
    speed?: number;
}

/** In order of date. Dates come from published ephemerides and mission records, and tests compare them with the simulation. */
export const MOMENTS: readonly Moment[] = [
    { id: 'apollo-11', title: 'First Moon landing', note: 'Apollo 11 touches down in a lunar morning.', date: '1969-07-20T20:17:40Z', target: 'Moon', from: 'Earth' },
    { id: 'halley-1986', title: 'Halley’s Comet, 1986', note: 'Both tails, three weeks after its closest approach to the Sun.', date: '1986-03-01T00:00:00Z', target: 'Halley', wide: true },
    { id: 'voyager-neptune', title: 'Voyager 2 at Neptune', note: 'The only visit so far.', date: '1989-08-25T03:56:00Z', target: 'Neptune' },
    { id: 'hale-bopp', title: 'Great Comet Hale-Bopp', note: 'The comet of the century at its closest to the Sun.', date: '1997-04-01T00:00:00Z', target: 'Hale-Bopp', wide: true },
    { id: 'philae', title: 'Landing on a comet', note: 'Philae reaches 67P, still too far from the Sun for a tail.', date: '2014-11-12T15:34:00Z', target: 'Churyumov-Gerasimenko' },
    { id: 'pluto-flyby', title: 'New Horizons at Pluto', note: 'The first close look at Pluto and Charon.', date: '2015-07-14T11:49:00Z', target: 'Pluto' },
    { id: 'cassini', title: 'Cassini’s last day', note: 'Northern summer lights up Saturn’s six-sided polar jet stream.', date: '2017-09-15T11:55:00Z', target: 'Saturn' },
    { id: 'neowise', title: 'Comet NEOWISE', note: 'A week after rounding the Sun inside the orbit of Mercury.', date: '2020-07-10T00:00:00Z', target: 'NEOWISE', wide: true },
    { id: 'lunar-eclipse', title: 'Total lunar eclipse', note: 'The Moon turns copper red in Earth’s shadow.', date: '2022-11-08T10:59:00Z', target: 'Moon', from: 'Earth', speed: TIME_PRESETS.MIN_1 },
    { id: 'ring-plane', title: 'Saturn’s rings edge-on', note: 'The Sun shines along the rings, which nearly vanish.', date: '2025-05-06T00:00:00Z', target: 'Saturn' },
    { id: 'encke-2027', title: 'Comet Encke', note: 'The comet with the shortest year comes back to the Sun.', date: '2027-02-05T00:00:00Z', target: 'Encke', wide: true },
    { id: 'solar-eclipse', title: 'Total solar eclipse', note: 'The Moon’s shadow crosses North Africa.', date: '2027-08-02T10:07:00Z', target: 'Earth', noon: true, speed: TIME_PRESETS.MIN_1 },
    { id: 'halley-2061', title: 'Halley’s Comet, 2061', note: 'Its next return.', date: '2061-08-10T00:00:00Z', target: 'Halley', wide: true },
];

/** Moments whose title, place or date contains what was typed. */
export function findMoments(query: string): Moment[] {
    const wanted = query.trim().toLowerCase();
    return MOMENTS.filter(({ title, target, date }) => `${title} ${target} ${date.slice(0, 10)}`.toLowerCase().includes(wanted));
}
