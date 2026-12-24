import { formatDate } from '../core/Format';
import { MOMENTS, type Moment } from '../core/Moments';
import { Panel } from './Panel';

export function MomentList({ moments, onVisit }: { moments: readonly Moment[]; onVisit: (moment: Moment) => void }) {
    return <div className="moment-list">{moments.map(moment => (
        <button type="button" key={moment.id} className="moment-item" onClick={() => onVisit(moment)}>
            <span className="moment-title">{moment.title}</span>
            <time dateTime={moment.date}>{formatDate(moment.date)}</time>
            <span className="note">{moment.note}</span>
        </button>
    ))}</div>;
}

/** Dates to jump to, each with a place to see it from. */
export function MomentsPanel({ now, onVisit, onClose }: { now: number; onVisit: (moment: Moment) => void; onClose: () => void }) {
    const past = MOMENTS.filter(({ date }) => Date.parse(date) <= now), future = MOMENTS.filter(({ date }) => Date.parse(date) > now);
    return <Panel id="moments-panel" title="Moments" onClose={onClose}>
        <p className="note">Travel to a date and the best place to see it from. “Now” in the time bar brings you back.</p>
        {future.length > 0 && <section className="group" aria-label="To come"><h3>To come</h3><MomentList moments={future} onVisit={onVisit} /></section>}
        {past.length > 0 && <section className="group" aria-label="In the past"><h3>In the past</h3><MomentList moments={past.reverse()} onVisit={onVisit} /></section>}
    </Panel>;
}
