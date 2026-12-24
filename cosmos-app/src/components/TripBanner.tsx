import type { Store } from '../core/Store';
import type { Trip } from '../core/SceneController';
import { useStore } from '../hooks/useStore';
import { Icon } from './Icon';

/** Where a trip leads, how far along it is, and a way to be there at once. */
export function TripBanner({ trip, onSkip }: { trip: Store<Trip | null>; onSkip: () => void }) {
    const current = useStore(trip);
    if (!current) return null;
    return <section className="panel trip" aria-label="Trip" data-ui>
        <p role="status">Travelling to <strong>{current.name}</strong></p>
        <button type="button" className="button small" onClick={onSkip}><Icon name="skip" filled />Skip</button>
        <span className="trip-track" aria-hidden="true"><span style={{ transform: `scaleX(${current.progress})` }} /></span>
    </section>;
}
