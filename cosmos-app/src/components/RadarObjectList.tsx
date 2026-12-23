import { useEffect, useRef, useState } from 'react';
import { EntityCategory, type EntityInfo } from '../core/Entity';
import { SystemId } from '../core/SystemId';
import type { Moment } from '../core/Moments';
import { MomentsList } from './MomentsList';
import { PanelToggle } from './PanelToggle';

interface RadarObjectListProps {
    isOpen: boolean;
    entities: EntityInfo[];
    currentSystem: string;
    lockedEntity?: EntityInfo | null;
    onLockConfig: (entity: EntityInfo) => void;
    onToggle: () => void;
    onMoment: (moment: Moment) => void;
}

const GROUPS = [
    { category: EntityCategory.STAR, label: 'Stars' },
    { category: EntityCategory.PLANET, label: 'Planets' },
    { category: EntityCategory.DWARF_PLANET, label: 'Dwarf planets' },
    { category: EntityCategory.COMET, label: 'Comets' },
    { category: EntityCategory.MOON, label: 'Moons' },
    { category: EntityCategory.ASTEROID, label: 'Small-body belts' },
    { category: EntityCategory.NEXUS, label: 'Nexus' },
    { category: EntityCategory.MOUNTAIN, label: 'Mountains & Terrain' },
    { category: EntityCategory.STRUCTURE, label: 'Structures' },
    { category: EntityCategory.INHABITANT, label: 'Inhabitants' },
    { category: EntityCategory.SHIP, label: 'Ships' },
    { category: EntityCategory.EASTER_EGG, label: 'Other Objects' },
];

export function RadarObjectList({ isOpen, entities, currentSystem, lockedEntity, onLockConfig, onToggle, onMoment }: RadarObjectListProps) {
    const panelRef = useRef<HTMLElement>(null);
    const [query, setQuery] = useState('');
    const [collapsed, setCollapsed] = useState(false);
    useEffect(() => {
        if (isOpen) panelRef.current?.querySelector<HTMLButtonElement>('[aria-label="Close objects and settings"]')?.focus();
    }, [isOpen]);
    if (!isOpen) return null;

    const system = lockedEntity?.system ?? (currentSystem === 'Solar System' ? SystemId.SOLAR_SYSTEM : currentSystem === 'Quantumania' ? SystemId.QUANTUMANIA : SystemId.INTERSTELLAR);
    const matches = (entity: EntityInfo) => entity.label.toLowerCase().includes(query.trim().toLowerCase());
    const destinations = entities.filter(entity => entity.isSystemProxy || entity.system === SystemId.INTERSTELLAR);
    const objects = entities.filter(entity => !entity.isSystemProxy && entity.system === system && matches(entity));

    const renderObject = (entity: EntityInfo) => (
        <button type="button" key={entity.id} className={`object-item ${entity.isSystemProxy ? 'system-link' : ''}`}
            aria-pressed={lockedEntity?.id === entity.id} onClick={() => onLockConfig(entity)}>
            <span className="dot" style={{ backgroundColor: entity.color }} aria-hidden="true" />
            <span className="name">{entity.label}</span>
        </button>
    );

    return (
        <section className={`radar-panel${collapsed ? ' is-collapsed' : ''}`} ref={panelRef} aria-labelledby="objects-title" data-ui>
            <div className="panel-header">
                <h2 id="objects-title">Explore Objects</h2>
                <div className="panel-actions"><PanelToggle name="object list" collapsed={collapsed} controls="object-list-content" onToggle={() => setCollapsed(value => !value)} /><button type="button" className="close-btn" onClick={onToggle} aria-label="Close objects and settings">×</button></div>
            </div>
            <div className="radar-content" id="object-list-content" hidden={collapsed}>
            <label className="object-search">
                <span className="sr-only">Find an object</span>
                <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Find an object…" />
            </label>
            <div className="panel-content">
                <MomentsList query={query} onVisit={onMoment} />
                <div className="object-category">
                    <div className="category-header">Navigation & Deep Space</div>
                    <div className="object-list">{destinations.filter(matches).map(renderObject)}</div>
                </div>
                {GROUPS.map(group => {
                    const items = objects.filter(entity => entity.category === group.category && entity.system !== SystemId.INTERSTELLAR);
                    return items.length > 0 && (
                        <div className="object-category" key={group.category}>
                            <div className="category-header">{group.label}</div>
                            <div className="object-grid">{items.map(renderObject)}</div>
                        </div>
                    );
                })}
                {query && objects.length === 0 && !destinations.some(matches) && <p className="empty-state">No objects match “{query}”.</p>}
            </div>
            </div>
        </section>
    );
}
