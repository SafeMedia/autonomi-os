
export class Activity {
  private lastInput = performance.now();

  private intensity = 0;

  public poke(): void {
    this.lastInput = performance.now();
    this.intensity = Math.min(this.intensity + 0.25, 1);
  }

  public tick(dt: number): void {
    this.intensity *= Math.exp(-dt / 2);
  }

  public idleFor(): number {
    return (performance.now() - this.lastInput) / 1000;
  }

  public vibration(): number {
    return this.intensity;
  }
}
