import { MOMENTS, type Moment } from '../core/Moments';

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Dates to jump to, each with a place to see it from. */
export function MomentsList({ query, onVisit }: { query: string; onVisit: (moment: Moment) => void }) {
    const wanted = query.trim().toLowerCase();
    const moments = MOMENTS.filter(({ title, target, date }) => `${title} ${target} ${date}`.toLowerCase().includes(wanted));
    if (!moments.length) return null;
    return (
        // Folded, because the worlds themselves come first; a search looks inside.
        <details className="object-category" open={Boolean(wanted)}>
            <summary className="category-header moment-summary">Moments <span>eclipses, comets and missions</span></summary>
            <div className="moment-list">
                {moments.map(moment => (
                    <button type="button" key={moment.id} className="moment-item" onClick={() => onVisit(moment)}>
                        <span className="moment-title">{moment.title}</span>
                        <time dateTime={moment.date}>{DAY.format(new Date(moment.date))}</time>
                        <span className="moment-note">{moment.note}</span>
                    </button>
                ))}
            </div>
        </details>
    );
}
