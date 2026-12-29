/**
 * Small helpers for the live camera / async reply lifecycle, kept pure so the
 * "late result must be ignored" rules can be unit tested.
 */

export interface GenerationClock {
  current: number;
}

/** Start a new generation; everything started under an older value is stale. */
export function nextGeneration(clock: GenerationClock): number {
  clock.current += 1;
  return clock.current;
}

/** Invalidate the current generation (e.g. Close Live, Reset Desk, interpreter request). */
export function invalidateGeneration(clock: GenerationClock): void {
  clock.current += 1;
}

export function isCurrentGeneration(clock: GenerationClock, started: number): boolean {
  return clock.current === started;
}

export function stopMediaStream(
  stream: { getTracks(): Array<{ stop(): void }> } | null | undefined
): void {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // ignore
    }
  }
}

/** Monotonic sequence so a slow older staff reply cannot replace a newer one. */
export function isLatestRequest(latest: number, requestId: number): boolean {
  return latest === requestId;
}
