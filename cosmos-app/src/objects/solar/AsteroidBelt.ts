import * as THREE from 'three';
import { displayReferred } from '../../core/DisplayReferred';
import { kmToUnits } from '../../core/PhysicalScale';
import { Cosmos } from '../../core/SDK';

interface AsteroidData {
    initialAngle: number;
    radius: number;
    orbitRate: number;
    inclination: number;
    rotationSpeed: THREE.Vector3;
    currentRot: THREE.Euler;
    scale: number;
}



export class AsteroidBelt extends THREE.Group {
    private mesh: THREE.InstancedMesh;
    private dummy: THREE.Object3D;
    private asteroids: AsteroidData[];
    private markers: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
    private markerPositions: THREE.BufferAttribute;
    private previousTime = NaN;

    constructor(inner = Cosmos.ASTEROIDS.INNER_RADIUS, outer = Cosmos.ASTEROIDS.OUTER_RADIUS, count = Cosmos.ASTEROIDS.COUNT, sizeKm = 10) {
        super();

        // Repeatable representative population, not a catalogue of observed objects.
        let seed = 91821;
        const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };

        const geometry = new THREE.DodecahedronGeometry(kmToUnits(sizeKm), 0);
        const material = new THREE.MeshStandardMaterial({
            color: 0x888888,
            roughness: 0.8,
            metalness: 0.1,
        });

        this.mesh = new THREE.InstancedMesh(geometry, material, count);
        this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(), outer + kmToUnits(sizeKm) * 2.5);

        // Screen-sized markers keep physically tiny rocks discoverable in wide views.
        const markerGeometry = new THREE.BufferGeometry();
        this.markerPositions = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
        this.markerPositions.setUsage(THREE.DynamicDrawUsage);
        markerGeometry.setAttribute('position', this.markerPositions);
        markerGeometry.setDrawRange(0, count);
        markerGeometry.boundingSphere = this.mesh.boundingSphere.clone();
        this.markers = new THREE.Points(markerGeometry, displayReferred(new THREE.PointsMaterial({
            color: 0xb8b0a0, size: 1.8, sizeAttenuation: false,
            transparent: true, opacity: 0.75, depthWrite: false,
        })));
        this.markers.name = 'belt-markers';

        this.dummy = new THREE.Object3D();
        this.asteroids = [];

        for (let i = 0; i < count; i++) {
            const angle = random() * Math.PI * 2;
            const radius = THREE.MathUtils.lerp(inner, outer, random());

            const x = Math.cos(angle) * radius;
            const inclination = (random() - 0.5) * 0.3;
            const z = Math.sin(angle) * radius * Math.cos(inclination);
            const y = Math.sin(angle) * radius * Math.sin(inclination);

            const scale = 0.5 + random() * 2.0;

            this.dummy.position.set(x, y, z);
            this.dummy.rotation.set(random() * Math.PI, random() * Math.PI, 0);
            this.dummy.scale.set(scale, scale, scale);
            this.dummy.updateMatrix();

            this.mesh.setMatrixAt(i, this.dummy.matrix);
            this.markerPositions.setXYZ(i, x, y, z);

            this.asteroids.push({
                initialAngle: angle,
                radius: radius,
                orbitRate: 2 * Math.PI / (Math.pow(radius / Cosmos.PLANETS.EARTH.DISTANCE, 1.5) * 365.25 * 86400),
                inclination,
                rotationSpeed: new THREE.Vector3(
                    (random() - 0.5) * (2 * Math.PI / 18000),
                    (random() - 0.5) * (2 * Math.PI / 18000),
                    (random() - 0.5) * (2 * Math.PI / 18000)
                ),
                currentRot: new THREE.Euler(random(), random(), 0),
                scale: scale,
            });
        }

        this.mesh.castShadow = true;
        this.mesh.receiveShadow = true;
        this.add(this.mesh, this.markers);
    }

    setCount(count: number): void {
        this.mesh.count = Math.max(0, Math.min(this.asteroids.length, count));
        this.markers.geometry.setDrawRange(0, this.mesh.count);
        this.previousTime = NaN;
    }

    update(time: number): void {
        if (time === this.previousTime) return;
        this.previousTime = time;
        for (let i = 0; i < this.mesh.count; i++) {
            const data = this.asteroids[i];

            const theta = data.initialAngle + time * data.orbitRate;

            const x = Math.cos(theta) * data.radius;
            const z = Math.sin(theta) * data.radius * Math.cos(data.inclination);

            this.dummy.position.set(x, Math.sin(theta) * data.radius * Math.sin(data.inclination), z);
            this.markerPositions.setXYZ(i, this.dummy.position.x, this.dummy.position.y, this.dummy.position.z);

            this.dummy.rotation.set(
                data.currentRot.x + data.rotationSpeed.x * time,
                data.currentRot.y + data.rotationSpeed.y * time,
                data.currentRot.z + data.rotationSpeed.z * time
            );

            this.dummy.scale.set(data.scale, data.scale, data.scale);

            this.dummy.updateMatrix();
            this.mesh.setMatrixAt(i, this.dummy.matrix);
        }

        this.mesh.instanceMatrix.needsUpdate = true;
        this.markerPositions.needsUpdate = true;
    }
}
