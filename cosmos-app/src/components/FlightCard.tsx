import type { EntityInfo } from '../core/Entity';
import { formatDistance } from '../core/Format';
import type { JetStatus } from '../core/JetConfig';
import type { Telemetry } from '../core/Telemetry';
import { useStore } from '../hooks/useStore';

interface Props {
    jet: boolean;
    status: JetStatus;
    entities: readonly EntityInfo[];
    telemetry: Telemetry;
    onVisit: (entity: EntityInfo) => void;
}

/** Speed and surroundings while nothing is being visited. */
export function FlightCard({ jet, status, entities, telemetry, onVisit }: Props) {
    return <section className="panel flight-card" aria-labelledby="flight-title" data-ui>
        <h2 className="card-title" id="flight-title">{jet ? 'Jet flight' : 'Free flight'}</h2>
        <Speed telemetry={telemetry} />
        {jet && <Throttle telemetry={telemetry} />}
        {/* Idle here means that the 3D view itself is still starting. */}
        {jet && (status === 'idle' || status === 'loading') && <p className="note" role="status">Loading jet…</p>}
        {jet && status === 'failed' && <p className="note" role="status">Jet unavailable. Use Retry loading to try again.</p>}
        <Nearest entities={entities} telemetry={telemetry} jet={jet} onVisit={onVisit} />
        {jet && <details className="about">
            <summary>Flying the 20 m jet</summary>
            <dl className="keys">
                <div><dt><kbd>W</kbd> <kbd>S</kbd></dt><dd>Thrust and brake</dd></div>
                <div><dt><kbd>A</kbd> <kbd>D</kbd></dt><dd>Bank and turn</dd></div>
                <div><dt><kbd>R</kbd> <kbd>F</kbd></dt><dd>Nose up and down</dd></div>
                <div><dt><kbd>Q</kbd> <kbd>E</kbd></dt><dd>Roll</dd></div>
                <div><dt><kbd>Shift</kbd></dt><dd>Add speed, kept on release</dd></div>
            </dl>
            <p className="note">Normal cruise is 100 km/s, slower near surfaces. S slows to it; release and press S again to stop. Drag to steer, scroll for throttle, J or Esc to leave.</p>
        </details>}
    </section>;
}

function Speed({ telemetry }: Pick<Props, 'telemetry'>) {
    const speed = useStore(telemetry.speed);
    // As a plain number, since it changes too fast for units that change with it.
    return <p className="flight-speed"><span className="value">{speed.toLocaleString('en', { useGrouping: false })} km/s</span></p>;
}

function Throttle({ telemetry }: Pick<Props, 'telemetry'>) {
    const { throttle, boosting } = useStore(telemetry.jet), percent = Math.round(throttle * 100);
    return <div className="flight-throttle">
        <span className="note">{boosting ? 'Boost cruise' : 'Throttle'}</span><span className="value">{percent}%</span>
        <span className={`gauge${boosting ? ' is-boosting' : ''}`} aria-hidden="true"><span style={{ transform: `scaleX(${boosting ? 1 : Math.min(1, throttle)})` }} /></span>
    </div>;
}

function Nearest({ telemetry, entities, jet, onVisit }: Pick<Props, 'telemetry' | 'entities' | 'jet' | 'onVisit'>) {
    const nearest = useStore(telemetry.nearest), entity = entities.find(({ label }) => label === nearest?.name);
    if (!nearest) return null;
    return <div className="nearest" title={`Distance from the ${jet ? 'jet' : 'camera'} to its centre. Orbiting objects keep moving when you stop.`}>
        <p><span className="note">Nearest</span> <span className="nearest-object">{nearest.name}</span> <span className="nearest-distance">{formatDistance(nearest.distance)}</span></p>
        {entity && !jet && <button type="button" className="button small" onClick={() => onVisit(entity)}>Visit</button>}
    </div>;
}
