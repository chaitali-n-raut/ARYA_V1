import { studentService } from './studentService';
import { placementService } from './placementService';

let inflight: Promise<void> | null = null;

/**
 * Loads the signed-in user's server data (students, drives, applications, notifications).
 * Must run after EVERY successful sign-in/registration - not only on page start - otherwise a fresh login
 * shows empty dashboards until the page is refreshed. Concurrent calls share one request.
 */
export function loadWorkspaceData(): Promise<void> {
  if (!inflight) {
    inflight = Promise.all([studentService.load(), placementService.load()])
      .then(() => undefined)
      .finally(() => { inflight = null; });
  }
  return inflight;
}

/** Drops all cached records on sign-out so the next account never sees the previous account's data. */
export function clearWorkspaceData(): void {
  studentService.removeAll();
  placementService.clear();
}
