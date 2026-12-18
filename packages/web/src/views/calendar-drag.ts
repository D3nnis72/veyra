export const CALENDAR_START_HOUR = 0;
export const CALENDAR_END_HOUR = 24;
export const CALENDAR_DEFAULT_SCROLL_HOUR = 7;
export const CALENDAR_HOUR_HEIGHT = 60;
export const CALENDAR_TOTAL_MINUTES = (CALENDAR_END_HOUR - CALENDAR_START_HOUR) * 60;
export const CALENDAR_GRID_HEIGHT = (CALENDAR_END_HOUR - CALENDAR_START_HOUR) * CALENDAR_HOUR_HEIGHT;

export const SNAP_MINUTES = 5;
export const MIN_RESIZE_MINUTES = 5;
export const MIN_CREATE_MINUTES = 15;
export const CLICK_CREATE_DURATION_MINUTES = 60;
export const DRAG_THRESHOLD_PX = 5;

export function snapMinutes(rawMinutes: number, step = SNAP_MINUTES): number {
  return Math.round(rawMinutes / step) * step;
}

export function clampGridMinutes(minutes: number): number {
  return Math.max(0, Math.min(CALENDAR_TOTAL_MINUTES, minutes));
}

export function yPxToGridMinutes(yPx: number, snapStep = SNAP_MINUTES): number {
  const raw = (yPx / CALENDAR_HOUR_HEIGHT) * 60;
  return clampGridMinutes(snapMinutes(raw, snapStep));
}

export function gridMinutesToLocalIso(dateStr: string, minutesFromStartHour: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const totalMinutesFromMidnight = CALENDAR_START_HOUR * 60 + Math.round(minutesFromStartHour);
  const hours = Math.floor(totalMinutesFromMidnight / 60);
  const mins = totalMinutesFromMidnight % 60;
  return new Date(y, m - 1, d, hours, mins, 0, 0).toISOString();
}

export function formatGridMinutesHHMM(minutesFromStartHour: number): string {
  const total = CALENDAR_START_HOUR * 60 + Math.round(minutesFromStartHour);
  if (total >= 24 * 60) return '24:00';
  const clamped = Math.max(0, total);
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function parseHHMMToGridMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const h = Number.parseInt(match[1], 10);
  const m = Number.parseInt(match[2], 10);
  if (h === 24 && m === 0) return 24 * 60 - CALENDAR_START_HOUR * 60;
  if (h < 0 || h > 23 || m < 0 || m > 59) return null;
  return h * 60 + m - CALENDAR_START_HOUR * 60;
}

export function computeResizeBounds(params: {
  edge: 'top' | 'bottom';
  origStartMin: number;
  origEndMin: number;
  pointerMin: number;
  minSpan?: number;
  maxEndMin?: number;
}): { startMin: number; endMin: number } {
  const minSpan = params.minSpan ?? MIN_RESIZE_MINUTES;
  const maxEnd = params.maxEndMin ?? CALENDAR_TOTAL_MINUTES;
  if (params.edge === 'top') {
    const startMin = clampGridMinutes(Math.min(params.pointerMin, params.origEndMin - minSpan));
    return { startMin, endMin: params.origEndMin };
  }
  const clampedPointer = Math.min(params.pointerMin, maxEnd);
  const endMin = clampGridMinutes(Math.max(clampedPointer, params.origStartMin + minSpan));
  return { startMin: params.origStartMin, endMin };
}

export function computeMoveBounds(params: {
  origStartMin: number;
  origEndMin: number;
  deltaMinutes: number;
}): { startMin: number; endMin: number } {
  const duration = Math.max(MIN_RESIZE_MINUTES, params.origEndMin - params.origStartMin);
  const snappedDelta = snapMinutes(params.deltaMinutes);
  let startMin = params.origStartMin + snappedDelta;
  startMin = Math.max(0, Math.min(CALENDAR_TOTAL_MINUTES - duration, startMin));
  return { startMin, endMin: startMin + duration };
}

export function computeCreateRange(anchorMin: number, currentMin: number): {
  startMin: number;
  endMin: number;
} {
  const low = clampGridMinutes(Math.min(anchorMin, currentMin));
  const high = clampGridMinutes(Math.max(anchorMin, currentMin));
  if (high - low < MIN_CREATE_MINUTES) {
    const endMin = Math.min(CALENDAR_TOTAL_MINUTES, low + MIN_CREATE_MINUTES);
    const startMin = Math.max(0, endMin - MIN_CREATE_MINUTES);
    return { startMin, endMin };
  }
  return { startMin: low, endMin: high };
}

export function isSlotInPast(dateStr: string, endMin: number, now = new Date()): boolean {
  const endMs = Date.parse(gridMinutesToLocalIso(dateStr, endMin));
  return !Number.isNaN(endMs) && endMs <= now.getTime();
}
