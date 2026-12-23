import * as THREE from 'three';
import { texture } from 'three/tsl';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { SceneAssets } from '../core/SceneAssets';
import { pixelRadius } from '../core/ScreenSize';
import { MAPS, type SurfaceMap } from '../core/SurfaceMap';
import { CustomMaterial } from '../materials/CustomMaterial';
import { celestialBody } from '../shaders/alienX';
import type { Skin } from './common/SmoothBody';

const CONFIG = {
    eyeColor: 0x44ff66,
    omnitrixColor: 0x3dff4a,
    /** Half his height, in scene units. */
    halfHeight: 7.3,
    /** Radii on screen, in pixels, at which he is worth making and worth drawing. */
    makeAt: 1.5,
    drawAt: 0.6,
};

/** Make the skin away from the main thread where possible. */
async function makeSkin(signal: AbortSignal): Promise<Skin> {
    if (typeof Worker === 'undefined') return (await import('./AlienXBody')).alienXSkin();
    const worker = new Worker(new URL('./alienXBody.worker.ts', import.meta.url), { type: 'module' });
    try {
        return await new Promise<Skin>((resolve, reject) => {
            worker.onmessage = ({ data }: MessageEvent<Skin>) => resolve(data);
            worker.onerror = () => reject(new Error('The worker could not start'));
            signal.addEventListener('abort', () => reject(new DOMException('No longer needed', 'AbortError')));
        });
    } catch (error) {
        if (signal.aborted) throw error;
        return (await import('./AlienXBody')).alienXSkin();
    } finally { worker.terminate(); }
}

export class AlienX extends THREE.Group {
    /** Empty until somebody comes near. */
    readonly body: THREE.Mesh<THREE.BufferGeometry, CustomMaterial>;
    private readonly alienGroup = new THREE.Group();
    private readonly label: CSS2DObject;
    private readonly glowSprite: THREE.Sprite;
    private readonly map: SurfaceMap;
    private readonly teardown = new AbortController();
    private making: Promise<void> | null = null;

    constructor(assets = new SceneAssets()) {
        super();

        this.add(this.alienGroup);

        this.map = assets.loadMap(MAPS.ALIEN_X);
        this.map.texture.wrapS = this.map.texture.wrapT = THREE.RepeatWrapping;
        const uniforms = { uTexture: texture(this.map.texture) };
        this.body = new THREE.Mesh(new THREE.BufferGeometry(), new CustomMaterial(uniforms, { fragment: celestialBody(uniforms.uTexture) }));
        this.body.visible = false;
        this.alienGroup.add(this.body);

        const glow = this.createGlowTexture();
        const eyeGlow = new THREE.SpriteMaterial({
            map: glow, color: CONFIG.eyeColor, transparent: true, opacity: 0.5,
            blending: THREE.AdditiveBlending, depthWrite: false,
        });
        for (const side of [1, -1]) {
            const eye = new THREE.Sprite(eyeGlow);
            eye.position.set(side * 0.092, 1.665, 0.25);
            eye.scale.setScalar(0.4);
            eye.renderOrder = 200;
            this.alienGroup.add(eye);
        }

        const badge = this.createOmnitrix();
        badge.position.set(0, 0.9, 0.24);
        badge.scale.setScalar(0.8);
        this.alienGroup.add(badge);
        this.glowSprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: glow, color: CONFIG.omnitrixColor, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        this.glowSprite.scale.setScalar(0.75);
        this.glowSprite.position.z = 0.05;
        this.glowSprite.renderOrder = 200;
        badge.add(this.glowSprite);

        this.alienGroup.scale.setScalar(3);

        const div = document.createElement('div');
        div.className = 'label';
        div.textContent = 'Alien X';
        div.style.color = '#55ff55';
        this.label = new CSS2DObject(div);
        this.label.position.set(0, 7, 0);
        this.add(this.label);

        const positionAngle = Math.PI * 0.75;
        const positionDistance = 4000;
        this.position.set(
            Math.cos(positionAngle) * positionDistance,
            1000,
            Math.sin(positionAngle) * positionDistance
        );

        this.alienGroup.lookAt(new THREE.Vector3(0, 0, 0));
    }

    /** Give him his body and stars. Asking again is harmless. */
    prepare(): Promise<void> {
        this.map.need();
        return this.making ??= makeSkin(this.teardown.signal).then(({ positions, normals, indices }) => {
            if (this.teardown.signal.aborted) return;
            this.body.geometry.dispose();
            this.body.geometry = new THREE.BufferGeometry()
                .setAttribute('position', new THREE.BufferAttribute(positions, 3))
                .setAttribute('normal', new THREE.BufferAttribute(normals, 3))
                .setIndex(new THREE.BufferAttribute(indices, 1));
            this.body.visible = true;
        }).catch(() => { /* The scene has gone. */ });
    }

    private createOmnitrix(): THREE.Group {
        const group = new THREE.Group();
        group.name = 'Omnitrix';
        const add = (geometry: THREE.BufferGeometry, color: number, z = 0) => {
            const part = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color }));
            part.position.z = z;
            group.add(part);
        };
        add(new THREE.TorusGeometry(0.13, 0.022, 16, 48), 0x9aa39c);
        add(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 48).rotateX(Math.PI / 2), 0x050805, -0.035);
        // An upright hourglass whose ends follow the ring.
        const hourglass = new THREE.Shape();
        const end = Math.PI * 0.26, radius = 0.108;
        hourglass.moveTo(0.012, 0);
        hourglass.lineTo(radius * Math.sin(end), radius * Math.cos(end));
        hourglass.absarc(0, 0, radius, Math.PI / 2 - end, Math.PI / 2 + end);
        hourglass.lineTo(-0.012, 0);
        hourglass.absarc(0, 0, radius, -Math.PI / 2 - end, -Math.PI / 2 + end);
        hourglass.closePath();
        add(new THREE.ShapeGeometry(hourglass, 16), CONFIG.omnitrixColor, 0.008);
        return group;
    }

    private createGlowTexture(): THREE.Texture {
        const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 64;
        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.clearRect(0, 0, 64, 64);

            const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
            for (let r = 0; r <= 1; r += 0.125) g.addColorStop(r, `rgba(255,255,255,${(1 - r) ** 4})`);
            ctx.fillStyle = g;
            ctx.fillRect(0, 0, 64, 64);
        }
        return new THREE.CanvasTexture(canvas);
    }

    update(camera: THREE.Camera, independentTime: number, delta = 0): void {
        const dist = camera.position.distanceTo(this.position), pixels = pixelRadius(camera, CONFIG.halfHeight, dist);
        this.label.element.style.opacity = String(Math.min(1, 100 / dist));
        this.map.follow(pixels, delta);
        this.alienGroup.visible = pixels > CONFIG.drawAt;
        if (!this.alienGroup.visible) return;
        if (pixels > CONFIG.makeAt) void this.prepare();

        this.alienGroup.position.y = Math.sin(independentTime * 0.5) * 0.15;
        this.alienGroup.lookAt(0, this.position.y, 0);
        this.alienGroup.scale.setScalar(3 * (1 + Math.sin(independentTime * 3) * 0.01));
        this.glowSprite.material.opacity = 0.45 + Math.sin(independentTime * 4) * 0.1;
    }

    dispose(): void { this.teardown.abort(); }
}
