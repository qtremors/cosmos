import * as THREE from 'three';

export interface MapInfo {
    url: string;
    /** Average colour as displayed, or average data; stands in while the picture is away. */
    average: number;
    /** Width of the file, for pictures large enough to be worth shrinking. */
    width?: number;
    colorSpace?: THREE.ColorSpace;
}

/** Pictures of worlds. Averages are weighted by area, since maps stretch the poles. */
export const MAPS = {
    MERCURY: { url: '/textures/2k_mercury.jpg', average: 0x858484 },
    VENUS: { url: '/textures/2k_venus_atmosphere.jpg', average: 0xe6bf81 },
    EARTH: { url: '/textures/earth_day.jpg', average: 0x4e4e56, width: 4096 },
    EARTH_NIGHT: { url: '/textures/earth_night.jpg', average: 0x000000, width: 4096 },
    EARTH_SURFACE: { url: '/textures/earth_surface.jpg', average: 0x09b701, colorSpace: THREE.NoColorSpace },
    EARTH_CLOUDS: { url: '/textures/2k_earth_clouds.jpg', average: 0x3b3b3b, colorSpace: THREE.NoColorSpace },
    MOON: { url: '/textures/2k_moon.jpg', average: 0x9b9897 },
    MARS: { url: '/textures/2k_mars.jpg', average: 0xb85d41 },
    JUPITER: { url: '/textures/2k_jupiter.jpg', average: 0xb3aba1 },
    SATURN: { url: '/textures/2k_saturn.jpg', average: 0xdfcca8 },
    URANUS: { url: '/textures/2k_uranus.jpg', average: 0x9eced5 },
    NEPTUNE: { url: '/textures/2k_neptune.jpg', average: 0x395eb7 },
    PLUTO: { url: '/textures/Pluto.jpg', average: 0xc5ac95 },
    ALIEN_X: { url: '/textures/alienx.webp', average: 0x070a14 },
} satisfies Record<string, MapInfo>;

export type Picture = ImageBitmap | HTMLImageElement;
export type PictureLoader = (map: MapInfo, maxWidth: number) => Promise<Picture>;
/** Decides when an arrived picture is shown, by calling `show`. Copying one to the graphics card takes a moment. */
export type Admission = (map: SurfaceMap, show: () => void) => void;

/** Below this radius in pixels a world is indistinguishable from its average colour. */
const NEEDED = 4;
/** Pictures go back to sleep only well below that size, and after a while, so that looking around costs nothing. */
const UNNEEDED = 1.5, PATIENCE = 20;

const flat = (color: number): HTMLCanvasElement => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 1;
    const context = canvas.getContext('2d');
    if (context) { context.fillStyle = `#${color.toString(16).padStart(6, '0')}`; context.fillRect(0, 0, 1, 1); }
    return canvas;
};

/** A picture that is in graphics memory only while its world is large enough on screen to show it. */
export class SurfaceMap {
    readonly texture = new THREE.Texture();
    private state: 'away' | 'loading' | 'ready' | 'failed' = 'away';
    private request = 0;
    private unneededFor = 0;

    constructor(readonly info: MapInfo, private readonly load: PictureLoader, private maxWidth = Infinity, private readonly admission: Admission = (_map, show) => show()) {
        this.texture.colorSpace = info.colorSpace ?? THREE.SRGBColorSpace;
        this.show(flat(info.average));
    }

    get resident(): boolean { return this.state === 'ready'; }
    /** Whether there is nothing more to wait for, be it because the picture is here or because it could not load. */
    get settled(): boolean { return this.state === 'ready' || this.state === 'failed'; }

    /** Report how large the map's world is on screen, once per frame. */
    follow(pixels: number, delta: number): void {
        if (pixels > UNNEEDED) this.unneededFor = 0;
        if (pixels >= NEEDED) this.need();
        else if (this.state === 'ready' && (this.unneededFor += delta) > PATIENCE) this.release();
    }

    /** Fetch the picture, for example because the camera is about to go there. */
    need(): void {
        this.unneededFor = 0;
        if (this.state === 'away') void this.fetch();
    }

    /** Try again after a failure. */
    retry(): void { if (this.state === 'failed') void this.fetch(); }

    /** Apply settings that only take effect as a picture is copied to the graphics card. */
    configure(anisotropy: number, maxWidth: number): void {
        const shrinks = (width: number) => (this.info.width ?? 0) > width ? width : Infinity;
        const same = this.texture.anisotropy === anisotropy && shrinks(maxWidth) === shrinks(this.maxWidth);
        this.texture.anisotropy = anisotropy; this.maxWidth = maxWidth;
        // The present picture stays until its replacement arrives.
        if (!same && (this.state === 'ready' || this.state === 'loading')) void this.fetch();
    }

    private async fetch(): Promise<void> {
        const request = ++this.request;
        const before = this.state;
        if (before !== 'ready') this.state = 'loading';
        try {
            const picture = await this.load(this.info, this.maxWidth);
            this.admission(this, () => {
                if (request !== this.request) { if ('close' in picture) picture.close(); return; }
                this.state = 'ready';
                this.show(picture);
            });
        } catch { if (request === this.request && before !== 'ready') this.state = 'failed'; }
    }

    private release(): void {
        this.request++;
        this.state = 'away';
        this.show(flat(this.info.average));
    }

    private show(picture: Picture | HTMLCanvasElement): void {
        const { texture } = this;
        this.closePicture();
        // A texture cannot change size in place; dropping the old one makes the renderer start afresh.
        texture.dispose();
        texture.image = picture;
        // Bitmaps are turned the right way up as they are decoded.
        texture.flipY = !('close' in picture);
        // The graphics card has its own copy after this, so the decoded one can go.
        texture.onUpdate = 'close' in picture ? () => {
            const { width, height } = picture;
            picture.close();
            texture.image = { width, height };
            texture.onUpdate = null;
        } : null;
        texture.needsUpdate = true;
    }

    private closePicture(): void {
        const image = this.texture.image as Partial<ImageBitmap> | undefined;
        image?.close?.();
    }

    dispose(): void {
        this.request++;
        this.closePicture();
        this.texture.dispose();
    }
}
