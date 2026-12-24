import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './Icon';

interface Props {
    id: string;
    title: string;
    children: ReactNode;
    onClose: () => void;
    /** Stays in place above what scrolls. */
    header?: ReactNode;
    /** Selector of what receives the focus on opening. The panel itself does otherwise. */
    focus?: string;
}

/** One of the panels that open from the toolbar. */
export function Panel({ id, title, children, onClose, header, focus }: Props) {
    const ref = useRef<HTMLElement>(null);
    useEffect(() => {
        const panel = ref.current;
        ((focus && panel?.querySelector<HTMLElement>(focus)) || panel)?.focus({ preventScroll: true });
        // Only on opening.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return <section id={id} className="panel drawer" ref={ref} tabIndex={-1} aria-labelledby={`${id}-title`} data-ui
        onKeyDown={event => { if (event.key === 'Escape') { event.preventDefault(); onClose(); } }}>
        <header className="panel-header">
            <h2 id={`${id}-title`}>{title}</h2>
            <button type="button" className="icon-button" aria-label={`Close ${title.toLowerCase()}`} title="Close (Esc)" onClick={onClose}><Icon name="close" /></button>
        </header>
        {header}
        <div className="panel-body">{children}</div>
    </section>;
}
