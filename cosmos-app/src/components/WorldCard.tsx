import { BODY_DATA } from '../core/BodyData';
import { kindOf, moonsOf, parentOf } from '../core/Destinations';
import { EntityCategory, type EntityInfo } from '../core/Entity';
import { formatDistance, formatLightTime, formatPeriod, formatSpeed } from '../core/Format';
import type { Telemetry } from '../core/Telemetry';
import { useStore } from '../hooks/useStore';
import { Icon } from './Icon';

interface Props {
    entity: EntityInfo;
    entities: readonly EntityInfo[];
    telemetry: Telemetry;
    expanded: boolean; onExpand: (expanded: boolean) => void;
    onVisit: (entity: EntityInfo) => void;
    onView: (wide: boolean) => void;
    onLeave: () => void;
}

/** Bodies whose positions come from a full planetary theory rather than from a fixed ellipse. */
const PRECISE = new Set(['Sun', 'Mercury', 'Venus', 'Earth', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto', 'Moon', 'Io', 'Europa', 'Ganymede', 'Callisto']);
const DWARFS = new Set(['Ceres', 'Eris', 'Haumea', 'Makemake']);

const isBelt = ({ label }: EntityInfo) => label.includes('Belt');
function describe(entity: EntityInfo): string {
    const known = BODY_DATA[entity.label]?.fact;
    if (known) return known;
    if (isBelt(entity)) return 'A representative population of small bodies at physical sizes and orbital distances.';
    if (entity.label === 'Black Hole') return 'A black hole the size of Sagittarius A*, with 4.3 million times the Sun’s mass. Light bends around it, so the far side of its glowing disk appears above and below the shadow.';
    return entity.isSystemProxy ? 'A navigation destination for exploring this system.' : 'A stylized or fictional object included for exploration. Its appearance and scale are artistic choices.';
}

/** What is being visited: what it is, how it moves, and where to go from here. */
export function WorldCard({ entity, entities, telemetry, expanded, onExpand, onVisit, onView, onLeave }: Props) {
    const moons = moonsOf(entity, entities), parent = parentOf(entity, entities);
    return <section className={`panel world-card${expanded ? '' : ' is-collapsed'}`} aria-labelledby="world-title" data-ui>
        <header className="card-header">
            <span className="dot" style={{ backgroundColor: entity.color }} aria-hidden="true" />
            <div className="card-heading">
                <h2 className="card-title" id="world-title">{entity.label}</h2>
                <p className="note">{kindOf(entity)}{parent && <> of <button type="button" className="link" onClick={() => onVisit(parent)}>{parent.label}</button></>}</p>
            </div>
            <button type="button" className="icon-button turn" aria-expanded={expanded} aria-controls="world-details" aria-label={expanded ? 'Hide details' : 'Show details'} title={expanded ? 'Hide details' : 'Show details'} onClick={() => onExpand(!expanded)}><Icon name="chevron" /></button>
            <button type="button" className="icon-button" aria-label="Leave" title="Fly freely from here (Esc)" onClick={onLeave}><Icon name="close" /></button>
        </header>
        {expanded && <div className="panel-body" id="world-details">
            <p>{describe(entity)}</p>
            {entity.wide && <div className="button-row">
                <button type="button" className="button" onClick={() => onView(false)}>Close-up</button>
                <button type="button" className="button" onClick={() => onView(true)}>{entity.wide.label}</button>
            </div>}
            <Figures entity={entity} telemetry={telemetry} />
            {moons.length > 0 && <div className="row"><h3>{moons.length === 1 ? 'Moon' : 'Moons'}</h3>
                <div className="chips">{moons.map(moon => <button type="button" className="chip" key={moon.id} onClick={() => onVisit(moon)}>{moon.label}</button>)}</div>
            </div>}
            <AboutModel entity={entity} />
        </div>}
    </section>;
}

function Figures({ entity, telemetry }: Pick<Props, 'entity' | 'telemetry'>) {
    const live = useStore(telemetry.selected), data = BODY_DATA[entity.label];
    // The reading follows a moment later than the selection.
    const current = live?.name === entity.label ? live : null, fromSun = current?.refName === 'Sun' && current.showOrbitalSpeed;
    const reference = current ? current.refDist * 1e6 : 0;
    return <dl className="figures">
        {data && <div><dt>Diameter</dt><dd>{(data.radiusKm * 2).toLocaleString('en', { maximumFractionDigits: 0 })} km</dd></div>}
        <div className="view-distance"><dt>From you</dt><dd>{current ? formatDistance(current.viewDistanceKm) : '–'}</dd></div>
        {current && entity.category !== EntityCategory.STAR && <div className="reference-distance"><dt>From {current.refName}</dt><dd>{formatDistance(reference)}</dd></div>}
        {current?.showOrbitalSpeed && <div><dt>Orbital speed</dt><dd>{formatSpeed(current.orbitalSpeed)}</dd></div>}
        {data?.periodDays && <div><dt>One orbit</dt><dd>{formatPeriod(data.periodDays)}</dd></div>}
        {fromSun && <div><dt>Sunlight takes</dt><dd>{formatLightTime(reference)}</dd></div>}
    </dl>;
}

/** Where the numbers come from and what is only illustrative, for those who want to know. */
function AboutModel({ entity }: { entity: EntityInfo }) {
    const data = BODY_DATA[entity.label], comet = entity.category === EntityCategory.COMET, precise = PRECISE.has(entity.label);
    const notes: string[] = [];
    if (comet) notes.push('Its head and tails grow near the Sun and fade beyond the asteroid belt. Their shape follows sunlight, the solar wind and the comet’s motion; their brightness is a viewing aid.');
    if (entity.label === 'Black Hole') notes.push('Light paths, Doppler brightening and redshift follow general relativity for a non-spinning black hole. Its location, disk colour and sped-up rotation are artistic choices.');
    if (isBelt(entity)) notes.push('Small markers make the rocks visible in wide views; marker size is a viewing aid. These rocks are not individually catalogued asteroids. Ceres and the named dwarf planets use sourced orbital elements.');
    if (data) {
        notes.push(`True physical scale. ${comet ? 'Two-body orbits from JPL Horizons elements, one set for each of several returns to the Sun.' : precise ? 'Dated geometric positions from Astronomy Engine. Planet and lunar poles and spin use IAU models.' : 'Two-body orbit from JPL Horizons elements at 8 Oct 2026 TDB. Positions become less accurate away from that epoch as precession and perturbations accumulate.'} Orbit lines show instantaneous osculating ellipses.`);
        if (comet || DWARFS.has(entity.label)) notes.push('Surface appearance is illustrative. Small-body shape and rotation periods are approximate; pole orientation and texture meridians are illustrative.');
        notes.push('Textures are static illustrations, not current weather or an authoritative map of the prime meridian. Background stars are real, catalogued positions.');
    }
    if (!notes.length) return null;
    return <details className="about">
        <summary>How accurate is this?</summary>
        {notes.map(note => <p className="note" key={note}>{note}</p>)}
        {data && <p className="note"><a href={precise ? 'https://github.com/cosinekitty/astronomy' : 'https://ssd.jpl.nasa.gov/horizons/'} target="_blank" rel="noreferrer">Orbit model: {precise ? 'Astronomy Engine' : 'JPL Horizons elements'}</a></p>}
        {data && <p className="note"><a href={data.source} target="_blank" rel="noreferrer">Source: NASA Science</a></p>}
    </details>;
}
