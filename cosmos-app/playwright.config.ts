import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: './e2e',
    fullyParallel: false,
    workers: 1,
    // WebGPU in software draws two or three frames a second.
    timeout: process.env.GRAPHICS === 'webgpu' ? 120_000 : 60_000,
    expect: { timeout: 15_000 },
    use: {
        baseURL: 'http://127.0.0.1:5173',
        viewport: { width: 1280, height: 720 },
        trace: 'retain-on-failure',
        launchOptions: {
            executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
            // GRAPHICS=webgpu tests the main renderer in software; otherwise the WebGL 2 fallback runs.
            args: process.env.GRAPHICS === 'webgpu'
                ? ['--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader', '--enable-features=Vulkan,VulkanFromANGLE,DefaultANGLEVulkan', '--use-angle=vulkan', '--use-vulkan=swiftshader', '--disable-vulkan-surface']
                : ['--enable-unsafe-swiftshader'],
        },
    },
    webServer: { command: 'npm run dev -- --host 127.0.0.1', url: 'http://127.0.0.1:5173', reuseExistingServer: true },
});
