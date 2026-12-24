import type { PerformanceSnapshot } from '../core/Performance';
import type { Store } from '../core/Store';
import { useState } from 'react';
import { useStore } from '../hooks/useStore';
import { Icon } from './Icon';

export function PerformancePanel({ measurements, onClose }: { measurements: Store<PerformanceSnapshot | null>; onClose: () => void }) {
    const snapshot = useStore(measurements);
    const [collapsed, setCollapsed] = useState(false);
    const download = () => {
        const url = URL.createObjectURL(new Blob([JSON.stringify({ recordedAt: new Date().toISOString(), userAgent: navigator.userAgent, viewport: [innerWidth, innerHeight, devicePixelRatio], measurement: 'CPU/wall timing and resource estimates; not total GPU memory', ...snapshot }, null, 2)], { type: 'application/json' }));
        const anchor = document.createElement('a'); anchor.href = url; anchor.download = 'cosmos-performance.json'; anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return <section className={`panel performance-panel${collapsed ? ' is-collapsed' : ''}`} data-ui aria-labelledby="performance-title">
        <header className="card-header">
            <h2 className="card-title" id="performance-title">Performance</h2>
            <button type="button" className="icon-button turn" aria-expanded={!collapsed} aria-controls="performance-content" aria-label={collapsed ? 'Expand performance' : 'Collapse performance'} onClick={() => setCollapsed(value => !value)}><Icon name="chevron" /></button>
            <button type="button" className="icon-button" aria-label="Close performance" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="panel-body" id="performance-content" hidden={collapsed}>
            {snapshot ? <>
                <p>{snapshot.quality} · {snapshot.system} · {snapshot.samples} samples</p>
                <p>{snapshot.graphics}</p>
                <dl className="measurements"><dt>Frame time p50 / p95</dt><dd>{snapshot.frameMsP50} / {snapshot.frameMsP95} ms</dd>
                    <dt>Update/render p95</dt><dd>{snapshot.updateRenderMsP95} ms</dd>
                    <dt>Draw calls / triangles</dt><dd>{snapshot.drawCalls} / {snapshot.triangles.toLocaleString()}</dd>
                    <dt>Geometry buffers</dt><dd>{snapshot.geometryMiB} MiB</dd>
                    <dt>Texture estimate</dt><dd>{snapshot.estimatedTextureMiB} MiB</dd>
                    <dt>Picture buffers</dt><dd>{snapshot.renderTargetMiB} MiB</dd>
                    <dt>Drawing resolution</dt><dd>{Math.round(snapshot.resolutionScale * 100)}%</dd>
                    <dt>Shadow estimate</dt><dd>{snapshot.estimatedShadowMiB} MiB</dd>
                    <dt>Resident models</dt><dd>{snapshot.residentModels}</dd>
                    <dt>Model parsing total / max</dt><dd>{snapshot.modelParseMs} / {snapshot.modelParseMaxMs} ms</dd>
                    <dt>JS heap</dt><dd>{snapshot.jsHeapMiB === null ? 'Unavailable in this browser' : `${snapshot.jsHeapMiB} MiB`}</dd>
                </dl><button type="button" className="button" onClick={download}>Download measurements</button>
                <script type="application/json" data-performance>{JSON.stringify(snapshot)}</script>
            </> : <p>Collecting frame samples…</p>}
            <p className="note">Frame and update/render timings include browser scheduling and driver calls. Memory figures are estimates, excluding driver overhead. Compare on the same device, view, and browser.</p>
        </div>
    </section>;
}
