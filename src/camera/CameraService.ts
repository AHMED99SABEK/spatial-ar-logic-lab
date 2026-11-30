/**
 * CameraService — Member 3 (stub). Camera lifecycle, permission states and
 * rear-camera startup to be implemented here. This stub only exposes the
 * contract surface so UI wiring can compile.
 */

import type { CameraStatus } from "../types/app";

export interface CameraServiceCallbacks {
  onStatus: (status: CameraStatus) => void;
}

export class CameraService {
  private stream: MediaStream | null = null;

  async start(_callbacks: CameraServiceCallbacks): Promise<boolean> {
    // Member 3: getUserMedia({ video: { facingMode: "environment", width: 640, height: 480 } })
    // with full permission/error/interruption handling (SDD 2.3, 7.4).
    return false;
  }

  stop(): void {
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
  }
}
