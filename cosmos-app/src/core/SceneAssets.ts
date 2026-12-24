import * as THREE from 'three';
import type { Renderer } from 'three/webgpu';
import { disposeObject3D } from './SceneLifecycle';

import { SurfaceMap, type MapInfo, type Picture, type PictureLoader } from './SurfaceMap';
import { EMPTY_ASSET_STATUS, type AssetStatus } from './AssetStatus';
export { EMPTY_ASSET_STATUS, type AssetStatus } from './AssetStatus';

/** Assets belong to a scene, so late callbacks cannot revive a disposed scene. */
export class SceneAssets {
    readonly manager = new THREE.LoadingManager();
    readonly metrics = { modelLoads: 0, modelParseMs: 0, modelParseMaxMs: 0, modelBytes: 0 };
    private disposed = false;
    private anisotropy = 1;
    private status: AssetStatus = { ...EMPTY_ASSET_STATUS };
    private failures = new Set<string>();
    private textures = new Map<string, THREE.Texture>();
    /** World maps arrive throughout a journey, with their average colour in place, so only failures are announced. */
    private readonly quiet = new THREE.LoadingManager();
    private maps = new Map<string, SurfaceMap>();
    private maxMapWidth = Infinity;
    /** Pictures that have arrived and wait for their turn on the graphics card. */
    private arrivals: { map: SurfaceMap; show: () => void }[] = [];
    private pendingNotification = false;
    private retryingTextures = new Set<string>();
    private buffers = new Map<string, (buffer: ArrayBuffer) => void>();

    constructor(private onChange: (status: AssetStatus) => void = () => {}) {
        this.manager.onStart = (_url, loaded, total) => this.progress(true, loaded, total);
        this.manager.onProgress = (_url, loaded, total) => this.progress(true, loaded, total);
        this.manager.onLoad = () => this.progress(false, this.status.loaded, this.status.total);
        this.manager.onError = this.quiet.onError = url => {
            if (!this.disposed) { this.failures.add(url); this.notify(); }
        };
    }

    private progress(loading: boolean, loaded: number, total: number): void {
        if (this.disposed) return;
        this.status = { loading, loaded, total, failed: [] };
        this.notify();
    }

    private notify(): void {
        if (this.disposed || this.pendingNotification) return;
        this.pendingNotification = true;
        queueMicrotask(() => {
            this.pendingNotification = false;
            if (!this.disposed) this.onChange({ ...this.status, failed: [...this.failures] });
        });
    }

    loadTexture(url: string, colorSpace: THREE.ColorSpace = THREE.SRGBColorSpace): THREE.Texture {
        const existing = this.textures.get(url);
        if (existing) return existing;
        const texture: THREE.Texture = new THREE.TextureLoader(this.manager).load(url, loaded => {
            if (this.disposed) loaded.dispose();
            else { this.failures.delete(url); this.notify(); }
        }, undefined, () => {
            if (this.disposed) return;
            // A small neutral texture keeps geometry visible when a file is unavailable.
            const fallback = document.createElement('canvas');
            fallback.width = fallback.height = 2;
            const context = fallback.getContext('2d');
            if (context) { context.fillStyle = '#888888'; context.fillRect(0, 0, 2, 2); }
            texture.image = fallback;
            texture.needsUpdate = true;
        });
        texture.colorSpace = colorSpace;
        texture.anisotropy = this.anisotropy;
        this.textures.set(url, texture);
        return texture;
    }

    /** The picture of a world. It is fetched once the world is worth showing in detail. */
    loadMap(info: MapInfo): SurfaceMap {
        const existing = this.maps.get(info.url);
        if (existing) return existing;
        const map = new SurfaceMap(info, this.loadPicture, this.maxMapWidth, (arrived, show) => { this.arrivals.push({ map: arrived, show }); });
        map.texture.anisotropy = this.anisotropy;
        this.maps.set(info.url, map);
        return map;
    }

    /**
     * Copy at most one arrived picture to the graphics card. Call once per frame: several at once, or one met by
     * surprise while drawing, would hold up the picture. `wanted` can put off those that would interrupt a trip.
     */
    admitPicture(renderer: Pick<Renderer, 'initTexture'>, wanted: (map: SurfaceMap) => boolean = () => true): void {
        const index = this.arrivals.findIndex(({ map }) => wanted(map));
        if (index < 0) return;
        const [{ map, show }] = this.arrivals.splice(index, 1);
        show();
        if (map.resident) renderer.initTexture(map.texture);
    }

    /** Decodes away from the main thread where the browser can, so that arriving pictures do not interrupt motion. */
    private loadPicture: PictureLoader = async ({ url, width = 0 }, maxWidth) => {
        const picture = await new Promise<Picture>((resolve, reject) => {
            if (typeof createImageBitmap === 'undefined') { new THREE.ImageLoader(this.quiet).load(url, resolve, undefined, reject); return; }
            new THREE.ImageBitmapLoader(this.quiet).setOptions({
                imageOrientation: 'flipY', premultiplyAlpha: 'none',
                ...(width > maxWidth && { resizeWidth: maxWidth, resizeQuality: 'high' }),
            }).load(url, resolve, undefined, reject);
        });
        if (this.failures.delete(url)) this.notify();
        return picture;
    };

    /** Limit the size of world maps, and sharpen them where a globe curves away, at some cost in memory and speed. */
    setMapDetail(maxWidth: number, anisotropy: number): void {
        this.maxMapWidth = maxWidth;
        this.setAnisotropy(anisotropy);
        for (const map of this.maps.values()) map.configure(anisotropy, maxWidth);
    }

    /** Sharpen textures seen at a slant, such as rings edge-on. */
    private setAnisotropy(level: number): void {
        if (level === this.anisotropy) return;
        this.anisotropy = level;
        for (const texture of this.textures.values()) {
            texture.anisotropy = level;
            // The setting is applied on upload. Textures still loading are uploaded later anyway.
            if (texture.image) texture.needsUpdate = true;
        }
    }

    /** Load binary data. The callback runs once, possibly after a retry, and never after disposal. */
    loadBuffer(url: string, onLoad: (buffer: ArrayBuffer) => void): void {
        this.buffers.set(url, onLoad);
        new THREE.FileLoader(this.manager).setResponseType('arraybuffer').load(url, data => {
            if (this.disposed || !this.buffers.delete(url)) return;
            this.failures.delete(url);
            onLoad(data as ArrayBuffer);
            this.notify();
        }, undefined, () => {});
    }

    retryFailures(): void {
        if (this.disposed) return;
        for (const map of this.maps.values()) map.retry();
        for (const [url, onLoad] of this.buffers) if (this.failures.delete(url)) this.loadBuffer(url, onLoad);
        for (const [url, texture] of this.textures) {
            if (!this.failures.has(url) || this.retryingTextures.has(url)) continue;
            this.retryingTextures.add(url);
            new THREE.TextureLoader(this.manager).load(url, loaded => {
                this.retryingTextures.delete(url);
                if (!this.disposed) {
                    texture.image = loaded.image;
                    texture.needsUpdate = true;
                    this.failures.delete(url);
                    this.notify();
                }
                loaded.dispose();
            }, undefined, () => { this.retryingTextures.delete(url); });
        }
    }

    async loadModel(url: string) {
        if (this.disposed) throw new DOMException('Scene disposed', 'AbortError');
        const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
        if (this.disposed) throw new DOMException('Scene disposed', 'AbortError');
        const loader = new GLTFLoader(this.manager);
        const parse = loader.parse.bind(loader);
        loader.parse = (data, path, onLoad, onError) => {
            const start = performance.now();
            parse(data, path, gltf => {
                const duration = performance.now() - start;
                this.metrics.modelParseMs += duration;
                this.metrics.modelParseMaxMs = Math.max(this.metrics.modelParseMaxMs, duration);
                this.metrics.modelBytes += data instanceof ArrayBuffer ? data.byteLength : typeof data === 'string' ? data.length : 0;
                onLoad(gltf);
            }, onError);
        };
        const gltf = await loader.loadAsync(url);
        this.metrics.modelLoads++;
        if (this.disposed) {
            gltf.scenes.forEach(disposeObject3D);
            throw new DOMException('Scene disposed', 'AbortError');
        }
        this.failures.delete(url);
        this.notify();
        return gltf;
    }

    dispose(): void {
        this.disposed = true;
        this.manager.abort();
        this.quiet.abort();
        this.textures.forEach(texture => texture.dispose());
        this.textures.clear();
        this.maps.forEach(map => map.dispose());
        // Their maps are gone, so these only close the pictures.
        for (const { show } of this.arrivals.splice(0)) show();
        this.maps.clear();
    }
}
