import * as THREE from 'three';
import { CustomMaterial, type Uniforms } from '../materials/CustomMaterial';

/**
 * Own exactly one RAF chain, including during React's Strict Mode replay. Screen refreshes that arrive
 * before the shortest frame has passed, in milliseconds, are left out. `update` receives the seconds since the last
 * frame, first with interruptions cut short and then as they were.
 */
export function startAnimationLoop(update: (delta: number, passed: number) => void, shortestFrame: () => number = () => 0): () => void {
    let stopped = false;
    let previous = performance.now();
    let frameId = 0;
    const frame = (now: number) => {
        if (stopped) return;
        if (now - previous < shortestFrame()) { frameId = requestAnimationFrame(frame); return; }
        const passed = Math.max((now - previous) / 1000, 0);
        previous = now;
        if (!document.hidden) update(Math.min(passed, 0.1), passed);
        if (!stopped) frameId = requestAnimationFrame(frame);
    };
    frameId = requestAnimationFrame(frame);
    return () => {
        stopped = true;
        cancelAnimationFrame(frameId);
    };
}

/** Dispose shared GPU resources once, including textures in shader uniforms. */
export function disposeObject3D(root: THREE.Object3D): void {
    const resources = new Set<{ dispose(): void }>();
    const bitmaps = new Set<ImageBitmap>();
    const addTexture = (value: unknown) => {
        if (value instanceof THREE.Texture) {
            resources.add(value);
            const images = Array.isArray(value.image) ? value.image : [value.image];
            for (const image of images) {
                if (typeof ImageBitmap !== 'undefined' && image instanceof ImageBitmap) bitmaps.add(image);
            }
        }
    };
    root.traverse(object => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points || object instanceof THREE.Line || object instanceof THREE.Sprite) {
            if ('geometry' in object) resources.add(object.geometry);
            const materials = Array.isArray(object.material) ? object.material : [object.material];
            for (const material of materials) {
                resources.add(material);
                Object.values(material).forEach(addTexture);
                if (material instanceof CustomMaterial) {
                    Object.values(material.uniforms as Uniforms).forEach(uniform => {
                        if (Array.isArray(uniform.value)) uniform.value.forEach(addTexture);
                        else addTexture(uniform.value);
                    });
                }
            }
        }
        if (object instanceof THREE.SkinnedMesh) resources.add(object.skeleton);
        if (object instanceof THREE.PointLight || object instanceof THREE.DirectionalLight || object instanceof THREE.SpotLight) resources.add(object.shadow);
        if ('element' in object && object.element instanceof HTMLElement) object.element.remove();
    });
    resources.forEach(resource => resource.dispose());
    bitmaps.forEach(bitmap => bitmap.close());
}
