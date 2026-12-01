export class LamportClock {
  private value: number;

  constructor(initial = 0) {
    this.value = initial;
  }

  tick(received?: number) {
    this.value = received === undefined ? this.value + 1 : Math.max(this.value, received) + 1;
    return this.value;
  }

  read() {
    return this.value;
  }
}

export type VectorState = Record<string, number>;

export class VectorClock {
  private state: VectorState;

  constructor(initial: VectorState = {}) {
    this.state = { ...initial };
  }

  tick(nodeId: string) {
    this.state[nodeId] = (this.state[nodeId] ?? 0) + 1;
    return this.read();
  }

  merge(remote: VectorState) {
    for (const [node, value] of Object.entries(remote)) {
      this.state[node] = Math.max(this.state[node] ?? 0, value);
    }
    return this.read();
  }

  read() {
    return { ...this.state };
  }
}

export type Beacon = {
  nodeId: string;
  service: string;
  priority: number;
  timestamp: number;
  observedAt: number;
};

export class BeaconRegistry {
  private readonly nodes = new Map<string, Beacon>();

  constructor(private readonly timeoutMs = 15_000) {}

  observe(beacon: Omit<Beacon, 'observedAt'>, now = Date.now()) {
    this.nodes.set(beacon.nodeId, { ...beacon, observedAt: now });
  }

  snapshot(now = Date.now()) {
    const nodes = [...this.nodes.values()].map((node) => ({ ...node, healthy: now - node.observedAt <= this.timeoutMs }));
    const healthy = nodes.filter((node) => node.healthy).sort((a, b) => b.priority - a.priority || b.nodeId.localeCompare(a.nodeId));
    return { nodes, coordinator: healthy[0]?.nodeId ?? null };
  }
}

export class CircuitBreaker {
  private failures = 0;
  private openedAt = 0;

  constructor(private readonly threshold = 3, private readonly resetAfterMs = 10_000) {}

  async run<T>(operation: () => Promise<T>) {
    if (this.openedAt && Date.now() - this.openedAt < this.resetAfterMs) throw new Error('wallet_circuit_open');
    if (this.openedAt) {
      this.openedAt = 0;
      this.failures = 0;
    }
    try {
      const result = await operation();
      this.failures = 0;
      return result;
    } catch (error) {
      this.failures += 1;
      if (this.failures >= this.threshold) this.openedAt = Date.now();
      throw error;
    }
  }
}
