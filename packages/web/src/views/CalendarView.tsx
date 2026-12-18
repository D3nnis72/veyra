import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { Block, CalendarEvent, ProjectWithStats } from '@veyra/core/types';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Video,
  X,
} from 'lucide-react';
import {
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type CalendarSessionItem, apiClient } from '../api/client';
import { invalidateBlockRelated, useCalendarQuery } from '../api/queries';
import { useAppShell } from '../app/AppShellContext';
import { Button } from '../components/Button';
import {
  useBlockContextMenu,
  useMeetingContextMenu,
  useSessionContextMenu,
} from '../components/entityMenus';
import {
  addDaysDateString,
  formatDuration,
  formatLocalTime,
  formatShortDate,
  getProjectAccentStyle,
  getTodayDateString,
} from '../components/icons';
import { CalendarSlotModal, type CalendarSlotTarget } from './CalendarSlotModal';
import {
  CALENDAR_DEFAULT_SCROLL_HOUR,
  CALENDAR_END_HOUR,
  CALENDAR_GRID_HEIGHT,
  CALENDAR_HOUR_HEIGHT,
  CALENDAR_START_HOUR,
  CALENDAR_TOTAL_MINUTES,
  CLICK_CREATE_DURATION_MINUTES,
  DRAG_THRESHOLD_PX,
  computeCreateRange,
  computeMoveBounds,
  computeResizeBounds,
  formatGridMinutesHHMM,
  gridMinutesToLocalIso,
  isSlotInPast,
  yPxToGridMinutes,
} from './calendar-drag';

function getMondayOfDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const day = dt.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  return addDaysDateString(dateStr, diff);
}

function formatDayColumnLabel(dateStr: string): { weekday: string; dayNum: string } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const weekday = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(
    dt,
  );
  return { weekday, dayNum: String(d) };
}

function toLocalDateStr(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return getTodayDateString(dt);
}

function getDayWindowMs(dateStr: string): { startMs: number; endMs: number } {
  const [y, m, d] = dateStr.split('-').map(Number);
  const startMs = new Date(y, m - 1, d, CALENDAR_START_HOUR, 0, 0, 0).getTime();
  const endMs = startMs + CALENDAR_TOTAL_MINUTES * 60_000;
  return { startMs, endMs };
}

type PositionedItem =
  | {
      kind: 'session';
      id: string;
      startMin: number;
      endMin: number;
      session: CalendarSessionItem;
    }
  | {
      kind: 'planned';
      id: string;
      startMin: number;
      endMin: number;
      block: Block;
    }
  | {
      kind: 'meeting';
      id: string;
      startMin: number;
      endMin: number;
      event: CalendarEvent;
    };

interface LayoutItem {
  item: PositionedItem;
  col: number;
  colCount: number;
}

type DragInteraction =
  | {
      kind: 'resize-session';
      session: CalendarSessionItem;
      date: string;
      edge: 'top' | 'bottom';
      origStartMin: number;
      origEndMin: number;
      startMin: number;
      endMin: number;
      pointerStartX: number;
      pointerStartY: number;
      activated: boolean;
    }
  | {
      kind: 'move-session';
      session: CalendarSessionItem;
      origDate: string;
      date: string;
      origStartMin: number;
      origEndMin: number;
      startMin: number;
      endMin: number;
      pointerStartX: number;
      pointerStartY: number;
      activated: boolean;
    }
  | {
      kind: 'resize-planned';
      block: Block;
      date: string;
      edge: 'top' | 'bottom';
      origStartMin: number;
      origEndMin: number;
      startMin: number;
      endMin: number;
      pointerStartX: number;
      pointerStartY: number;
      activated: boolean;
    }
  | {
      kind: 'move-planned';
      block: Block;
      origDate: string;
      date: string;
      origStartMin: number;
      origEndMin: number;
      startMin: number;
      endMin: number;
      pointerStartX: number;
      pointerStartY: number;
      activated: boolean;
    }
  | {
      kind: 'create-slot';
      date: string;
      anchorMin: number;
      startMin: number;
      endMin: number;
      pointerStartX: number;
      pointerStartY: number;
      activated: boolean;
    };

function computeOverlapLayout(items: PositionedItem[]): LayoutItem[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => a.startMin - b.startMin || b.endMin - a.endMin);
  const result: LayoutItem[] = [];

  let cluster: PositionedItem[] = [];
  let clusterEnd = -Infinity;

  const flushCluster = () => {
    if (cluster.length === 0) return;
    const colEnds: number[] = [];
    const placed: Array<{ item: PositionedItem; col: number }> = [];

    for (const item of cluster) {
      let col = colEnds.findIndex((end) => end <= item.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.endMin);
      } else {
        colEnds[col] = item.endMin;
      }
      placed.push({ item, col });
    }

    const colCount = Math.max(1, colEnds.length);
    for (const p of placed) {
      result.push({ item: p.item, col: p.col, colCount });
    }
    cluster = [];
    clusterEnd = -Infinity;
  };

  for (const item of sorted) {
    if (cluster.length > 0 && item.startMin >= clusterEnd) {
      flushCluster();
    }
    cluster.push(item);
    clusterEnd = Math.max(clusterEnd, item.endMin);
  }
  flushCluster();
  return result;
}

export function CalendarView() {
  const queryClient = useQueryClient();
  const {
    activeDrawer,
    projects: shellProjects,
    goals: shellGoals,
    openBlockDrawer,
    openMeetingDrawer,
    openSessionDrawer,
  } = useAppShell();
  const blockMenu = useBlockContextMenu();
  const meetingMenu = useMeetingContextMenu();
  const sessionMenu = useSessionContextMenu();

  const todayStr = getTodayDateString();
  const currentMonday = useMemo(() => getMondayOfDate(todayStr), [todayStr]);
  const [weekStart, setWeekStart] = useState<string>(currentMonday);
  const [showWeekend, setShowWeekend] = useState(false);

  const dayCount = showWeekend ? 7 : 5;
  const weekEnd = useMemo(
    () => addDaysDateString(weekStart, dayCount - 1),
    [weekStart, dayCount],
  );
  const dayDates = useMemo(
    () => Array.from({ length: dayCount }, (_, i) => addDaysDateString(weekStart, i)),
    [weekStart, dayCount],
  );

  const calendarQuery = useCalendarQuery(weekStart, weekEnd);
  const data = calendarQuery.data;

  // Slot creation modal state (drag-to-create or click)
  const [slotTarget, setSlotTarget] = useState<CalendarSlotTarget | null>(null);
  const [conflictBanner, setConflictBanner] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragInteraction | null>(null);
  const dragRef = useRef<DragInteraction | null>(null);
  dragRef.current = drag;
  const suppressNextClickRef = useRef(false);
  const gridColumnsRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = CALENDAR_DEFAULT_SCROLL_HOUR * CALENDAR_HOUR_HEIGHT;
    }
  }, []);

  const trimSessionMutation = useMutation({
    mutationFn: (args: { sessionId: string; blockId: string; startedAt: string; endedAt: string }) =>
      apiClient.trimSession(args.sessionId, {
        startedAt: args.startedAt,
        endedAt: args.endedAt,
      }),
    onSuccess: (_res, vars) => {
      setConflictBanner(null);
      invalidateBlockRelated(queryClient, vars.blockId);
    },
    onError: (err) => {
      setConflictBanner(err instanceof Error ? err.message : 'Could not update session time');
    },
  });

  const adjustActiveStartMutation = useMutation({
    mutationFn: (startedAt: string) => apiClient.updateFocusStartTime(startedAt),
    onSuccess: () => {
      setConflictBanner(null);
      invalidateBlockRelated(queryClient);
    },
    onError: (err) => {
      setConflictBanner(err instanceof Error ? err.message : 'Could not adjust active start time');
    },
  });

  const pauseRunningMutation = useMutation({
    mutationFn: (endedAt: string) => apiClient.pauseFocus(undefined, endedAt),
    onSuccess: () => {
      setConflictBanner(null);
      invalidateBlockRelated(queryClient);
    },
    onError: (err) => {
      setConflictBanner(err instanceof Error ? err.message : 'Could not pause session at that time');
    },
  });

  const movePlannedMutation = useMutation({
    mutationFn: (args: {
      blockId: string;
      scheduledDate: string;
      plannedStartAt: string;
      plannedEndAt: string;
    }) =>
      apiClient.moveBlock(args.blockId, {
        bucket: 'scheduled',
        scheduledDate: args.scheduledDate,
        plannedStartAt: args.plannedStartAt,
        plannedEndAt: args.plannedEndAt,
      }),
    onSuccess: (_res, vars) => {
      setConflictBanner(null);
      invalidateBlockRelated(queryClient, vars.blockId);
    },
    onError: (err) => {
      setConflictBanner(err instanceof Error ? err.message : 'Could not move planned block');
    },
  });

  const syncMutation = useMutation({
    mutationFn: () => apiClient.syncEvents(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
      void queryClient.invalidateQueries({ queryKey: ['events'] });
      void queryClient.invalidateQueries({ queryKey: ['today'] });
      void queryClient.invalidateQueries({ queryKey: ['plan'] });
    },
  });

  // Live "Now" line minute offset
  const [nowMinutes, setNowMinutes] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes() - CALENDAR_START_HOUR * 60;
  });

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setNowMinutes(now.getHours() * 60 + now.getMinutes() - CALENDAR_START_HOUR * 60);
    };
    const id = window.setInterval(tick, 30_000);
    return () => window.clearInterval(id);
  }, []);

  const projectsList = data?.projects ?? shellProjects;
  const goalsList = data?.goals ?? shellGoals;

  const projectsById = useMemo(() => {
    const map = new Map<string, ProjectWithStats>();
    for (const p of projectsList) {
      map.set(p.id, p);
    }
    return map;
  }, [projectsList]);

  const itemsByDay = useMemo(() => {
    const map = new Map<string, PositionedItem[]>();
    const dayWindows = dayDates.map((d) => ({ date: d, ...getDayWindowMs(d) }));
    for (const d of dayDates) map.set(d, []);

    const nowMs = Date.now();
    // Touch nowMinutes so active sessions refresh on the 30s ticker
    void nowMinutes;

    const pushIntervalAcrossDays = (
      startIso: string,
      endMsRaw: number,
      minSpanMinutes: number,
      buildItem: (startMin: number, endMin: number) => PositionedItem,
    ) => {
      const startMs = Date.parse(startIso);
      if (Number.isNaN(startMs) || Number.isNaN(endMsRaw)) return;
      const effectiveEndMs = Math.max(startMs + minSpanMinutes * 60_000, endMsRaw);
      for (const win of dayWindows) {
        if (effectiveEndMs <= win.startMs || startMs >= win.endMs) continue;
        const clampedStartMin = Math.max(0, (startMs - win.startMs) / 60_000);
        const clampedEndMin = Math.min(
          CALENDAR_TOTAL_MINUTES,
          Math.max(clampedStartMin + minSpanMinutes, (effectiveEndMs - win.startMs) / 60_000),
        );
        map.get(win.date)?.push(buildItem(clampedStartMin, clampedEndMin));
      }
    };

    for (const session of data?.sessions ?? []) {
      const endMs = session.endedAt ? Date.parse(session.endedAt) : nowMs;
      pushIntervalAcrossDays(session.startedAt, endMs, 15, (startMin, endMin) => ({
        kind: 'session',
        id: session.id,
        startMin,
        endMin,
        session,
      }));
    }

    for (const block of data?.plannedBlocks ?? []) {
      if (!block.plannedStartAt || !block.plannedEndAt) continue;
      pushIntervalAcrossDays(
        block.plannedStartAt,
        Date.parse(block.plannedEndAt),
        20,
        (startMin, endMin) => ({
          kind: 'planned',
          id: block.id,
          startMin,
          endMin,
          block,
        }),
      );
    }

    for (const ev of data?.events ?? []) {
      pushIntervalAcrossDays(ev.startAt, Date.parse(ev.endAt), 20, (startMin, endMin) => ({
        kind: 'meeting',
        id: ev.id,
        startMin,
        endMin,
        event: ev,
      }));
    }

    return map;
  }, [data, dayDates, nowMinutes]);

  const getPointerGridCoords = useCallback(
    (clientX: number, clientY: number, fallbackDate: string): { date: string; minutes: number } => {
      const container = gridColumnsRef.current;
      if (!container) return { date: fallbackDate, minutes: 0 };
      const rect = container.getBoundingClientRect();
      const relX = Math.max(0, Math.min(rect.width - 1, clientX - rect.left));
      const colWidth = rect.width / dayDates.length;
      const colIdx = Math.max(0, Math.min(dayDates.length - 1, Math.floor(relX / colWidth)));
      const minutes = yPxToGridMinutes(clientY - rect.top);
      return { date: dayDates[colIdx] ?? fallbackDate, minutes };
    },
    [dayDates],
  );

  const commitDrag = useCallback(
    (finalDrag: DragInteraction) => {
      if (finalDrag.kind === 'create-slot') {
        if (!finalDrag.activated) {
          // Single click: 60m slot anchored at nearest 15m mark
          const snappedStart = Math.max(
            0,
            Math.min(
              CALENDAR_TOTAL_MINUTES - CLICK_CREATE_DURATION_MINUTES,
              Math.floor(finalDrag.anchorMin / 15) * 15,
            ),
          );
          setSlotTarget({
            date: finalDrag.date,
            startMin: snappedStart,
            endMin: Math.min(CALENDAR_TOTAL_MINUTES, snappedStart + CLICK_CREATE_DURATION_MINUTES),
          });
          return;
        }
        setSlotTarget({
          date: finalDrag.date,
          startMin: finalDrag.startMin,
          endMin: finalDrag.endMin,
        });
        return;
      }

      if (!finalDrag.activated) return;

      if (finalDrag.kind === 'resize-session') {
        const { session, date, edge, startMin, endMin, origStartMin, origEndMin } = finalDrag;
        if (startMin === origStartMin && endMin === origEndMin) return;

        if (!session.endedAt) {
          if (edge === 'top') {
            adjustActiveStartMutation.mutate(gridMinutesToLocalIso(date, startMin));
          } else {
            const nextEndIso = gridMinutesToLocalIso(date, endMin);
            if (Date.parse(nextEndIso) < Date.now()) {
              pauseRunningMutation.mutate(nextEndIso);
            }
          }
          return;
        }

        trimSessionMutation.mutate({
          sessionId: session.id,
          blockId: session.blockId,
          startedAt: gridMinutesToLocalIso(date, startMin),
          endedAt: gridMinutesToLocalIso(date, endMin),
        });
        return;
      }

      if (finalDrag.kind === 'move-session') {
        const { session, date, origDate, startMin, endMin, origStartMin, origEndMin } = finalDrag;
        if (date === origDate && startMin === origStartMin && endMin === origEndMin) return;
        trimSessionMutation.mutate({
          sessionId: session.id,
          blockId: session.blockId,
          startedAt: gridMinutesToLocalIso(date, startMin),
          endedAt: gridMinutesToLocalIso(date, endMin),
        });
        return;
      }

      if (finalDrag.kind === 'resize-planned' || finalDrag.kind === 'move-planned') {
        const { block, date, startMin, endMin, origStartMin, origEndMin } = finalDrag;
        const origDate =
          finalDrag.kind === 'move-planned' ? finalDrag.origDate : finalDrag.date;
        if (date === origDate && startMin === origStartMin && endMin === origEndMin) return;
        movePlannedMutation.mutate({
          blockId: block.id,
          scheduledDate: date,
          plannedStartAt: gridMinutesToLocalIso(date, startMin),
          plannedEndAt: gridMinutesToLocalIso(date, endMin),
        });
      }
    },
    [
      adjustActiveStartMutation,
      pauseRunningMutation,
      trimSessionMutation,
      movePlannedMutation,
    ],
  );

  useEffect(() => {
    if (!drag) return;

    const onPointerMove = (e: PointerEvent) => {
      const current = dragRef.current;
      if (!current) return;

      const dist = Math.hypot(
        e.clientX - current.pointerStartX,
        e.clientY - current.pointerStartY,
      );
      const activated = current.activated || dist >= DRAG_THRESHOLD_PX;
      if (!activated) return;

      if (current.kind === 'create-slot') {
        const { minutes } = getPointerGridCoords(e.clientX, e.clientY, current.date);
        const range = computeCreateRange(current.anchorMin, minutes);
        setDrag({ ...current, activated: true, startMin: range.startMin, endMin: range.endMin });
        return;
      }

      if (current.kind === 'resize-session') {
        const { minutes } = getPointerGridCoords(e.clientX, e.clientY, current.date);
        const isRunning = !current.session.endedAt;
        const maxEndMin = isRunning
          ? Math.max(current.origStartMin + 5, nowMinutes)
          : CALENDAR_TOTAL_MINUTES;
        const bounds = computeResizeBounds({
          edge: current.edge,
          origStartMin: current.origStartMin,
          origEndMin: current.origEndMin,
          pointerMin: minutes,
          maxEndMin,
        });
        setDrag({ ...current, activated: true, ...bounds });
        return;
      }

      if (current.kind === 'resize-planned') {
        const { minutes } = getPointerGridCoords(e.clientX, e.clientY, current.date);
        const bounds = computeResizeBounds({
          edge: current.edge,
          origStartMin: current.origStartMin,
          origEndMin: current.origEndMin,
          pointerMin: minutes,
        });
        setDrag({ ...current, activated: true, ...bounds });
        return;
      }

      if (current.kind === 'move-session' || current.kind === 'move-planned') {
        const { date } = getPointerGridCoords(e.clientX, e.clientY, current.date);
        const deltaMin = ((e.clientY - current.pointerStartY) / CALENDAR_HOUR_HEIGHT) * 60;
        const bounds = computeMoveBounds({
          origStartMin: current.origStartMin,
          origEndMin: current.origEndMin,
          deltaMinutes: deltaMin,
        });
        setDrag({ ...current, activated: true, date, ...bounds });
      }
    };

    const onPointerUp = () => {
      const finished = dragRef.current;
      setDrag(null);
      if (!finished) return;
      if (finished.activated) {
        suppressNextClickRef.current = true;
        window.setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 0);
      }
      commitDrag(finished);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDrag(null);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [Boolean(drag), getPointerGridCoords, commitDrag, nowMinutes]);

  const startEmptyColumnPointerDown = (
    e: ReactPointerEvent<HTMLDivElement>,
    dateStr: string,
  ) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-calendar-item="true"]')) return;
    setConflictBanner(null);
    const { minutes } = getPointerGridCoords(e.clientX, e.clientY, dateStr);
    const initial = computeCreateRange(minutes, minutes);
    setDrag({
      kind: 'create-slot',
      date: dateStr,
      anchorMin: minutes,
      startMin: initial.startMin,
      endMin: initial.endMin,
      pointerStartX: e.clientX,
      pointerStartY: e.clientY,
      activated: false,
    });
  };

  const hours = useMemo(
    () =>
      Array.from(
        { length: CALENDAR_END_HOUR - CALENDAR_START_HOUR },
        (_, i) => CALENDAR_START_HOUR + i,
      ),
    [],
  );

  const isCurrentWeek = weekStart === currentMonday;
  const rangeLabel = `${formatShortDate(weekStart)} – ${formatShortDate(weekEnd)}`;
  const showNowLine = nowMinutes >= 0 && nowMinutes <= CALENDAR_TOTAL_MINUTES;
  const nowTopPx = (nowMinutes / 60) * CALENDAR_HOUR_HEIGHT;

  const dayMeetingsForModal = useMemo(() => {
    if (!slotTarget) return [];
    return (data?.events ?? []).filter((ev) => toLocalDateStr(ev.startAt) === slotTarget.date);
  }, [data?.events, slotTarget]);

  const canLogMeeting = useCallback(
    (ev: CalendarEvent): boolean => {
      const mStart = Date.parse(ev.startAt);
      const mEnd = Date.parse(ev.endAt);
      if (Number.isNaN(mStart) || Number.isNaN(mEnd) || mEnd > Date.now()) return false;
      const sessions = data?.sessions ?? [];
      return !sessions.some((s) => {
        const sStart = Date.parse(s.startedAt);
        const sEnd = s.endedAt ? Date.parse(s.endedAt) : Date.now();
        return sStart < mEnd && mStart < sEnd;
      });
    },
    [data?.sessions],
  );

  return (
    <div className={`h-full flex flex-col bg-[#131313] ${drag?.activated ? 'select-none' : ''}`}>
      {/* Top Toolbar + Quiet Legend */}
      <header className="shrink-0 flex items-center justify-between gap-4 px-6 py-3.5 border-b border-[#2A2A2A]/80 flex-wrap">
        <div className="flex items-center gap-3 flex-wrap">
          <h1 className="font-display text-[22px] font-semibold text-[#EDEDED]">Calendar</h1>

          <div className="inline-flex items-center rounded-[8px] bg-[#1C1C1C] border border-[#2A2A2A] p-0.5">
            <button
              type="button"
              aria-label="Previous week"
              onClick={() => setWeekStart((w) => addDaysDateString(w, -7))}
              className="h-7 w-7 rounded-[6px] inline-flex items-center justify-center text-[#9A9A9A] hover:text-[#EDEDED] hover:bg-[#262626]"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              onClick={() => setWeekStart(currentMonday)}
              className="h-7 px-2.5 rounded-[6px] text-[12.5px] font-medium text-[#EDEDED] hover:bg-[#262626] tabular-nums"
            >
              {isCurrentWeek ? `This Week · ${rangeLabel}` : rangeLabel}
            </button>
            <button
              type="button"
              aria-label="Next week"
              onClick={() => setWeekStart((w) => addDaysDateString(w, 7))}
              className="h-7 w-7 rounded-[6px] inline-flex items-center justify-center text-[#9A9A9A] hover:text-[#EDEDED] hover:bg-[#262626]"
            >
              <ChevronRight size={14} />
            </button>
          </div>

          {/* Quiet Legend: Done (logged) vs Planned vs Meeting */}
          <div
            aria-label="Calendar legend"
            className="flex items-center gap-3.5 pl-1 text-[11.5px] text-[#9A9A9A]"
          >
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-[4px] bg-[#1F2759] border border-[#3B4BD8] inline-flex items-center justify-center text-[#AEB8FF]">
                <Check size={9} strokeWidth={2.75} />
              </span>
              <span>Done (logged)</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-[4px] bg-[#171A30] border border-dashed border-[#3B4BD8]" />
              <span>Planned</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-[4px] bg-[#181818] border border-[#2A2A2A] inline-flex items-center justify-center text-[#9A9A9A]">
                <Video size={8} />
              </span>
              <span>Meeting</span>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            leftIcon={
              <RefreshCw size={12} className={syncMutation.isPending ? 'animate-spin' : ''} />
            }
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
          >
            Sync
          </Button>
          <Button
            variant={showWeekend ? 'accent-soft' : 'secondary'}
            size="sm"
            onClick={() => setShowWeekend((v) => !v)}
          >
            {showWeekend ? 'Mon–Sun' : 'Mon–Fri'}
          </Button>
        </div>
      </header>

      {/* Dismissible Overlap / Mutation Conflict Banner */}
      {conflictBanner ? (
        <div
          role="alert"
          className="shrink-0 mx-6 mt-2.5 px-3 py-2 rounded-[8px] bg-[#3D1A2B]/70 border border-[#EC659B]/45 text-[12px] text-[#FFD0E2] flex items-center justify-between gap-3"
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <AlertTriangle size={13} className="text-[#FF9EC5] shrink-0" />
            <span className="truncate">{conflictBanner}</span>
          </span>
          <button
            type="button"
            aria-label="Dismiss error"
            onClick={() => setConflictBanner(null)}
            className="text-[#FF9EC5] hover:text-white shrink-0"
          >
            <X size={13} />
          </button>
        </div>
      ) : null}

      {/* Day Header Row */}
      <div className="shrink-0 flex border-b border-[#2A2A2A] bg-[#131313] pr-2">
        <div className="w-16 shrink-0" />
        <div
          className="flex-1 grid"
          style={{ gridTemplateColumns: `repeat(${dayCount}, minmax(130px, 1fr))` }}
        >
          {dayDates.map((dateStr) => {
            const { weekday, dayNum } = formatDayColumnLabel(dateStr);
            const isToday = dateStr === todayStr;
            return (
              <div
                key={dateStr}
                className="px-3 py-2.5 border-l border-[#2A2A2A]/70 flex items-center gap-2"
              >
                <span
                  className={`text-[12px] font-medium ${
                    isToday ? 'text-[#AEB8FF]' : 'text-[#9A9A9A]'
                  }`}
                >
                  {weekday}
                </span>
                <span
                  className={[
                    'text-[12.5px] font-semibold tabular-nums inline-flex items-center justify-center',
                    isToday
                      ? 'w-6 h-6 rounded-full bg-[#3B4BD8] text-white'
                      : 'text-[#EDEDED]',
                  ].join(' ')}
                >
                  {dayNum}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Scrollable Weekly Time Grid */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto overflow-x-auto pt-3 pb-6"
      >
        <div className="flex relative" style={{ height: `${CALENDAR_GRID_HEIGHT}px` }}>
          {/* Hour Ruler */}
          <div className="w-16 shrink-0 relative select-none bg-[#131313]">
            {hours.map((hour, idx) => (
              <div
                key={hour}
                style={{ top: `${idx * CALENDAR_HOUR_HEIGHT}px`, height: `${CALENDAR_HOUR_HEIGHT}px` }}
                className="absolute inset-x-0 pr-2.5 flex items-start justify-end"
              >
                <span className="-mt-2 text-[11px] text-[#6E6E6E] tabular-nums">
                  {String(hour).padStart(2, '0')}:00
                </span>
              </div>
            ))}
            <div
              style={{ top: `${hours.length * CALENDAR_HOUR_HEIGHT}px` }}
              className="absolute inset-x-0 pr-2.5 flex items-start justify-end"
            >
              <span className="-mt-2 text-[11px] text-[#6E6E6E] tabular-nums">24:00</span>
            </div>
          </div>

          {/* Day Columns */}
          <div
            ref={gridColumnsRef}
            className="flex-1 grid relative"
            style={{ gridTemplateColumns: `repeat(${dayCount}, minmax(130px, 1fr))` }}
          >
            {dayDates.map((dateStr) => {
              const isToday = dateStr === todayStr;
              const layoutItems = computeOverlapLayout(itemsByDay.get(dateStr) ?? []);

              const createPreview =
                drag?.activated && drag.kind === 'create-slot' && drag.date === dateStr
                  ? drag
                  : null;
              const movePreview =
                drag?.activated &&
                (drag.kind === 'move-session' || drag.kind === 'move-planned') &&
                drag.date === dateStr
                  ? drag
                  : null;

              return (
                <div
                  key={dateStr}
                  data-day-column={dateStr}
                  onPointerDown={(e) => startEmptyColumnPointerDown(e, dateStr)}
                  className={`relative border-l border-[#2A2A2A]/70 cursor-crosshair ${
                    isToday ? 'bg-[#171717]/35' : ''
                  }`}
                >
                  {/* Hour guide rows */}
                  {hours.map((hour, idx) => (
                    <div
                      key={hour}
                      style={{
                        top: `${idx * CALENDAR_HOUR_HEIGHT}px`,
                        height: `${CALENDAR_HOUR_HEIGHT}px`,
                      }}
                      className="absolute inset-x-0 border-b border-[#2A2A2A]/45 hover:bg-white/[0.02] transition-colors pointer-events-none"
                    />
                  ))}

                  {/* Drag-to-Create Selection Preview */}
                  {createPreview ? (
                    <div
                      aria-label="New calendar slot preview"
                      style={{
                        top: `${(createPreview.startMin / 60) * CALENDAR_HOUR_HEIGHT + 1}px`,
                        height: `${Math.max(
                          20,
                          ((createPreview.endMin - createPreview.startMin) / 60) *
                            CALENDAR_HOUR_HEIGHT -
                            2,
                        )}px`,
                      }}
                      className={`absolute inset-x-1 z-30 rounded-[7px] border px-2.5 py-1 pointer-events-none flex flex-col justify-between ${
                        isSlotInPast(dateStr, createPreview.endMin)
                          ? 'bg-[#1F2759]/80 border-[#5566F2]'
                          : 'bg-[#171A30]/80 border-dashed border-[#5566F2]'
                      }`}
                    >
                      <span className="text-[11px] font-medium text-[#D6DCFF] tabular-nums">
                        {formatGridMinutesHHMM(createPreview.startMin)} –{' '}
                        {formatGridMinutesHHMM(createPreview.endMin)} ·{' '}
                        {formatDuration(createPreview.endMin - createPreview.startMin)}
                      </span>
                      <span className="text-[10px] text-[#AEB8FF]">
                        {isSlotInPast(dateStr, createPreview.endMin) ? 'Log session' : 'Plan slot'}
                      </span>
                    </div>
                  ) : null}

                  {/* Move Ghost Preview */}
                  {movePreview ? (
                    <div
                      aria-label="Move preview"
                      style={{
                        top: `${(movePreview.startMin / 60) * CALENDAR_HOUR_HEIGHT + 1}px`,
                        height: `${Math.max(
                          24,
                          ((movePreview.endMin - movePreview.startMin) / 60) *
                            CALENDAR_HOUR_HEIGHT -
                            2,
                        )}px`,
                      }}
                      className={`absolute inset-x-1 z-30 rounded-[7px] border px-2.5 py-1 pointer-events-none shadow-[var(--shadow-float)] ${
                        movePreview.kind === 'move-session'
                          ? 'bg-[#1F2759]/90 border-[#5566F2]'
                          : 'bg-[#171A30]/90 border-dashed border-[#5566F2]'
                      }`}
                    >
                      <div className="text-[11px] font-medium text-[#EDEDED] truncate">
                        {movePreview.kind === 'move-session'
                          ? movePreview.session.blockTitle
                          : movePreview.block.title}
                      </div>
                      <div className="text-[10.5px] text-[#AEB8FF] tabular-nums">
                        {formatGridMinutesHHMM(movePreview.startMin)} –{' '}
                        {formatGridMinutesHHMM(movePreview.endMin)} ·{' '}
                        {formatDuration(movePreview.endMin - movePreview.startMin)}
                      </div>
                    </div>
                  ) : null}

                  {/* Crisp #3B4BD8 Now Line */}
                  {isToday && showNowLine ? (
                    <div
                      aria-label="Current time"
                      style={{ top: `${nowTopPx}px` }}
                      className="absolute inset-x-0 z-20 pointer-events-none flex items-center"
                    >
                      <span className="-ml-1 w-2 h-2 rounded-full bg-[#3B4BD8] shrink-0" />
                      <div className="flex-1 h-[1.5px] bg-[#3B4BD8]" />
                    </div>
                  ) : null}

                  {/* Calendar Items */}
                  {layoutItems.map(({ item, col, colCount }) => {
                    const isResizingThis =
                      drag?.activated &&
                      ((drag.kind === 'resize-session' &&
                        item.kind === 'session' &&
                        drag.session.id === item.id) ||
                        (drag.kind === 'resize-planned' &&
                          item.kind === 'planned' &&
                          drag.block.id === item.id));

                    const isMovingThis =
                      drag?.activated &&
                      ((drag.kind === 'move-session' &&
                        item.kind === 'session' &&
                        drag.session.id === item.id) ||
                        (drag.kind === 'move-planned' &&
                          item.kind === 'planned' &&
                          drag.block.id === item.id));

                    const displayStartMin = isResizingThis ? drag.startMin : item.startMin;
                    const displayEndMin = isResizingThis ? drag.endMin : item.endMin;

                    const topPx = (displayStartMin / 60) * CALENDAR_HOUR_HEIGHT;
                    const heightPx = Math.max(
                      24,
                      ((displayEndMin - displayStartMin) / 60) * CALENDAR_HOUR_HEIGHT - 2,
                    );
                    const widthPct = 100 / colCount;
                    const leftPct = col * widthPct;
                    const isTall = heightPx >= 48;
                    const padY = isTall ? 'py-2' : heightPx < 30 ? 'py-1' : 'py-1.5';
                    const padX = isTall ? 'px-3' : 'px-2.5';
                    const showMeta = heightPx >= 40;

                    if (item.kind === 'session') {
                      const session = item.session;
                      const isRunning = !session.endedAt;
                      const project = projectsById.get(session.projectId);
                      const accent = getProjectAccentStyle(project?.color);
                      const isSelected =
                        activeDrawer?.kind === 'session' && activeDrawer.sessionId === session.id;
                      const mins = Math.max(1, Math.round(displayEndMin - displayStartMin));

                      return (
                        <div
                          key={`session-${session.id}`}
                          data-calendar-item="true"
                          role="button"
                          tabIndex={0}
                          onPointerDown={(e) => {
                            if (e.button !== 0 || isRunning) return;
                            e.stopPropagation();
                            setConflictBanner(null);
                            setDrag({
                              kind: 'move-session',
                              session,
                              origDate: dateStr,
                              date: dateStr,
                              origStartMin: item.startMin,
                              origEndMin: item.endMin,
                              startMin: item.startMin,
                              endMin: item.endMin,
                              pointerStartX: e.clientX,
                              pointerStartY: e.clientY,
                              activated: false,
                            });
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (suppressNextClickRef.current) return;
                            openSessionDrawer(session.id);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openSessionDrawer(session.id);
                            }
                          }}
                          onContextMenu={(e) => {
                            const { minutes } = getPointerGridCoords(
                              e.clientX,
                              e.clientY,
                              dateStr,
                            );
                            const clampedSplitMin = Math.max(
                              item.startMin + 5,
                              Math.min(item.endMin - 5, minutes),
                            );
                            sessionMenu.open(e, {
                              sessionId: session.id,
                              blockId: session.blockId,
                              title: session.blockTitle,
                              isRunning,
                              splitAtIso:
                                !isRunning && item.endMin - item.startMin >= 10
                                  ? gridMinutesToLocalIso(dateStr, clampedSplitMin)
                                  : undefined,
                            });
                          }}
                          style={{
                            top: `${topPx + 1}px`,
                            height: `${heightPx}px`,
                            left: `calc(${leftPct}% + 3px)`,
                            width: `calc(${widthPct}% - 6px)`,
                            backgroundColor: accent.badgeBg,
                            borderColor: isSelected || isResizingThis ? accent.hex : accent.border,
                            boxShadow:
                              isSelected || isResizingThis
                                ? `0 0 0 2px ${accent.hex}`
                                : undefined,
                          }}
                          className={`group absolute ${isResizingThis ? 'z-30' : 'z-10'} ${
                            isMovingThis ? 'opacity-35' : ''
                          } ${isRunning ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'} rounded-[7px] border ${padX} ${padY} text-left overflow-hidden transition-[box-shadow,filter] hover:brightness-110 flex flex-col justify-start gap-0.5 focus:outline-none focus-visible:brightness-125`}
                        >
                          {/* Top Resize Handle */}
                          <div
                            data-resize-handle="top"
                            onPointerDown={(e) => {
                              if (e.button !== 0) return;
                              e.stopPropagation();
                              setConflictBanner(null);
                              setDrag({
                                kind: 'resize-session',
                                session,
                                date: dateStr,
                                edge: 'top',
                                origStartMin: item.startMin,
                                origEndMin: item.endMin,
                                startMin: item.startMin,
                                endMin: item.endMin,
                                pointerStartX: e.clientX,
                                pointerStartY: e.clientY,
                                activated: false,
                              });
                            }}
                            className="absolute inset-x-0 top-0 h-2 cursor-ns-resize z-20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <span className="w-6 h-[2px] rounded-full bg-white/40" />
                          </div>

                          <div className="flex items-start justify-between gap-1 min-w-0">
                            <span className="text-[11.5px] font-medium text-[#EDEDED] leading-tight truncate">
                              {session.blockTitle}
                            </span>
                            {session.blockStatus === 'done' ? (
                              <span
                                style={{ color: accent.text }}
                                className="shrink-0 mt-0.5 inline-flex items-center"
                                title="Done (logged)"
                              >
                                <Check size={11} strokeWidth={2.75} />
                              </span>
                            ) : isRunning ? (
                              <span
                                className="shrink-0 mt-1 w-1.5 h-1.5 rounded-full bg-[#7BE0A0]"
                                title="Running now"
                              />
                            ) : null}
                          </div>
                          {showMeta ? (
                            <div className="flex items-center justify-between gap-1 text-[10.5px] text-[#C4C4C4] tabular-nums">
                              <span className="truncate">
                                {isResizingThis
                                  ? `${formatGridMinutesHHMM(displayStartMin)} – ${formatGridMinutesHHMM(displayEndMin)}`
                                  : (project?.name ?? 'Focus')}
                              </span>
                              <span className="shrink-0 opacity-85">{formatDuration(mins)}</span>
                            </div>
                          ) : null}

                          {/* Bottom Resize Handle */}
                          <div
                            data-resize-handle="bottom"
                            onPointerDown={(e) => {
                              if (e.button !== 0) return;
                              e.stopPropagation();
                              setConflictBanner(null);
                              setDrag({
                                kind: 'resize-session',
                                session,
                                date: dateStr,
                                edge: 'bottom',
                                origStartMin: item.startMin,
                                origEndMin: item.endMin,
                                startMin: item.startMin,
                                endMin: item.endMin,
                                pointerStartX: e.clientX,
                                pointerStartY: e.clientY,
                                activated: false,
                              });
                            }}
                            className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize z-20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <span className="w-6 h-[2px] rounded-full bg-white/40" />
                          </div>
                        </div>
                      );
                    }

                    if (item.kind === 'planned') {
                      const block = item.block;
                      const project = projectsById.get(block.projectId);
                      const accent = getProjectAccentStyle(project?.color);
                      const isSelected =
                        activeDrawer?.kind === 'block' && activeDrawer.blockId === block.id;

                      return (
                        <div
                          key={`planned-${block.id}`}
                          data-calendar-item="true"
                          role="button"
                          tabIndex={0}
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            e.stopPropagation();
                            setConflictBanner(null);
                            setDrag({
                              kind: 'move-planned',
                              block,
                              origDate: dateStr,
                              date: dateStr,
                              origStartMin: item.startMin,
                              origEndMin: item.endMin,
                              startMin: item.startMin,
                              endMin: item.endMin,
                              pointerStartX: e.clientX,
                              pointerStartY: e.clientY,
                              activated: false,
                            });
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (suppressNextClickRef.current) return;
                            openBlockDrawer(block.id);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              openBlockDrawer(block.id);
                            }
                          }}
                          onContextMenu={(e) => blockMenu.open(e, block)}
                          style={{
                            top: `${topPx + 1}px`,
                            height: `${heightPx}px`,
                            left: `calc(${leftPct}% + 3px)`,
                            width: `calc(${widthPct}% - 6px)`,
                            backgroundColor: accent.wash,
                            borderColor: accent.hex,
                            boxShadow:
                              isSelected || isResizingThis
                                ? `0 0 0 2px ${accent.hex}`
                                : undefined,
                          }}
                          className={`group absolute ${isResizingThis ? 'z-30' : 'z-10'} ${
                            isMovingThis ? 'opacity-35' : ''
                          } cursor-grab active:cursor-grabbing rounded-[7px] border border-dashed ${padX} ${padY} text-left overflow-hidden transition-[box-shadow,filter] hover:brightness-115 flex flex-col justify-start gap-0.5 focus:outline-none focus-visible:brightness-125`}
                        >
                          <div
                            data-resize-handle="top"
                            onPointerDown={(e) => {
                              if (e.button !== 0) return;
                              e.stopPropagation();
                              setConflictBanner(null);
                              setDrag({
                                kind: 'resize-planned',
                                block,
                                date: dateStr,
                                edge: 'top',
                                origStartMin: item.startMin,
                                origEndMin: item.endMin,
                                startMin: item.startMin,
                                endMin: item.endMin,
                                pointerStartX: e.clientX,
                                pointerStartY: e.clientY,
                                activated: false,
                              });
                            }}
                            className="absolute inset-x-0 top-0 h-2 cursor-ns-resize z-20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <span className="w-6 h-[2px] rounded-full bg-white/40" />
                          </div>

                          <div className="flex items-start justify-between gap-1 min-w-0">
                            <span className="text-[11.5px] font-medium text-[#EDEDED] leading-tight truncate">
                              {block.title}
                            </span>
                            <span
                              style={{ color: accent.text }}
                              className="text-[9.5px] font-semibold uppercase tracking-[0.04em] shrink-0"
                            >
                              Planned
                            </span>
                          </div>
                          {showMeta ? (
                            <div className="text-[10.5px] text-[#9A9A9A] tabular-nums truncate">
                              {isResizingThis
                                ? `${formatGridMinutesHHMM(displayStartMin)} – ${formatGridMinutesHHMM(displayEndMin)} · ${formatDuration(displayEndMin - displayStartMin)}`
                                : block.plannedStartAt
                                  ? `${formatLocalTime(block.plannedStartAt)}${project ? ` · ${project.name}` : ''}`
                                  : (project?.name ?? '')}
                            </div>
                          ) : null}

                          <div
                            data-resize-handle="bottom"
                            onPointerDown={(e) => {
                              if (e.button !== 0) return;
                              e.stopPropagation();
                              setConflictBanner(null);
                              setDrag({
                                kind: 'resize-planned',
                                block,
                                date: dateStr,
                                edge: 'bottom',
                                origStartMin: item.startMin,
                                origEndMin: item.endMin,
                                startMin: item.startMin,
                                endMin: item.endMin,
                                pointerStartX: e.clientX,
                                pointerStartY: e.clientY,
                                activated: false,
                              });
                            }}
                            className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize z-20 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <span className="w-6 h-[2px] rounded-full bg-white/40" />
                          </div>
                        </div>
                      );
                    }

                    // Meeting item (unified calendar-synced block, read-only timing)
                    const ev = item.event;
                    const project = ev.projectId ? projectsById.get(ev.projectId) : undefined;
                    const accent = project ? getProjectAccentStyle(project.color) : null;
                    const isSelected =
                      activeDrawer?.kind === 'block' && activeDrawer.blockId === ev.id;
                    const ringColor = accent?.hex ?? '#5566F2';

                    return (
                      <button
                        key={`meeting-${ev.id}`}
                        data-calendar-item="true"
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openMeetingDrawer(ev.id);
                        }}
                        onContextMenu={(e) =>
                          meetingMenu.open(e, {
                            ...ev,
                            canLogMeetingTime: canLogMeeting(ev),
                          })
                        }
                        style={{
                          top: `${topPx + 1}px`,
                          height: `${heightPx}px`,
                          left: `calc(${leftPct}% + 3px)`,
                          width: `calc(${widthPct}% - 6px)`,
                          borderColor: isSelected ? ringColor : '#2A2A2A',
                          boxShadow: isSelected ? `0 0 0 2px ${ringColor}` : undefined,
                        }}
                        className={`absolute z-10 rounded-[7px] bg-[#181818] border cursor-pointer ${
                          project ? (isTall ? 'pl-3.5' : 'pl-3') : isTall ? 'pl-3' : 'pl-2.5'
                        } ${isTall ? 'pr-3' : 'pr-2.5'} ${padY} text-left overflow-hidden transition-[box-shadow,border-color] hover:border-[#3C3C3C] flex flex-col justify-start gap-0.5 focus:outline-none focus-visible:border-[#5566F2]`}
                      >
                        {project ? (
                          <span
                            aria-hidden
                            className="absolute left-0 top-0 bottom-0 w-[3px]"
                            style={{ backgroundColor: project.color }}
                          />
                        ) : null}
                        <div className="flex items-start justify-between gap-1.5 min-w-0">
                          <div className="flex items-start gap-1.5 min-w-0">
                            <Video size={11} className="text-[#9A9A9A] shrink-0 mt-0.5" />
                            <span className="text-[11.5px] font-medium text-[#EDEDED] leading-tight truncate">
                              {ev.title}
                            </span>
                          </div>
                          {ev.status === 'done' ? (
                            <span
                              className="shrink-0 mt-0.5 inline-flex items-center text-[#7BE0A0]"
                              title="Completed"
                            >
                              <Check size={11} strokeWidth={2.75} />
                            </span>
                          ) : null}
                        </div>
                        {showMeta ? (
                          <div className="flex items-center gap-1.5 min-w-0 text-[10.5px] text-[#9A9A9A] tabular-nums pl-4">
                            <span className="shrink-0">
                              {formatLocalTime(ev.startAt)} – {formatLocalTime(ev.endAt)}
                            </span>
                            {project && heightPx < 56 ? (
                              <span className="truncate text-[#6E6E6E]">· {project.name}</span>
                            ) : null}
                          </div>
                        ) : null}
                        {project && heightPx >= 56 ? (
                          <div className="flex items-center gap-1.5 min-w-0 pl-4 text-[10.5px] text-[#9A9A9A]">
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: project.color }}
                            />
                            <span className="truncate">{project.name}</span>
                          </div>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Unified Drag/Click Slot Modal (Past -> Log session, Future -> Plan slot) */}
      <CalendarSlotModal
        target={slotTarget}
        dayMeetings={dayMeetingsForModal}
        projects={projectsList}
        goals={goalsList}
        onClose={() => setSlotTarget(null)}
      />

      {blockMenu.menu}
      {meetingMenu.menu}
      {sessionMenu.menu}
    </div>
  );
}
