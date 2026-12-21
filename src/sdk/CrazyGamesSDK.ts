/**
 * Platform wrapper (CrazyGames SDK v3). Milestone 5 ships the local mock only; Milestone 6
 * wires the real SDK. The rest of the game only talks to this interface.
 */
export interface PlatformSDK {
  readonly available: boolean;
  loadingStart(): void;
  loadingStop(): void;
  gameplayStart(): void;
  gameplayStop(): void;
  happytime(): void;
  /** Midgame ad (respecting the internal cooldown). Resolves when play may continue. */
  midgame(): Promise<void>;
  /** Rewarded ad. Resolves true when the reward should be granted. */
  rewarded(): Promise<boolean>;
}

class MockSDK implements PlatformSDK {
  readonly available = false;
  private playing = false;
  loadingStart(): void {}
  loadingStop(): void {}
  gameplayStart(): void {
    this.playing = true;
  }
  gameplayStop(): void {
    this.playing = false;
  }
  happytime(): void {}
  async midgame(): Promise<void> {}
  async rewarded(): Promise<boolean> {
    // Local development: simulate a short ad and grant the reward.
    await new Promise((r) => setTimeout(r, 600));
    return true;
  }
  get isPlaying(): boolean {
    return this.playing;
  }
}

export const sdk: PlatformSDK = new MockSDK();
