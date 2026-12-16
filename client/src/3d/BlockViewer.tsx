/** @fileoverview Native StarMade viewport with installation-aware asset ownership and visible failures. */
import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Grid } from '@react-three/drei';
import type { WebGLRenderer } from 'three';
import { BlockMesh } from './BlockMesh.js';
import { loadRenderAssets, type RenderAssets } from './renderAssets.js';
import { blockDefinitionFromConfig } from 'starmade-3d';
import { useShallow } from 'zustand/react/shallow';
import { nativeLayers, renderConfig } from './renderBlock.js';
import { useBlockStore } from '../store/blockStore.js';
import { useConfigStore } from '../store/configStore.js';
import { useT } from '../i18n/index.js';
import { localizeMessage, localizeWarning, technicalDetail } from '../i18n/messages.js';
import { captureNativeIcon } from './captureIcon.js';
import {usePreference} from '../hooks/usePreference.js';
import { inspectSurface, type NativePreview } from './nativePreview.js';

class RenderBoundary extends Component<{ children: ReactNode; onError(message: string): void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { this.props.onError(error.message); }
  render() { return this.state.failed ? null : this.props.children; }
}

/** Render the editable block with StarMade-3D while React retains cameras, controls and error presentation. */
export function BlockViewer({ visible = true }: { visible?: boolean }) {
  const t = useT();
  const config = useBlockStore(useShallow(s => s.draft ? renderConfig(s.draft) : null));
  const orientation = useBlockStore(s => s.orientation);
  const active = useBlockStore(s => s.previewActive);
  const highlightFace = useBlockStore(s => s.highlightFace);
  const starmadeDir = useConfigStore(s => s.starmadeDir);
  const size = useConfigStore(s => s.atlasSize);
  const pack = useConfigStore(s => s.texturePack);
  const valid = useConfigStore(s => s.isValid);
  const [generation, setGeneration] = useState(0);
  const [assets, setAssets] = useState<RenderAssets | null>(null);
  const [assetError, setAssetError] = useState<string | null>(null);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [gpuError, setGpuError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [nativePreview, setNativePreview] = useState<NativePreview | null>(null);
  const [renderer, setRenderer] = useState<WebGLRenderer | null>(null);
  const inspect=useBlockStore(s=>s.inspectFace);
  const [grid,showGrid]=usePreference('be.grid','on');
  const [color,setColor]=usePreference('be.background','#0d1117');
  const backgrounds=['#0d1117','#546679','#cbd6e4','#46314b'];
  const viewer=useRef<HTMLDivElement>(null);
  const cube=useRef<HTMLDivElement>(null);
  const [expanded,expand]=useState(false);
  useEffect(()=>{
    const close=(e:KeyboardEvent)=>{if(e.key==='Escape') expand(false)};
    window.addEventListener('keydown',close);
    return ()=>window.removeEventListener('keydown',close);
  },[]);
  async function fullscreen(){
    if(document.fullscreenElement) return document.exitFullscreen();
    if(expanded || !viewer.current!.requestFullscreen) return expand(!expanded);
    try{await viewer.current!.requestFullscreen()}catch{expand(true)}
  }
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  useEffect(()=>{
    const reset = () => controls.current?.reset();
    window.addEventListener('be-reset-camera',reset);
    return ()=>window.removeEventListener('be-reset-camera',reset);
  },[]);
  const redraw = useRef<() => void>();
  useEffect(()=>{
    const face = highlightFace >= 0 ? highlightFace : inspect;
    if(face<0 || !nativePreview) return;
    const release=inspectSurface(nativePreview.object,face);
    redraw.current!();
    return ()=>{release?.();redraw.current!()};
  },[nativePreview,inspect,highlightFace]);
  useEffect(()=>{
    const faceSheets=new Map<number,string>();
    if(assets) for(const entry of assets.manifest.layers) faceSheets.set(entry.layer,entry.url);
    useBlockStore.setState({faceSheets});
  },[assets]);
  const syncCube=()=>{
    if(!controls.current) return;
    const {x,y,z,w}=controls.current.object.quaternion;
    cube.current!.style.transform='rotate3d('+[-x,y,-z].join(',')+','+2*Math.acos(Math.min(1,Math.max(-1,w)))+'rad)';
  };
  function align(i:number){
    const orbit=controls.current!;
    const p=orbit.object.position;
    const radius=p.distanceTo(orbit.target);
    if(i===3) showGrid('off');
    orbit.target.set(0,0,0);
    const [x,y,z]=[[0,0,1],[0,0,-1],[0,1,0],[0,-1,0],[1,0,0],[-1,0,0]][i];
    p.set(x,y,z).multiplyScalar(radius);
    orbit.update();
    syncCube();
  }
  const rendererCleanup = useRef<(() => void) | undefined>();
  const onReady = useCallback((preview: NativePreview) => { setNativePreview(preview); setReady(true); }, []);
  const block = useMemo(() => config ? blockDefinitionFromConfig(config) : null, [config]);
  const requested = useMemo(() => {
    try { return { key: block ? nativeLayers(block, orientation, active).join(',') : '', error: null }; }
    catch (error) { return { key: '', error: String(error) }; }
  }, [block, orientation, active]);

  useEffect(() => {
    const reload = () => { setGpuError(null); setGeneration(value => value + 1); };
    window.addEventListener('atlas-imported', reload);
    return () => window.removeEventListener('atlas-imported', reload);
  }, []);
  useEffect(() => {
    setRenderError(null); setReady(false);
  }, [block, orientation, active, starmadeDir, generation]);
  useEffect(() => {
    const controller = new AbortController();
    let owned: RenderAssets | undefined;
    setAssets(null); setAssetError(null); setReady(false);
    if (valid && requested.key) {
      loadRenderAssets({ size, pack, layers: requested.key.split(',').map(Number), signal: controller.signal }).then(result => {
        if (controller.signal.aborted) { result.dispose(); return; }
        owned = result; setAssets(result);
      }, error => { if (!controller.signal.aborted) setAssetError(error instanceof Error ? error.message : String(error)); });
    }
    return () => { controller.abort(); owned?.dispose(); };
  }, [starmadeDir, size, pack, valid, requested.key, generation]);
  useEffect(() => () => rendererCleanup.current?.(), []);

  const onCreated = useCallback(({ gl, invalidate }: { gl: WebGLRenderer; invalidate: () => void }) => {
    redraw.current = invalidate;
    rendererCleanup.current?.();
    if (!gl.capabilities.isWebGL2) { setGpuError('WebGL 2 is required for the native renderer.'); return; }
    setRenderer(gl);
    const previous = gl.debug.onShaderError;
    gl.debug.onShaderError = () => setGpuError('Native shader compilation failed.');
    const lost = () => setGpuError('WebGL context lost. Reload the preview.');
    gl.domElement.addEventListener('webglcontextlost', lost);
    rendererCleanup.current = () => {
      gl.debug.onShaderError = previous;
      gl.domElement.removeEventListener('webglcontextlost', lost);
    };
  }, []);
  const continuous = block?.animated || block?.id === 479;
  const error = requested.error || assetError || renderError || gpuError;
  const detail = error ? technicalDetail(error, t) : null;
  useEffect(() => {
    useBlockStore.setState({ captureIcon: ready && nativePreview && renderer && !error
      ? () => captureNativeIcon(renderer, nativePreview).finally(redraw.current) : null });
    return () => useBlockStore.setState({ captureIcon: null });
  }, [ready, nativePreview, renderer, error]);
  return (
    <div ref={viewer} data-renderer="starmade-3d" className={expanded?'viewport expanded':'viewport'} style={{background:color}}>
      <div className="camera-strip">
        <button title={t.ribbon.camera} disabled={!!error} onClick={()=>controls.current!.reset()}><img src="/tools/camera.svg" alt=""/></button>
        <button title={t.ribbon.floor} aria-pressed={grid==='on'} onClick={()=>showGrid(grid==='on'?'off':'on')}><img src="/tools/grid.svg" alt=""/></button>
        <button title={t.ribbon.backdrop} onClick={()=>setColor(backgrounds[(backgrounds.indexOf(color)+1)%backgrounds.length])}><span style={{background:color}}/></button>
        <button title={t.ribbon.fullscreen} onClick={fullscreen}><img src="/tools/full.svg" alt=""/></button>
      </div>
      <div className="axis-widget" role="group" aria-label={t.ribbon.axis}>
        <div ref={cube} className="axis-cube">
          {(['front','back','top','bottom','right','left'] as const).map((key,i)=>
            <button key={key} disabled={!!error} title={t.ribbon.axis+' · '+t.face[key]} onClick={()=>align(i)}>
              {['+Z','−Z','+Y','−Y','+X','−X'][i]}
            </button>)}
        </div>
      </div>
      {error ? <div role="alert" className="viewer-render-message"><span>{t.viewer.nativeError(localizeMessage(error, t))}</span>
        {detail && <details><summary>{t.errors.technicalDetails}</summary><pre>{detail}</pre></details>}
        <button type="button" onClick={() => window.dispatchEvent(new Event('atlas-imported'))}>{t.app.reload}</button></div> : (
        <RenderBoundary onError={setRenderError}>
          <Canvas frameloop={!visible ? 'never' : continuous ? 'always' : 'demand'} camera={{ position: [2.2, 1.7, 2.2], fov: 50, near: 0.1, far: 200 }} shadows gl={{ antialias: true, alpha: true }} onCreated={onCreated}>
            <ambientLight intensity={0.35} />
            <directionalLight position={[3.4, 4.4, 2.4]} intensity={1.5} castShadow />
            {grid==='on' && <><mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.501, 0]} receiveShadow>
              <planeGeometry args={[12, 12]} /><meshStandardMaterial color="#2d3a4d" roughness={0.9} />
            </mesh>
            <Grid args={[12, 12]} position={[0, -0.5, 0]} cellColor="#1e2d45" sectionColor="#2a4060" fadeDistance={12} /></>}
            {block && assets && <BlockMesh block={block} assets={assets} orientation={orientation} isActive={active}
              highlightFace={-1} onError={setRenderError} onReady={onReady} />}
            <OrbitControls ref={controls} onChange={syncCube} enableDamping dampingFactor={0.08} minDistance={1} maxDistance={32} />
          </Canvas>
        </RenderBoundary>
      )}
      {!error && valid && block && !ready && <div role="status" className="viewer-render-message">{t.viewer.nativeLoading}</div>}
      {!error && assets && assets.manifest.warnings.length > 0 && <details className="preview-notice" role="status"><summary aria-label={t.workbench.diagnostics}><img src="/tools/warning.svg" alt=""/> {assets.manifest.warnings.length}</summary><div>{t.viewer.nativeWarnings(assets.manifest.warnings.map(warning => localizeWarning(warning, t)).join(' '))}</div></details>}
    </div>
  );
}
