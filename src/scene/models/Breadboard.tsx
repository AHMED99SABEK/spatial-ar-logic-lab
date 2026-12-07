/**
 * Batch H01: realistic solderless breadboard body.
 * Rounded ivory ABS body with realistic thickness, a printed top face
 * (hole grid, numbered columns, lettered rows, rails, centre channel) and
 * a darker adhesive backing. Top surface stays at the pre-H height so
 * socket anchors, hitboxes and camera framing are unchanged.
 */
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { BOARD } from "../boardLayout";
import { registerResource } from "../sceneResources";
import { BOARD_EDGE_RADIUS, TOP_FACE } from "./breadboardLayout";
import { breadboardTexture } from "./breadboardTexture";
import { BREADBOARD_TOP_Y } from "./componentSpecs";
import { standardMaterial } from "./sharedAssets";

/** Body spans from the adhesive backing up to the top face. */
const BODY_BOTTOM_Y = -0.07;
const BODY_HEIGHT = BREADBOARD_TOP_Y - BODY_BOTTOM_Y;

let BODY_GEOMETRY: THREE.BufferGeometry | null = null;
function bodyGeometry(): THREE.BufferGeometry {
  BODY_GEOMETRY ??= registerResource(
    new RoundedBoxGeometry(BOARD.width, BODY_HEIGHT, BOARD.height, 3, BOARD_EDGE_RADIUS)
  );
  return BODY_GEOMETRY;
}

let TOP_MATERIAL: THREE.MeshStandardMaterial | null = null;
function topMaterial(): THREE.MeshStandardMaterial {
  TOP_MATERIAL ??= registerResource(
    new THREE.MeshStandardMaterial({ map: breadboardTexture(), roughness: 0.82, metalness: 0 })
  );
  return TOP_MATERIAL;
}

export function Breadboard() {
  return (
    <group name="breadboard">
      <mesh
        geometry={bodyGeometry()}
        material={standardMaterial("ivory")}
        position={[0, BODY_BOTTOM_Y + BODY_HEIGHT / 2, 0]}
      />
      {/* Printed top face, flush with the flat top inside the rounded edge */}
      <mesh position={[0, BREADBOARD_TOP_Y + 0.0008, 0]} rotation={[-Math.PI / 2, 0, 0]} material={topMaterial()}>
        <planeGeometry args={[TOP_FACE.width, TOP_FACE.depth]} />
      </mesh>
      {/* Adhesive foam backing: thin dark strip reads as board thickness */}
      <mesh position={[0, BODY_BOTTOM_Y - 0.006, 0]}>
        <boxGeometry args={[BOARD.width - 0.04, 0.012, BOARD.height - 0.04]} />
        <meshStandardMaterial color="#8e8a80" roughness={0.95} />
      </mesh>
    </group>
  );
}
