import * as THREE from 'three';
import { texture } from 'three/tsl';
import { SceneAssets } from '../core/SceneAssets';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { CustomMaterial } from '../materials/CustomMaterial';
import { createAlienXBody } from './AlienXBody';
import { celestialBody } from '../shaders/alienX';

const CONFIG = {
    eyeColor: 0x44ff66,
    omnitrixColor: 0x3dff4a
};

export class AlienX extends THREE.Group {
    readonly body: THREE.Mesh<THREE.BufferGeometry, CustomMaterial>;
    private alienGroup: THREE.Group;
    private label: CSS2DObject;
    private glowSprite: THREE.Sprite | undefined;

    constructor(assets = new SceneAssets()) {
        super();

        this.alienGroup = new THREE.Group();
        this.add(this.alienGroup);

        const stars = assets.loadTexture('/textures/alienx.png');
        stars.wrapS = stars.wrapT = THREE.RepeatWrapping;
        const uniforms = { uTexture: texture(stars) };
        this.body = new THREE.Mesh(createAlienXBody(), new CustomMaterial(uniforms, { fragment: celestialBody(uniforms.uTexture) }));
        this.alienGroup.add(this.body);

        const eyeGlow = new THREE.SpriteMaterial({
            map: this.createGlowTexture(), color: CONFIG.eyeColor, transparent: true, opacity: 0.5,
            blending: THREE.AdditiveBlending, depthWrite: false,
        });
        for (const side of [1, -1]) {
            const glow = new THREE.Sprite(eyeGlow);
            glow.position.set(side * 0.092, 1.665, 0.25);
            glow.scale.setScalar(0.4);
            glow.renderOrder = 200;
            this.alienGroup.add(glow);
        }

        const badge = this.createOmnitrix();
        badge.position.set(0, 0.9, 0.24);
        badge.scale.setScalar(0.8);
        this.alienGroup.add(badge);
        this.glowSprite = badge.userData.glow;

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

        const glowTexture = this.createGlowTexture();
        const spriteMat = new THREE.SpriteMaterial({
            map: glowTexture,
            color: CONFIG.omnitrixColor,
            transparent: true,
            blending: THREE.AdditiveBlending,
            depthWrite: false
        });
        const glow = new THREE.Sprite(spriteMat);
        glow.scale.setScalar(0.75);
        glow.position.z = 0.05;
        glow.renderOrder = 200;
        group.add(glow);
        group.userData = { glow };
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

    update(_time: number, camera: THREE.Camera, independentTime: number): void {

        this.alienGroup.position.y = Math.sin(independentTime * 0.5) * 0.15;

        this.alienGroup.lookAt(0, this.position.y, 0);

        const power = 1 + Math.sin(independentTime * 3) * 0.01;
        this.alienGroup.scale.set(3 * power, 3 * power, 3 * power);

        if (this.glowSprite) {
            this.glowSprite.material.opacity = 0.45 + Math.sin(independentTime * 4) * 0.1;
        }

        const dist = camera.position.distanceTo(this.position);
        this.label.element.style.opacity = String(Math.min(1, 100 / dist));
    }
}
