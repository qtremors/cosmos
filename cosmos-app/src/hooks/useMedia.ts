import { useEffect, useState } from 'react';

/** Whether a media query applies, followed as the window changes. */
export function useMedia(query: string): boolean {
    const [matches, setMatches] = useState(() => matchMedia(query).matches);
    useEffect(() => {
        const media = matchMedia(query), follow = () => setMatches(media.matches);
        media.addEventListener('change', follow);
        return () => media.removeEventListener('change', follow);
    }, [query]);
    return matches;
}
export const NARROW = '(max-width: 700px)';
export const TOUCH = '(pointer: coarse)';
