import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { listDestinations } from '../core/Destinations';
import type { EntityInfo } from '../core/Entity';
import { findMoments, type Moment } from '../core/Moments';
import type { SystemId } from '../core/SystemId';
import { TOUCH, useMedia } from '../hooks/useMedia';
import { MomentList } from './MomentsPanel';
import { Panel } from './Panel';

interface Props {
    entities: EntityInfo[];
    system: SystemId;
    selected: EntityInfo | null;
    onVisit: (entity: EntityInfo) => void;
    /** A visit seems likely. */
    onPrepare: (entity: EntityInfo) => void;
    onMoment: (moment: Moment) => void;
    onClose: () => void;
}

/** Milliseconds of pointing at a name before its world is prepared, so that passing over a list prepares nothing. */
const DWELL = 90;

export function ExplorePanel({ entities, system, selected, onVisit, onPrepare, onMoment, onClose }: Props) {
    const [query, setQuery] = useState('');
    const [only, setOnly] = useState<string | null>(null);
    const touch = useMedia(TOUCH);
    const listRef = useRef<HTMLDivElement>(null);
    const dwell = useRef<ReturnType<typeof setTimeout>>(undefined);
    const groups = useMemo(() => listDestinations(entities, system, query), [entities, system, query]);
    const moments = query.trim() ? findMoments(query) : [];
    // A search looks everywhere, whatever kind was chosen before.
    const shown = only && !query.trim() ? groups.filter(({ label }) => label === only) : groups;
    const listed = shown.length ? shown : groups;

    const point = (entity: EntityInfo) => { clearTimeout(dwell.current); dwell.current = setTimeout(() => onPrepare(entity), DWELL); };
    const leave = () => clearTimeout(dwell.current);
    const visit = (entity: EntityInfo) => { leave(); onVisit(entity); };

    /** Arrow keys walk through the list, from the search field and back to it. */
    const walk = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        const items = [...listRef.current?.querySelectorAll<HTMLButtonElement>('.object-item, .moment-item') ?? []];
        const at = items.indexOf(document.activeElement as HTMLButtonElement), next = at + (event.key === 'ArrowDown' ? 1 : -1);
        event.preventDefault();
        if (next < 0) listRef.current?.querySelector('input')?.focus(); else items[Math.min(next, items.length - 1)]?.focus();
    };

    return <div className="panel-keys" ref={listRef} onKeyDown={walk}>
        <Panel id="explore-panel" title="Explore" onClose={onClose} focus={touch ? undefined : 'input'} header={
            <div className="explore-tools">
                <input type="search" className="field" aria-label="Find an object" placeholder="Find a planet, moon, comet or date…" value={query} autoComplete="off" spellCheck={false}
                    onChange={event => setQuery(event.target.value)}
                    onKeyDown={event => {
                        if (event.key !== 'Enter' || !query.trim()) return;
                        event.preventDefault();
                        const first = groups[0]?.entities[0];
                        if (first) visit(first); else if (moments[0]) onMoment(moments[0]);
                    }} />
                {!query.trim() && groups.length > 2 && <div className="chips" role="group" aria-label="Kind of object">
                    <button type="button" className="chip" aria-pressed={listed === groups} onClick={() => setOnly(null)}>All</button>
                    {groups.map(({ label }) => <button type="button" key={label} className="chip" aria-pressed={listed !== groups && only === label} onClick={() => setOnly(label)}>{label}</button>)}
                </div>}
            </div>}>
            {listed.map(({ label, entities: members }) => <section className="group" key={label} aria-label={label}>
                <h3>{label}</h3>
                <div className="object-grid">{members.map(entity => (
                    <button type="button" key={entity.id} className="object-item" aria-pressed={selected?.id === entity.id}
                        onPointerEnter={() => point(entity)} onPointerLeave={leave} onFocus={() => point(entity)} onBlur={leave} onClick={() => visit(entity)}>
                        <span className="dot" style={{ backgroundColor: entity.color }} aria-hidden="true" />
                        <span className="name">{entity.label}</span>
                    </button>
                ))}</div>
            </section>)}
            {moments.length > 0 && <section className="group" aria-label="Moments"><h3>Moments</h3><MomentList moments={moments} onVisit={onMoment} /></section>}
            {!groups.length && !moments.length && <p className="note empty">Nothing here is called “{query.trim()}”.</p>}
        </Panel>
    </div>;
}
