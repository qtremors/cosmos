import { EntityCategory, type EntityInfo } from './Entity';
import { SystemId } from './SystemId';

const GROUPS = [
    { label: 'Star', plural: 'Stars', category: EntityCategory.STAR },
    { label: 'Planet', plural: 'Planets', category: EntityCategory.PLANET },
    { label: 'Dwarf planet', plural: 'Dwarf planets', category: EntityCategory.DWARF_PLANET },
    { label: 'Moon', plural: 'Moons', category: EntityCategory.MOON },
    { label: 'Comet', plural: 'Comets', category: EntityCategory.COMET },
    { label: 'Small bodies', plural: 'Belts', category: EntityCategory.ASTEROID },
    { label: 'Nexus', plural: 'Nexus', category: EntityCategory.NEXUS },
    { label: 'Terrain', plural: 'Mountains and terrain', category: EntityCategory.MOUNTAIN },
    { label: 'Structure', plural: 'Structures', category: EntityCategory.STRUCTURE },
    { label: 'Inhabitant', plural: 'Inhabitants', category: EntityCategory.INHABITANT },
    { label: 'Ship', plural: 'Ships', category: EntityCategory.SHIP },
    { label: 'Fictional', plural: 'Fictional extras', category: EntityCategory.EASTER_EGG },
] as const;
const PLACES = 'Places';

export interface DestinationGroup { label: string; entities: EntityInfo[] }

/** What kind of thing an entity is, in the singular. */
export const kindOf = ({ category, isSystemProxy }: EntityInfo): string => isSystemProxy ? 'Star system' : GROUPS.find(group => group.category === category)?.label ?? 'Object';

/** The body that an entity goes round, if that is a destination too. */
export const parentOf = (entity: EntityInfo, entities: readonly EntityInfo[]): EntityInfo | null =>
    entity.category === EntityCategory.MOON ? entities.find(({ mesh }) => mesh === entity.mesh.parent) ?? null : null;

export const moonsOf = (entity: EntityInfo, entities: readonly EntityInfo[]): EntityInfo[] =>
    entity.isSystemProxy ? [] : entities.filter(other => other.category === EntityCategory.MOON && other.mesh.parent === entity.mesh);

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** How well a name fits a search: lower is better, and null is not at all. */
export function matchRank(label: string, query: string): number | null {
    const name = plain(label), wanted = plain(query.trim());
    if (name === wanted) return 0;
    if (name.startsWith(wanted)) return 1;
    if (name.split(/[^\p{L}\p{N}]+/u).some(word => word.startsWith(wanted))) return 2;
    return name.includes(wanted) ? 3 : null;
}

/**
 * Destinations in the order to list them. Without a search these are the ones in the present system and the ways to
 * others. A search covers every system, and also finds the moons of a planet by the planet's name.
 */
export function listDestinations(entities: readonly EntityInfo[], system: SystemId, query = ''): DestinationGroup[] {
    const searching = query.trim() !== '';
    const isPlace = (entity: EntityInfo) => entity.isSystemProxy || entity.system === SystemId.INTERSTELLAR;
    const rank = (entity: EntityInfo) => {
        const own = matchRank(entity.label, query);
        if (own !== null) return own;
        const parent = parentOf(entity, entities);
        return parent && matchRank(parent.label, query) !== null ? 4 : null;
    };
    const wanted = entities.filter(entity => searching ? rank(entity) !== null : isPlace(entity) || entity.system === system);
    if (searching) wanted.sort((a, b) => rank(a)! - rank(b)!);
    const groups: DestinationGroup[] = GROUPS.map(({ plural, category }) => ({ label: plural, entities: wanted.filter(entity => !isPlace(entity) && entity.category === category) }));
    groups.push({ label: PLACES, entities: wanted.filter(isPlace) });
    const filled = groups.filter(group => group.entities.length);
    // The group with the best match leads, so that Enter visits what is at the top.
    return searching ? filled.sort((a, b) => rank(a.entities[0])! - rank(b.entities[0])!) : filled;
}
