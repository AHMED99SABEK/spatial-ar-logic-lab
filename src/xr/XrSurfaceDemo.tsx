/**
 * XrSurfaceDemo — Q015 prototype host. A self-contained page (mounted only
 * via ?xr=surface) proving real surface placement:
 *   1. Capability check (immersive-ar) on load.
 *   2. "Enter AR" (user gesture) → immersive-ar session with hit-test.
 *   3. Reticle only when a valid surface hit exists.
 *   4. Tap/select (Three XR "select" event) places the lab board (scaled
 *      to ~0.56 m footprint) at the hit pose; it stays anchored to the
 *      physical table as the phone moves.
 *   5. Reposition / Exit controls; DOM overlay if supported, plain button
 *      fallback otherwise. Touch/select only — no MediaPipe in XR.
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
  const protoRef = useRef<WebxrSurfacePrototype | null>(null);
  const sceneRef = useRef<{
    renderer: THREE.WebGLRenderer;
    scene: THREE.Scene;
    camera: THREE.PerspectiveCamera;
    reticle: THREE.Group;
    board: THREE.Group;
  } | null>(null);

  const [capability, setCapability] = useState<Capability>("checking");
  const [status, setStatus] = useState<XrPrototypeStatus>("ready");
  const [detail, setDetail] = useState("");
  const [inSession, setInSession] = useState(false);
  const [placed, setPlaced] = useState(false);
  // Select handler must read the prototype without re-registering listeners.
  const protoLiveRef = useRef<WebxrSurfacePrototype | null>(null);

  useEffect(() => {
    void WebxrSurfacePrototype.isSupported().then((ok) =>
      setCapability(ok ? "supported" : "unsupported")
    );
    return () => {
      void protoRef.current?.exit();
      const s = sceneRef.current;
      if (s) {
        s.renderer.setAnimationLoop(null);
        s.renderer.dispose();
      }
      sceneRef.current = null;
    };
  }, []);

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
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.05, 0.07, 32),
      new THREE.MeshBasicMaterial({ color: 0x27c5d9 })
    );
    ring.rotation.x = -Math.PI / 2;
    reticle.add(ring);
    scene.add(reticle);

    // The lab board at prototype scale (simple stand-in geometry — visual
    // fidelity is NOT the prototype's goal; placement stability is).
    const board = new THREE.Group();
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(2.8, 0.12, 1.8),
      new THREE.MeshStandardMaterial({ color: 0x246b45, roughness: 0.6 })
    );
    slab.position.y = 0.06;
    const bb = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.05, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xf5f5f0, roughness: 0.75 })
    );
    bb.position.y = 0.15;
    board.add(slab, bb);
    board.scale.setScalar(xrBoardScale());
    board.visible = false;
    scene.add(board);

    sceneRef.current = { renderer, scene, camera, reticle, board };
    return sceneRef.current;
  };

  const handleEnter = async () => {
    const s = sceneRef.current ?? buildScene();
    const proto = protoRef.current ?? new WebxrSurfacePrototype();
    protoRef.current = proto;
    protoLiveRef.current = proto;

    // Select = tap anywhere in XR (controller 0 = screen on phones).
    (s.renderer.xr as unknown as {
      addEventListener: (type: string, fn: () => void) => void;
    }).addEventListener("select", () => {
      const live = protoLiveRef.current;
      if (!live) return;
      const pose = live.place();
      if (!pose) return; // tap without a valid surface hit does nothing
      s.board.position.set(...pose.position);
      s.board.rotation.y = pose.yaw;
      s.board.visible = true;
      setPlaced(true);
    });

    await proto.enter(
      s.renderer as unknown as Parameters<WebxrSurfacePrototype["enter"]>[0],
      {
        onStatus: (st, d) => {
          setStatus(st);
          setDetail(d ?? "");
        },
        onSessionActive: (active) => {
          setInSession(active);
          if (!active) {
            setPlaced(false);
          }
        },
      }
    );

    // XR render loop: hit-test each frame, drive reticle visibility.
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
  };

  return (
    <div className="flex h-dvh w-full flex-col bg-[#EDEAE2] text-[#0B1220]">
      <header className="p-3 text-sm font-medium">
        WebXR surface-placement prototype (Q015)
      </header>
      <div className="mx-3 rounded-lg border border-black/10 bg-white/70 p-3 text-sm">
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
          Board: <strong>{placed ? "placed on surface" : "not placed"}</strong>
        </p>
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
