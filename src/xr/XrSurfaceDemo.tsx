/**
 * XrSurfaceDemo — Q015 prototype host. A self-contained page (mounted only
 * via ?xr=surface) proving real surface placement:
 *   1. Capability check (immersive-ar) on load.
 *   2. "Enter AR" (user gesture) → immersive-ar session with hit-test.
 *   3. Reticle only when a valid surface hit exists.
 *   4. Tap/select (Three XR controller "select" event via attachSelect)
 *      places the lab board (scaled to ~0.56 m footprint) at the hit pose
 *      exactly once; placement is locked until explicit reposition.
 *   5. DOM overlay controls when granted (beforexrselect-guarded); an
 *      HONEST fallback (on-screen status + system gestures) when not.
 *   6. Every XR frame renders: proto.onAnimationFrame for hit-test state,
 *      then renderer.render(scene, camera).
 * Touch/select only — no MediaPipe in XR.
 */

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import {
  WebxrSurfacePrototype,
  xrBoardScale,
  type XrFrameLike,
  type XrPrototypeStatus,
} from "./WebxrSurfacePrototype";

type Capability = "checking" | "supported" | "unsupported";

export function XrSurfaceDemo() {
  const canvasHostRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const protoRef = useRef<WebxrSurfacePrototype | null>(null);
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    reticle: THREE.Group;
    board: THREE.Group;
  } | null>(null);
  // Batch E04: geometries/materials created by buildScene (outside R3F's
  // declarative ownership) — disposed explicitly on unmount so repeated
  // mount cycles never leak GPU resources.
  const breadboardTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const disposablesRef = useRef<THREE.BufferGeometry[]>([]);
  const materialDisposablesRef = useRef<THREE.Material[]>([]);

  const [capability, setCapability] = useState<Capability>("checking");
  const [status, setStatus] = useState<XrPrototypeStatus>("ready");
  const [detail, setDetail] = useState("");
  const [inSession, setInSession] = useState(false);
  const [placed, setPlaced] = useState(false);
  const [overlayGranted, setOverlayGranted] = useState(false);

  // Latest live state for the render loop / select handler (refs so the
  // listeners never re-register).
  const liveRef = useRef({
    proto: null as WebxrSurfacePrototype | null,
    scene: null as {
      renderer: THREE.WebGLRenderer;
      scene: THREE.Scene;
      camera: THREE.PerspectiveCamera;
      reticle: THREE.Group;
      board: THREE.Group;
    } | null,
  });

  useEffect(() => {
    void WebxrSurfacePrototype.isSupported().then((ok) =>
      setCapability(ok ? "supported" : "unsupported")
    );
    return () => {
      // Unmount cleanup: exit + dispose releases the session, listeners,
      // hit-test source and stops the render loop (XR-07).
      const proto = protoRef.current;
      protoRef.current = null;
      void proto?.dispose();
      const s = sceneRef.current;
      if (s) {
        s.renderer.setAnimationLoop(null);
        s.renderer.dispose();
        // Batch E03/E04: REMOVE the canvas the renderer appended to the
        // host — dispose() alone never detaches the DOM element, so
        // repeated mount/unmount cycles (route revisit, StrictMode) leaked
        // one <canvas> per cycle.
        s.renderer.domElement.remove();
      }
      for (const geometry of disposablesRef.current) geometry.dispose();
      for (const material of materialDisposablesRef.current) material.dispose();
      breadboardTextureRef.current?.dispose();
      disposablesRef.current = [];
      materialDisposablesRef.current = [];
      breadboardTextureRef.current = null;
      sceneRef.current = null;
      liveRef.current.proto = null;
      liveRef.current.scene = null;
    };
  }, []);

  // Batch E03/E04: keep the renderer buffer in sync with the host element
  // (window resize / orientation change). The XR session's projection
  // layer manages its own framebuffer during immersive-ar; this only
  // affects the non-XR preview surface.
  useEffect(() => {
    const host = canvasHostRef.current;
    if (!host) return;
    const onResize = () => {
      const s = sceneRef.current;
      if (!s || s.renderer.xr.isPresenting) return;
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (w <= 0 || h <= 0) return;
      s.renderer.setSize(w, h, false);
      s.camera.aspect = w / h;
      s.camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(host);
    window.addEventListener("orientationchange", onResize);
    return () => {
      observer.disconnect();
      window.removeEventListener("orientationchange", onResize);
    };
  }, []);

  /** Batch E01: canvas-drawn breadboard texture (hole grid + rails) for
   *  the XR stand-in board — one shared instance, disposed with the scene. */
  const breadboardTexture = () => {
    if (breadboardTextureRef.current) return breadboardTextureRef.current;
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 320;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.fillStyle = "#F5F5F0";
      ctx.fillRect(0, 0, 512, 320);
      ctx.fillStyle = "#8f8d85";
      for (let y = 20; y < 310; y += 16) {
        for (let x = 20; x < 502; x += 16) {
          ctx.beginPath();
          ctx.arc(x, y, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = "#B42318";
      ctx.fillRect(0, 6, 512, 6);
      ctx.fillStyle = "#1D4ED8";
      ctx.fillRect(0, 308, 512, 6);
    }
    const tex = new THREE.CanvasTexture(canvas);
    breadboardTextureRef.current = tex;
    return tex;
  };

  const buildScene = () => {
    const host = canvasHostRef.current!;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(50, host.clientWidth / host.clientHeight, 0.01, 40);

    scene.add(new THREE.HemisphereLight(0xffffff, 0x444455, 1.1));
    const dir = new THREE.DirectionalLight(0xffffff, 0.9);
    dir.position.set(1, 3, 2);
    scene.add(dir);

    // Reticle: a flat ring shown only on valid hits.
    const reticle = new THREE.Group();
    reticle.visible = false;
    const ringGeometry = new THREE.RingGeometry(0.05, 0.07, 32);
    const ringMaterial = new THREE.MeshBasicMaterial({ color: 0x27c5d9 });
    disposablesRef.current.push(ringGeometry);
    materialDisposablesRef.current.push(ringMaterial);
    const ring = new THREE.Mesh(ringGeometry, ringMaterial);
    ring.rotation.x = -Math.PI / 2;
    reticle.add(ring);
    scene.add(reticle);

    // Batch E01: the lab board at prototype scale — PCB carrier plus a
    // canvas-textured breadboard (hole grid + rails) so the placed board
    // reads as the real lab board. Placement fidelity stays the goal; the
    // texture is the only realism addition (cheap, no network).
    const board = new THREE.Group();
    const slabGeometry = new THREE.BoxGeometry(2.8, 0.12, 1.8);
    const slabMaterial = new THREE.MeshStandardMaterial({ color: 0x246b45, roughness: 0.6 });
    disposablesRef.current.push(slabGeometry);
    materialDisposablesRef.current.push(slabMaterial);
    const slab = new THREE.Mesh(slabGeometry, slabMaterial);
    slab.position.y = 0.06;
    const bbGeometry = new THREE.BoxGeometry(2.2, 0.05, 1.2);
    const bbMaterial = new THREE.MeshStandardMaterial({
      map: breadboardTexture(),
      roughness: 0.75,
    });
    disposablesRef.current.push(bbGeometry);
    materialDisposablesRef.current.push(bbMaterial);
    const bb = new THREE.Mesh(bbGeometry, bbMaterial);
    bb.position.y = 0.15;
    board.add(slab, bb);
    board.scale.setScalar(xrBoardScale());
    board.visible = false;
    scene.add(board);

    sceneRef.current = { renderer, scene, camera, reticle, board };
    liveRef.current.scene = sceneRef.current;
    return sceneRef.current;
  };

  const handleEnter = async () => {
    const s = sceneRef.current ?? buildScene();
    const proto = protoRef.current ?? new WebxrSurfacePrototype();
    protoRef.current = proto;
    liveRef.current.proto = proto;
    liveRef.current.scene = s;

    // XR-04: register the control panel as the DOM overlay root BEFORE
    // requestSession — overlay taps are beforexrselect-guarded by the
    // prototype once the session grants dom-overlay.
    proto.setOverlayRoot(panelRef.current);

    await proto.enter(
      s.renderer as unknown as Parameters<WebxrSurfacePrototype["enter"]>[0],
      {
        onStatus: (st, d) => {
          setStatus(st);
          setDetail(d ?? "");
        },
        onSessionActive: (active) => {
          setInSession(active);
          setOverlayGranted(active && proto.domOverlayGranted);
          if (!active) {
            // System end / exit: clear placement + visibility (Q017 P1-5).
            setPlaced(false);
            const live = liveRef.current.scene;
            if (live) {
              live.board.visible = false;
              live.reticle.visible = false;
            }
          }
        },
      }
    );

    // Install loop + select listener ONLY after a successful live entry
    // (Q017 P1-2/P1-5): enter() resolves with the session installed or
    // reports error/unsupported through onStatus — wire nothing otherwise.
    if (proto !== protoRef.current || !proto.isSessionLive) return;

    // Select = tap anywhere in XR (controller 0 = the phone screen).
    // attachSelect installs ONE handler and places exactly once per
    // reposition cycle (XR-02/08/09).
    proto.attachSelect(
      s.renderer as unknown as Parameters<WebxrSurfacePrototype["attachSelect"]>[0],
      () => {
        const live = liveRef.current;
        const p = live.proto;
        const scene = live.scene;
        if (!p || !scene) return;
        const pose = p.currentPlacedPose;
        if (!pose) return; // tap without a valid surface hit does nothing
        scene.board.position.set(...pose.position);
        scene.board.rotation.y = pose.yaw;
        scene.board.visible = true;
        setPlaced(true);
      }
    );

    // XR render loop (XR-01): hit-test state first, then RENDER.
    s.renderer.setAnimationLoop((time, frame) => {
      proto.onAnimationFrame(time, frame ? frameAdapter(frame) : null);
      const hit = proto.currentHit;
      if (hit && !proto.isPlaced) {
        s.reticle.visible = true;
        s.reticle.matrixAutoUpdate = false;
        s.reticle.matrix.copy(hit);
      } else {
        s.reticle.visible = false;
      }
      s.renderer.render(s.scene, s.camera);
    });
  };

  const handleReposition = () => {
    protoRef.current?.reposition();
    const s = sceneRef.current;
    if (s) s.board.visible = false;
    setPlaced(false);
  };

  const handleExit = () => {
    void protoRef.current?.exit();
    const s = sceneRef.current;
    if (s) {
      s.board.visible = false;
      s.reticle.visible = false;
    }
    setPlaced(false);
    setInSession(false);
    setOverlayGranted(false);
  };

  return (
    <div className="flex h-dvh w-full flex-col bg-[#EDEAE2] text-[#0B1220]">
      <header className="p-3 text-sm font-medium">
        WebXR surface-placement prototype (Q015)
      </header>
      {/* Control panel — registered as the DOM overlay root. When the
          session grants dom-overlay, this rides above the camera feed and
          its taps are beforexrselect-guarded. When NOT granted, it stays a
          regular page panel and the overlay status below is HONEST about
          it (no invisible buttons presented as functional). */}
      <div
        ref={panelRef}
        className="mx-3 rounded-lg border border-black/10 bg-white/70 p-3 text-sm"
      >
        <p>
          Capability:{" "}
          <strong>
            {capability === "checking"
              ? "checking…"
              : capability === "supported"
                ? "immersive-ar supported"
                : "immersive-ar NOT supported (open in full Chrome on Android)"}
          </strong>
        </p>
        <p>
          Session: <strong>{inSession ? "active" : "idle"}</strong> · status:{" "}
          <strong>{status}</strong>
          {detail && ` (${detail})`}
        </p>
        <p>
          Board: <strong>{placed ? "placed on surface" : "not placed"}</strong> ·
          overlay:{" "}
          <strong>
            {inSession ? (overlayGranted ? "granted (controls visible in AR)" : "NOT granted") : "—"}
          </strong>
        </p>
        {inSession && !overlayGranted && (
          <p className="mt-1 text-xs text-[#B42318]">
            DOM overlay was not granted: controls are NOT visible inside AR.
            Tap a surface to place; press the system back gesture to exit.
          </p>
        )}
        <p className="mt-1 text-xs opacity-70">
          Touch/select only — hand tracking is suspended during XR (the XR
          session owns the camera).
        </p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2 px-3">
        {!inSession && capability === "supported" && (
          <button
            className="rounded-lg bg-[#087F8C] px-4 py-2 font-medium text-white disabled:opacity-50"
            disabled={status === "starting"}
            onClick={() => void handleEnter()}
          >
            {status === "starting" ? "Starting…" : "Enter AR"}
          </button>
        )}
        {inSession && (
          <>
            <button
              className="rounded-lg bg-[#D99C35] px-4 py-2 font-medium text-white"
              onClick={handleReposition}
            >
              {placed ? "Reposition" : "Scanning… tap a surface"}
            </button>
            <button
              className="rounded-lg bg-[#B42318] px-4 py-2 font-medium text-white"
              onClick={handleExit}
            >
              Exit AR
            </button>
          </>
        )}
      </div>
      <div ref={canvasHostRef} className="relative mt-3 flex-1" />
    </div>
  );
}

/** Adapt the browser XRFrame to the prototype's structural frame type
 *  (real XRHitTestResult satisfies the prototype's getPose contract). */
function frameAdapter(frame: XRFrame): XrFrameLike {
  return {
    getHitTestResults: (source: XRHitTestSource) =>
      frame.getHitTestResults(source) as unknown as ReturnType<
        XrFrameLike["getHitTestResults"]
      >,
  };
}
