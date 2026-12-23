export class TimeAnimator {
  constructor(initialTime) {
    this.value = initialTime;
    this.transition = null;
  }

  sample(now) {
    if (!this.transition) return this.value;
    const { from, to, start, duration } = this.transition;
    const progress = Math.max(0, Math.min(1, (now - start) / duration));
    const eased = progress * progress * (3 - 2 * progress);
    this.value = from + (to - from) * eased;
    if (progress === 1) this.transition = null;
    return this.value;
  }

  retarget(to, now, duration = 1800) {
    const from = this.sample(now);
    this.transition = { from, to, start: now, duration };
  }

  advance(delta) {
    this.value += delta;
    if (this.transition) {
      this.transition.from += delta;
      this.transition.to += delta;
    }
  }
}
