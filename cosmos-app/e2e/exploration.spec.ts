import { expect, test } from '@playwright/test';

test('Strict Mode owns one animation loop and radar survives HUD toggles', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && /THREE|WebGPU|WebGL|WGSL/.test(message.text())) errors.push(message.text()); });
    await page.addInitScript(() => {
        const pending = new Map<number, string>();
        Object.defineProperty(window, '__pendingFrames', { value: pending });
        const request = window.requestAnimationFrame.bind(window);
        const cancel = window.cancelAnimationFrame.bind(window);
        window.requestAnimationFrame = callback => {
            const id = request(now => { pending.delete(id); callback(now); });
            pending.set(id, callback.name);
            return id;
        };
        window.cancelAnimationFrame = id => { pending.delete(id); cancel(id); };
    });
    await page.goto('/');
    const radar = page.locator('.radar-blip');
    await expect.poll(() => radar.count()).toBeGreaterThan(40);
    const count = await radar.count();
    const loops = await page.evaluate(() => [...(window as Window & { __pendingFrames: Map<number, string> }).__pendingFrames.values()].filter(name => name === 'frame').length);
    expect(loops).toBe(1);
    await expect(page.locator('.flight-speed .value')).toHaveText('0 km/s');
    await page.keyboard.press('h');
    await expect(page.locator('.hud')).toBeHidden();
    await page.keyboard.press('h');
    await expect(page.locator('.hud')).toBeVisible();
    await expect(radar).toHaveCount(count);
    expect(errors).toEqual([]);
});

test('keyboard navigation and search do not teleport the camera', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Explore', exact: true }).click();
    const search = page.getByRole('searchbox', { name: 'Find an object' });
    await expect(search).toBeFocused();
    await search.fill('earth');
    await expect(page.getByRole('button', { name: 'Earth', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Mars', exact: true })).toHaveCount(0);
    await expect(page.locator('#flight-title')).toHaveText('Free flight');
    await page.getByRole('button', { name: 'Earth', exact: true }).click();
    await expect(page.locator('#world-title')).toHaveText('Earth');
    await expect(page.locator('canvas')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(page.locator('#flight-title')).toHaveText('Free flight');
});

test('quality selection persists without rebuilding the scene', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const canvas = await page.locator('canvas').elementHandle();
    await page.getByRole('button', { name: 'Low', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Low', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => page.evaluate(() => localStorage.getItem('cosmos-quality'))).toBe('low');
    expect(await canvas?.evaluate(node => node.isConnected)).toBe(true);
    await page.reload();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Low', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('mobile panels fit the viewport, and a visited world stays within reach', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const box = async (selector: string) => {
        await expect(page.locator(selector)).toBeVisible();
        const bounds = (await page.locator(selector).boundingBox())!;
        expect(bounds.x).toBeGreaterThanOrEqual(0);
        expect(bounds.x + bounds.width).toBeLessThanOrEqual(390);
        return bounds;
    };
    const explore = page.getByRole('button', { name: 'Explore', exact: true }), settings = page.getByRole('button', { name: 'Settings', exact: true });
    const time = await box('.time-bar'), tools = await box('.toolbar'), pad = await box('.touch-controls');
    expect(time.y + time.height).toBeLessThanOrEqual(844);
    expect(pad.y + pad.height).toBeLessThanOrEqual(time.y);
    for (const [button, panel] of [[explore, '#explore-panel'], [settings, '#settings-panel']] as const) {
        await button.click();
        const bounds = await box(panel);
        expect(bounds.y).toBeGreaterThanOrEqual(tools.y + tools.height);
        expect(bounds.y + bounds.height).toBeLessThanOrEqual(time.y);
    }
    await page.getByRole('button', { name: 'Low', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Low', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Performance measurements', exact: true }).scrollIntoViewIfNeeded();
    await expect(page.getByRole('button', { name: 'Performance measurements', exact: true })).toBeInViewport();
    await page.getByRole('button', { name: 'Close settings', exact: true }).click();
    await expect(settings).toBeFocused();
    await explore.click();
    await page.getByRole('button', { name: 'Earth', exact: true }).click();
    await expect(page.locator('#world-details')).toHaveCount(0);
    await page.getByRole('button', { name: 'Show details', exact: true }).click();
    await page.getByText('How accurate is this?').click();
    await expect(page.locator('#world-details')).toContainText('Source: NASA Science');
    const card = await box('.world-card');
    expect(card.y).toBeGreaterThan(844 * 0.3);
    expect(card.y + card.height).toBeLessThanOrEqual(time.y);
    await page.getByRole('button', { name: 'Hide details', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Fly forward', exact: true })).toBeHidden();
    await page.getByRole('button', { name: 'Leave', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Fly forward', exact: true })).toBeVisible();
});

test('texture failures have a visible retry path', async ({ page }) => {
    let failed = true;
    await page.route('**/textures/earth_day.jpg', route => failed ? route.abort('failed') : route.continue());
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Retry loading' })).toBeVisible();
    failed = false;
    await page.getByRole('button', { name: 'Retry loading' }).click();
    await expect(page.getByRole('button', { name: 'Retry loading' })).toHaveCount(0);
    await expect(page.locator('canvas')).toBeVisible();
});

test('pictures of worlds load on the way there, and no sooner', async ({ page }) => {
    const pictures: string[] = [];
    page.on('request', request => { const url = new URL(request.url()); if (url.pathname.startsWith('/textures/')) pictures.push(url.pathname.slice(10)); });
    await page.addInitScript(() => localStorage.setItem('cosmos-quality', 'low'));
    await page.goto('/?profile=1');
    // The opening view is beside Earth.
    await expect.poll(() => pictures).toEqual(expect.arrayContaining(['earth_day.jpg', 'earth_night.jpg', 'earth_surface.jpg', '2k_earth_clouds.jpg']));
    const measured = async (key: string) => Number(JSON.parse(await page.locator('[data-performance]').textContent() ?? '{}')[key]);
    await expect.poll(() => measured('samples'), { timeout: 20_000 }).toBeGreaterThan(3);
    for (const world of ['mars', 'jupiter', 'neptune', 'mercury', 'alienx', 'Pluto']) expect(pictures.join(' ')).not.toContain(world);
    expect(await measured('triangles')).toBeLessThan(110_000);

    await page.getByRole('button', { name: 'Explore', exact: true }).click();
    await page.locator('.object-item .name').getByText('Mars', { exact: true }).click();
    await expect.poll(() => pictures).toContain('2k_mars.jpg');
    expect(pictures.join(' ')).not.toContain('jupiter');
    expect(new Set(pictures).size).toBe(pictures.length);
});

test('adaptive resolution can be switched off and stays off', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cosmos-quality', 'low'));
    await page.goto('/?profile=1');
    const scale = async () => Number(JSON.parse(await page.locator('[data-performance]').textContent() ?? '{}').resolutionScale);
    await expect(page.locator('[data-performance]')).toBeAttached({ timeout: 20_000 });
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const setting = page.getByRole('button', { name: 'Adaptive resolution' });
    await expect(setting).toHaveAttribute('aria-pressed', 'true');
    await setting.click();
    await expect.poll(scale).toBe(1);
    await page.reload();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(setting).toHaveAttribute('aria-pressed', 'false');
});

test('distant cosmic models are deferred and all Quantumania models load on selection', async ({ page }) => {
    test.setTimeout(120_000);
    const models: string[] = [];
    page.on('request', request => { if (request.url().endsWith('.glb')) models.push(request.url()); });
    await page.addInitScript(() => localStorage.setItem('cosmos-quality', 'low'));
    await page.goto('/?profile=1');
    await expect(page.locator('.asset-status')).toHaveCount(0);
    expect(models).toEqual([]);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Fictional extras', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await page.getByRole('button', { name: 'Explore', exact: true }).click();
    for (const name of ['Arishem (Cosmic Entity)', 'Explorer', 'The Kyln', 'Alien X', 'Black Hole']) await expect(page.getByRole('button', { name, exact: true })).toBeAttached();
    await page.getByRole('button', { name: 'Quantumania', exact: true }).click();
    await expect.poll(() => models.some(url => url.endsWith('/Cube.glb'))).toBe(true);
    await expect.poll(async () => {
        const text = await page.locator('[data-performance]').textContent();
        return text ? JSON.parse(text).residentModels : 0;
    }, { timeout: 90_000 }).toBe(26);
    expect(models.some(url => url.endsWith('/Arishem.glb'))).toBe(false);
    await expect(page.getByRole('button', { name: 'Retry loading' })).toHaveCount(0);
});

test('losing focus clears a movement key even without keyup', async ({ page }) => {
    await page.goto('/');
    await page.locator('canvas').focus();
    await page.keyboard.down('w');
    await expect.poll(() => page.locator('.flight-speed .value').innerText()).not.toBe('0 km/s');
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(page.locator('.flight-speed .value')).toHaveText('0 km/s');
    await page.keyboard.up('w');
});

test('black-hole top view compiles at low shader quality', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && /THREE|WebGPU|WebGL|WGSL/.test(message.text())) errors.push(message.text()); });
    await page.goto('/');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Low', exact: true }).click();
    await page.getByRole('button', { name: 'Explore', exact: true }).click();
    await page.getByRole('button', { name: 'Black Hole', exact: true }).click();
    await expect(page.locator('#world-title')).toHaveText('Black Hole');
    await page.keyboard.press('t');
    await expect(page.locator('canvas')).toBeVisible();
    expect(errors).toEqual([]);
});

test('moons show their parent reference and sourced physical facts', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Explore', exact: true }).click();
    for (const name of ['Io', 'Ganymede', 'Callisto', 'Enceladus']) await expect(page.getByRole('button', { name, exact: true })).toBeAttached();
    await page.getByRole('button', { name: 'Moon', exact: true }).click();
    await expect(page.locator('#world-title')).toHaveText('Moon');
    await expect(page.locator('.world-card')).toContainText('From Earth');
    await expect(page.locator('.world-card')).toContainText('27.3 days');
    await page.getByText('How accurate is this?').click();
    await expect(page.getByRole('link', { name: 'Source: NASA Science' })).toHaveAttribute('href', 'https://science.nasa.gov/moon/');
    await expect(page.locator('.world-card')).not.toContainText('From Sun');
});

test('touch flight releases on pointer cancellation and zoom is available', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/?profile=1');
    const forward = page.getByRole('button', { name: 'Fly forward', exact: true });
    await expect(forward).toBeVisible();
    await page.mouse.move((await forward.boundingBox())!.x + 10, (await forward.boundingBox())!.y + 10);
    await page.mouse.down();
    await expect.poll(() => page.locator('.flight-speed .value').innerText()).not.toBe('0 km/s');
    await forward.dispatchEvent('pointercancel', { pointerId: 1 });
    await page.mouse.up();
    await expect(page.locator('.flight-speed .value')).toHaveText('0 km/s');
    const zoom = page.getByRole('button', { name: 'Zoom in', exact: true });
    await expect(zoom).toBeVisible();
    const positionBeforeZoom = JSON.parse((await page.locator('[data-performance]').textContent())!).cameraPosition;
    const zoomBounds = (await zoom.boundingBox())!;
    await page.mouse.move(zoomBounds.x + zoomBounds.width / 2, zoomBounds.y + zoomBounds.height / 2);
    await page.mouse.down();
    await expect.poll(async () => JSON.parse((await page.locator('[data-performance]').textContent())!).cameraPosition).not.toEqual(positionBeforeZoom);
    await page.mouse.up();
    await page.getByRole('button', { name: 'Close performance' }).click();
    await expect(page.getByRole('button', { name: 'Roll left', exact: true })).toBeVisible();
});

test('pause freezes scene time while camera flight remains available', async ({ page }) => {
    await page.goto('/?profile=1');
    await expect(page.locator('[data-performance]')).toBeAttached();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
    const profile = () => page.locator('[data-performance]').textContent().then(text => JSON.parse(text!));
    await expect.poll(async () => (await profile()).samples).toBeGreaterThan(20);
    // The readout is renewed only now and then. The next one may have been measured before the pause, but not the one after it.
    // Text assertions see nothing inside a script element, so compare its contents.
    const readout = () => page.locator('[data-performance]').textContent();
    for (let renewed = 0; renewed < 2; renewed++) {
        const old = await readout();
        await expect.poll(readout).not.toBe(old);
    }
    const first = await profile();
    await page.locator('canvas').focus();
    await page.keyboard.down('w');
    await expect.poll(async () => (await profile()).cameraPosition).not.toEqual(first.cameraPosition);
    await page.keyboard.up('w');
    expect((await profile()).simulationTime).toBe(first.simulationTime);
});

test('separate render passes isolate solar light from quantum materials', async ({ page }) => {
    // A page without the app, which would compete for the graphics hardware.
    await page.route('**/blank', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }));
    await page.goto('/blank');
    const result = await page.evaluate(async () => {
        // Load the same runtime modules through Vite for a small real regression scene.
        const modulePath = '/src/core/SystemRenderer.ts';
        const rendererModule = await import(/* @vite-ignore */ modulePath);
        const threePath = '/node_modules/.vite/deps/three.js';
        const THREE = await import(/* @vite-ignore */ threePath);
        const webgpuPath = '/node_modules/.vite/deps/three_webgpu.js';
        const { WebGPURenderer } = await import(/* @vite-ignore */ webgpuPath);
        const renderer = new WebGPURenderer(); await renderer.init();
        const target = new THREE.RenderTarget(32, 32); renderer.setRenderTarget(target);
        const root = new THREE.Scene(); root.background = new THREE.Color(0);
        const camera = new THREE.OrthographicCamera(-2, 2, 1, -1, 0.1, 10); camera.position.z = 3;
        const light = new THREE.DirectionalLight(0xff0000, 0); light.position.z = 2;
        const geometry = new THREE.PlaneGeometry(0.8, 0.8);
        const left = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xffffff })); left.position.x = -1;
        const right = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color: 0xffffff })); right.position.x = 1;
        const world = new rendererModule.SystemRenderer(root, [left, light], [right, new THREE.AmbientLight(0xffffff, 1)], []);
        const read = async (x: number) => [...await renderer.readRenderTargetPixelsAsync(target, x, 16, 1, 1)].slice(0, 4);
        world.render(renderer, camera, true, true); const darkSolar = await read(8), quantumBefore = await read(24);
        light.intensity = 5;
        world.render(renderer, camera, true, true); const litSolar = await read(8), quantumAfter = await read(24);
        geometry.dispose(); left.material.dispose(); right.material.dispose(); target.dispose(); await renderer.dispose();
        return { darkSolar, litSolar, quantumBefore, quantumAfter };
    });
    expect(result.litSolar[0]).toBeGreaterThan(result.darkSolar[0] + 50);
    expect(result.quantumBefore[0]).toBeGreaterThan(50);
    expect(result.quantumAfter).toEqual(result.quantumBefore);
});

test('scientific view includes added real bodies and keeps a tiny moon in physical scale across date changes', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cosmos-quality', 'low'));
    await page.goto('/?profile=1');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Fictional extras', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Fictional extras', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Explore', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Quantumania', exact: true })).toHaveCount(0);
    for (const name of ['Phobos', 'Deimos', 'Rhea', 'Iapetus', 'Titania', 'Triton', 'Ceres', 'Eris', 'Haumea', 'Makemake', 'Halley', 'Kuiper Belt']) {
        await expect(page.getByRole('button', { name, exact: true })).toBeAttached();
    }
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.getByRole('button', { name: 'Date and speed', exact: true }).click();
    await page.getByLabel('Simulation date UTC').fill('2026-10-08T00:00');
    await page.getByRole('button', { name: 'Explore', exact: true }).click();
    await page.getByRole('button', { name: 'Phobos', exact: true }).click();
    await expect(page.locator('.simulation-date')).toContainText('8 Oct 2026 00:00:00');
    const distance = async () => {
        const data = JSON.parse((await page.locator('[data-performance]').textContent())!);
        if (!data.lockedTargetPosition) return Infinity;
        return Math.hypot(...data.cameraPosition.map((value: number, index: number) => value - data.lockedTargetPosition[index])) * 149597870.7 / 200;
    };
    await expect.poll(distance).toBeGreaterThan(25);
    await expect.poll(distance).toBeLessThan(50);
    await expect.poll(async () => JSON.parse((await page.locator('[data-performance]').textContent())!).cameraNear).toBeLessThan(0.000001);
    await page.getByRole('button', { name: 'Date and speed', exact: true }).click();
    await page.getByLabel('Simulation date UTC').fill('2026-10-10T00:00');
    await page.keyboard.press('Escape');
    await expect(page.locator('.time-panel')).toHaveCount(0);
    await expect(page.locator('.simulation-date')).toContainText('10 Oct 2026 00:00:00');
    await expect.poll(distance).toBeLessThan(50);
    await expect(page.locator('.world-card')).toContainText('From Mars');
});

test('accelerated ephemeris keeps the camera close to Earth and viewing aids can be disabled', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && /THREE|WebGPU|WebGL|WGSL/.test(message.text())) errors.push(message.text()); });
    await page.addInitScript(() => localStorage.setItem('cosmos-quality', 'low'));
    await page.goto('/?profile=1');
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Orbit guides', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Orbit guides', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Date and speed', exact: true }).click();
    await page.getByRole('button', { name: '1 day/s', exact: true }).click();
    await page.getByRole('button', { name: 'Explore', exact: true }).click();
    await page.getByRole('button', { name: 'Earth', exact: true }).click();
    const read = async () => JSON.parse((await page.locator('[data-performance]').textContent())!);
    await expect.poll(async () => (await read()).lockedTargetPosition).not.toBeNull();
    const first = await read();
    await expect.poll(async () => (await read()).simulationTime).toBeGreaterThan(first.simulationTime + 86400);
    const distanceKm = async () => {
        const data = await read();
        return Math.hypot(...data.cameraPosition.map((value: number, index: number) => value - data.lockedTargetPosition[index])) * 149597870.7 / 200;
    };
    // The journey there ends beside Earth, which the camera then follows.
    await expect.poll(async () => Math.abs(await distanceKm() - 19100)).toBeLessThan(500);
    const arrived = await read();
    await expect.poll(async () => (await read()).simulationTime).toBeGreaterThan(arrived.simulationTime + 86400);
    expect(await distanceKm()).toBeGreaterThan(18000);
    expect(await distanceKm()).toBeLessThan(21000);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Automatic exposure', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Automatic exposure', exact: true })).toHaveAttribute('aria-pressed', 'false');
    await page.getByRole('button', { name: 'Close settings', exact: true }).click();
    await page.getByRole('button', { name: 'Close performance', exact: true }).click();
    await page.keyboard.press('l');
    await page.keyboard.press('h');
    await expect(page.locator('.hud')).toBeHidden();
    expect(errors).toEqual([]);
});

test('Arishem remains discoverable by default and loads its actual model system on selection', async ({ page }) => {
    test.setTimeout(120_000);
    const errors: string[] = [];
    const models: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error' && /THREE|WebGPU|WebGL|WGSL/.test(message.text())) errors.push(message.text()); });
    page.on('request', request => { if (request.url().endsWith('.glb')) models.push(request.url()); });
    await page.addInitScript(() => localStorage.setItem('cosmos-quality', 'low'));
    await page.goto('/?profile=1');
    await page.getByRole('button', { name: 'Explore', exact: true }).click();
    await page.getByRole('button', { name: 'Arishem (Cosmic Entity)', exact: true }).click();
    await expect(page.locator('#world-title')).toHaveText('Arishem (Cosmic Entity)');
    await expect.poll(async () => {
        const text = await page.locator('[data-performance]').textContent();
        return text ? JSON.parse(text).residentModels : 0;
    }, { timeout: 90_000 }).toBe(7);
    expect(models.some(url => url.endsWith('/Arishem.glb'))).toBe(true);
    expect(models.some(url => url.endsWith('/Cube.glb'))).toBe(false);
    await expect(page.getByRole('button', { name: 'Retry loading' })).toHaveCount(0);
    expect(errors).toEqual([]);
});

test('selecting a world flies there, and reduced motion skips the flight', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cosmos-quality', 'low'));
    const gap = async () => {
        const data = JSON.parse((await page.locator('[data-performance]').textContent())!);
        if (!data.lockedTargetPosition) return Infinity;
        return Math.hypot(...data.cameraPosition.map((value: number, index: number) => value - data.lockedTargetPosition[index])) * 149597870.7 / 200;
    };
    const visitMars = async () => {
        await page.goto('/?profile=1');
        await page.getByRole('button', { name: 'Explore', exact: true }).click();
        await page.getByRole('button', { name: 'Mars', exact: true }).click();
        await expect(page.locator('#world-title')).toHaveText('Mars');
        await expect.poll(gap).not.toBe(Infinity);
    };
    await visitMars();
    expect(await gap()).toBeGreaterThan(1_000_000);
    await expect.poll(gap).toBeLessThan(10_500);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await visitMars();
    expect(await gap()).toBeLessThan(10_500);
});

test('a Moment sets the date and visits its world, and a comet offers a close and a whole view', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(() => localStorage.setItem('cosmos-quality', 'low'));
    await page.goto('/?profile=1');
    await page.getByRole('button', { name: 'Explore', exact: true }).click();
    await page.getByRole('searchbox', { name: 'Find an object' }).fill('1997');
    await page.getByRole('button', { name: /Great Comet Hale-Bopp/ }).click();
    await expect(page.locator('.simulation-date')).toContainText('1 Apr 1997');
    await expect(page.locator('#world-title')).toHaveText('Hale-Bopp');
    const distanceAu = async () => {
        const data = JSON.parse((await page.locator('[data-performance]').textContent())!);
        if (!data.lockedTargetPosition) return NaN;
        return Math.hypot(...data.cameraPosition.map((value: number, index: number) => value - data.lockedTargetPosition[index])) / 200;
    };
    await expect.poll(distanceAu).toBeGreaterThan(0.1);
    await page.getByRole('button', { name: 'Close-up', exact: true }).click();
    await expect.poll(distanceAu).toBeLessThan(0.00001);
    await page.getByRole('button', { name: 'Whole comet', exact: true }).click();
    await expect.poll(distanceAu).toBeGreaterThan(0.1);
    expect(errors).toEqual([]);
});

test('a trip names its destination, can be skipped, and a click on a name sets off on the next', async ({ page }) => {
    await page.addInitScript(() => {
        localStorage.setItem('cosmos-quality', 'low');
        localStorage.setItem('cosmos-preferences', JSON.stringify({ version: 1, epoch: Date.parse('2026-10-08') / 1000 }));
    });
    await page.goto('/');
    await expect(page.locator('canvas').first()).toBeVisible();
    await page.keyboard.press('/');
    await page.getByRole('searchbox', { name: 'Find an object' }).fill('satu');
    await page.keyboard.press('Enter');
    await expect(page.locator('#world-title')).toHaveText('Saturn');
    await expect(page.locator('.trip')).toContainText('Travelling to Saturn');
    await page.getByRole('button', { name: 'Skip', exact: true }).click();
    await expect(page.locator('.trip')).toHaveCount(0);
    await expect(page.locator('.view-distance')).toContainText(/4\d\d,\d{3} km/);
    // Pause, so that nothing drifts away while the pointer is on its way.
    await page.keyboard.press(' ');
    // A name in view that no panel covers.
    const target = await page.waitForFunction(() => {
        for (const label of document.querySelectorAll<HTMLElement>('.label')) {
            const { x, y, width, height } = label.getBoundingClientRect(), centre = { x: x + width / 2, y: y + height / 2 };
            if (width && label.textContent !== 'Saturn' && document.elementFromPoint(centre.x, centre.y) instanceof HTMLCanvasElement) return { name: label.textContent!, ...centre };
        }
        return null;
    }).then(handle => handle.jsonValue());
    await page.mouse.click(target!.x, target!.y);
    await expect(page.locator('#world-title')).toHaveText(target!.name);
    await expect(page.locator('.trip')).toContainText(`Travelling to ${target!.name}`);
});
