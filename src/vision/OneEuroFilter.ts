/**
 * One Euro Filter (Casiez et al., CHI 2012) — low-latency adaptive smoothing
 * for noisy hand landmark positions. Pure math; fully unit-testable.
 *
 * Tuning: smaller minCutoff = smoother but laggier; larger beta = more
 * speed-adaptive (less lag on fast motion).
 */

interface LowPassState {
  hatX: number | null;
}

class LowPassFilter {
  private state: LowPassState = { hatX: null };

  filter(value: number, alpha: number): number {
    this.state.hatX = this.state.hatX === null ? value : alpha * value + (1 - alpha) * this.state.hatX;
    return this.state.hatX;
  }

  hasLastValue(): boolean {
    return this.state.hatX !== null;
  }

  lastValue(): number | null {
    return this.state.hatX;
  }

  reset(): void {
    this.state.hatX = null;
  }
}

export interface OneEuroConfig {
  freq: number; // expected sample rate (Hz)
  minCutoff: number;
  beta: number;
  dCutoff: number;
}

export const DEFAULT_ONE_EURO_CONFIG: OneEuroConfig = {
  freq: 20,
  minCutoff: 1.2,
  beta: 0.08,
  dCutoff: 1.0,
};

class LowPassFilterForDerivative extends LowPassFilter {}

export class OneEuroFilter {
  private config: OneEuroConfig;
  private xFilter = new LowPassFilter();
  private dxFilter = new LowPassFilterForDerivative();
  private lastTime: number | null = null; // seconds

  constructor(config: Partial<OneEuroConfig> = {}) {
    this.config = { ...DEFAULT_ONE_EURO_CONFIG, ...config };
  }

  reset(): void {
    this.xFilter.reset();
    this.dxFilter.reset();
    this.lastTime = null;
  }

  private static alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  filter(value: number, timestampSeconds: number): number {
    let dt = 1 / this.config.freq;
    if (this.lastTime !== null) {
      const delta = timestampSeconds - this.lastTime;
      if (delta > 0) dt = delta;
    }
    this.lastTime = timestampSeconds;

    const prev = this.xFilter.lastValue();
    const derivative = prev === null ? 0 : (value - prev) / dt;
    const edValue = this.dxFilter.filter(derivative, OneEuroFilter.alpha(this.config.dCutoff, dt));
    const cutoff = this.config.minCutoff + this.config.beta * Math.abs(edValue);
    return this.xFilter.filter(value, OneEuroFilter.alpha(cutoff, dt));
  }
}

/** Filters an x/y point with two independent One Euro filters. */
export class OneEuroFilter2D {
  private fx: OneEuroFilter;
  private fy: OneEuroFilter;

  constructor(config: Partial<OneEuroConfig> = {}) {
    this.fx = new OneEuroFilter(config);
    this.fy = new OneEuroFilter(config);
  }

  reset(): void {
    this.fx.reset();
    this.fy.reset();
  }

  filter(x: number, y: number, timestampSeconds: number): { x: number; y: number } {
    return {
      x: this.fx.filter(x, timestampSeconds),
      y: this.fy.filter(y, timestampSeconds),
    };
  }
}
