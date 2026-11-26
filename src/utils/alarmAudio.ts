class EmergencyAlarmController {
  private ctx: AudioContext | null = null;
  private intervalId: number | null = null;
  private active = false;

  public start(muted: boolean): void {
    if (this.active) return;
    this.active = true;

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate([450, 200, 450, 200, 450]);
      } catch {
        // Vibration blocked or unsupported
      }
    }

    if (!muted) {
      this.playBeepCycle();
    }

    this.intervalId = window.setInterval(() => {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([350, 150, 350]);
        } catch {
          // Ignore vibration restriction
        }
      }
      if (!muted) {
        this.playBeepCycle();
      }
    }, 1100);
  }

  public setMuted(muted: boolean): void {
    if (!this.active) return;
    this.stop();
    this.start(muted);
  }

  private playBeepCycle(): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }

      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.setValueAtTime(1180, now + 0.18);
      osc.frequency.setValueAtTime(880, now + 0.36);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.exponentialRampToValueAtTime(0.22, now + 0.04);
      gain.gain.setValueAtTime(0.22, now + 0.45);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.56);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.58);
    } catch {
      // Audio playback blocked by browser policy prior to user gesture
    }
  }

  public stop(): void {
    this.active = false;
    if (this.intervalId !== null) {
      window.clearInterval(this.intervalId);
      this.intervalId = null;
    }
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(0);
      } catch {
        // Ignore
      }
    }
  }
}

export const emergencyAlarm = new EmergencyAlarmController();
