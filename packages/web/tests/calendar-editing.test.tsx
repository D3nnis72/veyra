import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Block, CalendarEvent, FocusSession, ProjectWithStats } from '@veyra/core/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellContext, type AppShellContextValue } from '../src/app/AppShellContext';
import { CalendarSlotModal } from '../src/views/CalendarSlotModal';
import { SessionDetailDrawer } from '../src/views/SessionDetailDrawer';
import {
  computeCreateRange,
  computeMoveBounds,
  computeResizeBounds,
  formatGridMinutesHHMM,
  isSlotInPast,
  snapMinutes,
} from '../src/views/calendar-drag';

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const BLOCK_A_ID = '22222222-2222-4222-8222-222222222222';
const BLOCK_B_ID = '33333333-3333-4333-8333-333333333333';
const MEETING_ID = '44444444-4444-4444-8444-444444444444';
const SESSION_ID = '55555555-5555-4555-8555-555555555555';

const BASE_PROJECTS: ProjectWithStats[] = [
  {
    id: PROJECT_ID,
    name: 'Veyra',
    description: '',
    color: '#3B4BD8',
    icon: null,
    defaultGoalId: null,
    isPinned: false,
    isSystem: false,
    status: 'active',
    notionUrl: null,
    matchKeywords: [],
    weeklyTimeMinutes: null,
    createdAt: '2026-11-01T08:00:00.000Z',
    updatedAt: '2026-11-01T08:00:00.000Z',
    deletedAt: null,
    isQuiet: false,
    weeklyFocusMinutes: 60,
    weeklyVarianceStatus: 'unplanned',
    weeklyHistory8w: [],
    averageWeeklyMinutes8w: 60,
    learnedBlockSizeMinutes: 60,
    sizeDriftPct: 0,
    openBlockCount: 2,
    nextBlockTitle: 'Direct Calendar Editing',
    lastTouchedAt: '2026-11-30T08:00:00.000Z',
  },
];

const BLOCK_A: Block = {
  id: BLOCK_A_ID,
  title: 'Mandatory Info Security',
  projectId: PROJECT_ID,
  goalId: null,
  isOps: false,
  priority: 'normal',
  bucket: 'scheduled',
  scheduledDate: '2026-11-30',
  plannedStartAt: null,
  plannedEndAt: null,
  dueDate: null,
  revisitAt: null,
  orderKey: 'a0',
  status: 'todo',
  carryoverCount: 0,
  sizeMinutes: 30,
  energySignal: null,
  senseSignal: null,
  dropReason: null,
  outcomeNote: null,
  resumeNote: null,
  autoSummary: null,
  sideWork: null,
  recurrenceRule: null,
  seriesId: null,
  notes: '',
  externalLinks: [],
  updatedAt: '2026-11-30T08:00:00.000Z',
  deletedAt: null,
};

const BLOCK_B: Block = {
  ...BLOCK_A,
  id: BLOCK_B_ID,
  title: 'Direct Calendar Editing',
  sizeMinutes: 60,
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function createMockShell(overrides: Partial<AppShellContextValue> = {}): AppShellContextValue {
  return {
    route: 'calendar',
    previousRoute: 'today',
    activeProjectId: null,
    settingsSection: 'integrations',
    activeDrawer: { kind: 'session', sessionId: SESSION_ID },
    liveSyncStatus: 'connected',
    focusStatus: null,
    liveElapsedSeconds: 0,
    projects: BASE_PROJECTS,
    goals: [],
    settings: null,
    navigate: vi.fn(),
    openProject: vi.fn(),
    setSettingsSection: vi.fn(),
    openBlockDrawer: vi.fn(),
    openGoalDrawer: vi.fn(),
    openCreateGoal: vi.fn(),
    openEditGoal: vi.fn(),
    openCloseGoal: vi.fn(),
    openDailyNotesDrawer: vi.fn(),
    openMeetingDrawer: vi.fn(),
    openSessionDrawer: vi.fn(),
    openFocusSwitch: vi.fn(),
    closeDrawer: vi.fn(),
    openCommandPalette: vi.fn(),
    openQuickCapture: vi.fn(),
    openCreateBlock: vi.fn(),
    openEditProject: vi.fn(),
    startFocusAndNavigate: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

describe('calendar-drag pure helpers', () => {
  it('snaps and clamps resize, move, and drag-create ranges on 5-minute boundaries across 24h', () => {
    expect(snapMinutes(133, 5)).toBe(135);
    // 555 minutes after 00:00 = 09:15; 1320 = 22:00; 1440 = 24:00
    expect(formatGridMinutesHHMM(555)).toBe('09:15');
    expect(formatGridMinutesHHMM(1320)).toBe('22:00');
    expect(formatGridMinutesHHMM(1440)).toBe('24:00');

    // Bottom edge resize keeps at least 5 minutes
    expect(
      computeResizeBounds({
        edge: 'bottom',
        origStartMin: 120,
        origEndMin: 180,
        pointerMin: 121,
      }),
    ).toEqual({ startMin: 120, endMin: 125 });

    // Top edge resize preserves end
    expect(
      computeResizeBounds({
        edge: 'top',
        origStartMin: 120,
        origEndMin: 180,
        pointerMin: 135,
      }),
    ).toEqual({ startMin: 135, endMin: 180 });

    // Moving preserves duration and clamps to 24h grid bounds (0..1440)
    expect(
      computeMoveBounds({
        origStartMin: 120,
        origEndMin: 180,
        deltaMinutes: 32,
      }),
    ).toEqual({ startMin: 150, endMin: 210 });
    expect(
      computeMoveBounds({
        origStartMin: 1380,
        origEndMin: 1435,
        deltaMinutes: 30,
      }),
    ).toEqual({ startMin: 1385, endMin: 1440 });

    // Drag-create enforces minimum 15m and supports dragging upward
    expect(computeCreateRange(240, 180)).toEqual({ startMin: 180, endMin: 240 });
    expect(computeCreateRange(180, 183)).toEqual({ startMin: 180, endMin: 195 });
  });

  it('distinguishes past vs future slots cleanly', () => {
    const now = new Date(2026, 10, 30, 12, 0, 0);
    // 600 min = 10:00 (past); 840 min = 14:00 (future); 1320 min = 22:00 (future)
    expect(isSlotInPast('2026-11-30', 600, now)).toBe(true);
    expect(isSlotInPast('2026-11-30', 840, now)).toBe(false);
    expect(isSlotInPast('2026-11-30', 1320, now)).toBe(false);
    expect(isSlotInPast('2026-11-29', 1320, now)).toBe(true);
    expect(isSlotInPast('2026-12-01', 120, now)).toBe(false);
  });
});

describe('CalendarSlotModal', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('defaults past slots to Log session, ranks overlapping meetings first, and logs against a new done block', async () => {
    const user = userEvent.setup();
    const calls: Array<{ method: string; path: string; body: unknown }> = [];

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input.toString(), 'http://localhost');
      const method = (init?.method ?? 'GET').toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      calls.push({ method, path: url.pathname, body });

      if (url.pathname === '/api/blocks' && method === 'GET') {
        return jsonResponse({ blocks: [BLOCK_B] });
      }
      if (url.pathname === '/api/blocks' && method === 'POST') {
        return jsonResponse(
          { block: { ...BLOCK_B, id: '66666666-6666-4666-8666-666666666666', title: body.title } },
          201,
        );
      }
      if (url.pathname === '/api/sessions' && method === 'POST') {
        return jsonResponse(
          {
            session: {
              id: '77777777-7777-4777-8777-777777777777',
              blockId: body.blockId,
              startedAt: body.startedAt,
              endedAt: body.endedAt,
              source: 'manual',
              createdAt: new Date().toISOString(),
            },
          },
          201,
        );
      }
      if (url.pathname === '/api/focus/complete' && method === 'POST') {
        return jsonResponse({ block: { ...BLOCK_B, status: 'done' } });
      }
      return jsonResponse({});
    });

    const overlappingMeeting: CalendarEvent = {
      id: MEETING_ID,
      externalId: 'ext-auto',
      source: 'outlook_cli',
      title: 'Automation Sync',
      startAt: new Date(2026, 10, 29, 10, 30, 0).toISOString(),
      endAt: new Date(2026, 10, 29, 11, 0, 0).toISOString(),
      projectId: PROJECT_ID,
      goalId: null,
      isOps: false,
      status: 'todo',
      notes: '',
      meetingUrl: null,
      externalLinks: [],
      updatedAt: '2026-11-29T07:00:00.000Z',
      deletedAt: null,
    };

    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <CalendarSlotModal
          target={{
            date: '2026-11-29',
            // 10:30–11:00 on 24h grid
            startMin: 630,
            endMin: 660,
          }}
          dayMeetings={[overlappingMeeting]}
          projects={BASE_PROJECTS}
          goals={[]}
          onClose={onClose}
        />
      </QueryClientProvider>,
    );

    // Overlapping meeting is ranked first and tagged "In slot" right away
    await waitFor(() => {
      expect(screen.getByText('Automation Sync')).toBeTruthy();
      expect(screen.getByText('In slot')).toBeTruthy();
    });

    // Enter a title in New block, submit -> creates block, logs manual session, marks done
    await user.type(screen.getByLabelText('New block title'), 'Ad-hoc triage');
    await user.click(screen.getByRole('button', { name: /^Log Session$/i }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    expect(calls.some((c) => c.method === 'POST' && c.path === '/api/blocks')).toBe(true);
    expect(calls.some((c) => c.method === 'POST' && c.path === '/api/sessions')).toBe(true);
    expect(
      calls.some(
        (c) =>
          c.method === 'POST' &&
          c.path === '/api/focus/complete' &&
          (c.body as { blockId?: string }).blockId === '66666666-6666-4666-8666-666666666666',
      ),
    ).toBe(true);
  });

  it('defaults future slots to Plan slot and creates a scheduled block with scheduledTime and estimatedMinutes', async () => {
    const user = userEvent.setup();
    const createdBodies: unknown[] = [];

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input.toString(), 'http://localhost');
      const method = (init?.method ?? 'GET').toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      if (url.pathname === '/api/blocks' && method === 'GET') {
        return jsonResponse({ blocks: [] });
      }
      if (url.pathname === '/api/blocks' && method === 'POST') {
        createdBodies.push(body);
        return jsonResponse(
          { block: { ...BLOCK_B, id: '88888888-8888-4888-8888-888888888888', title: body.title } },
          201,
        );
      }
      return jsonResponse({});
    });

    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <CalendarSlotModal
          target={{
            date: '2026-12-10',
            // 14:00–15:00 on 24h grid
            startMin: 840,
            endMin: 900,
          }}
          dayMeetings={[]}
          projects={BASE_PROJECTS}
          goals={[]}
          onClose={onClose}
        />
      </QueryClientProvider>,
    );

    await user.type(screen.getByLabelText('New block title'), 'Ship Priority feature');
    await user.click(screen.getByRole('button', { name: /^Place Planned$/i }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    expect(createdBodies).toHaveLength(1);
    expect(createdBodies[0]).toMatchObject({
      title: 'Ship Priority feature',
      bucket: 'scheduled',
      scheduledDate: '2026-12-10',
      plannedStartAt: new Date(2026, 11, 10, 14, 0, 0).toISOString(),
      plannedEndAt: new Date(2026, 11, 10, 15, 0, 0).toISOString(),
    });
  });
});

describe('SessionDetailDrawer cross-block split & reassign', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('splits a running-over meeting session seamlessly into another existing block with breakMinutes=0', async () => {
    const user = userEvent.setup();
    const splitBodies: unknown[] = [];
    const session: FocusSession = {
      id: SESSION_ID,
      blockId: BLOCK_A_ID,
      startedAt: new Date(2026, 10, 30, 9, 15, 0).toISOString(),
      endedAt: new Date(2026, 10, 30, 11, 30, 0).toISOString(),
      note: null,
      updatedAt: new Date(2026, 10, 30, 11, 30, 0).toISOString(),
      deletedAt: null,
    };

    const calendarResponse = {
      from: '2026-11-30',
      to: '2026-12-06',
      sessions: [
        {
          id: SESSION_ID,
          blockId: BLOCK_A_ID,
          startedAt: session.startedAt,
          endedAt: session.endedAt,
          durationMinutes: 135,
          source: 'stopwatch',
          blockTitle: BLOCK_A.title,
          blockStatus: BLOCK_A.status,
          projectId: PROJECT_ID,
          projectName: 'Veyra',
          projectColor: '#3B4BD8',
          goalId: null,
          goalTitle: null,
          isOps: false,
        },
      ],
      events: [],
      plannedBlocks: [],
    };

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input.toString(), 'http://localhost');
      const method = (init?.method ?? 'GET').toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;

      if (url.pathname === '/api/calendar' && method === 'GET') {
        return jsonResponse(calendarResponse);
      }
      if (url.pathname === `/api/blocks/${BLOCK_A_ID}` && method === 'GET') {
        return jsonResponse({
          block: { ...BLOCK_A, sessions: [session], totalFocusMinutes: 135, activities: [] },
        });
      }
      if (url.pathname === '/api/blocks' && method === 'GET') {
        return jsonResponse({ blocks: [BLOCK_A, BLOCK_B] });
      }
      if (url.pathname === '/api/goals' && method === 'GET') {
        return jsonResponse({ goals: [] });
      }
      if (url.pathname === `/api/sessions/${SESSION_ID}/split` && method === 'POST') {
        splitBodies.push(body);
        return jsonResponse({
          firstSession: session,
          secondSession: {
            ...session,
            id: '99999999-9999-4999-8999-999999999999',
            blockId: body.secondBlockId,
          },
        });
      }
      return jsonResponse({});
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const splitAtIso = new Date(2026, 10, 30, 9, 45, 0).toISOString();

    render(
      <QueryClientProvider client={qc}>
        <AppShellContext.Provider
          value={createMockShell({
            activeDrawer: {
              kind: 'session',
              sessionId: SESSION_ID,
              initialAction: { mode: 'split-block', splitAtIso },
            },
          })}
        >
          <SessionDetailDrawer
            sessionId={SESSION_ID}
            initialAction={{ mode: 'split-block', splitAtIso }}
            onClose={vi.fn()}
          />
        </AppShellContext.Provider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Split into another block')).toBeTruthy();
    });

    // Pick BLOCK_B as the target for the second half
    await waitFor(() => {
      expect(screen.getByText('Direct Calendar Editing')).toBeTruthy();
    });
    await user.click(screen.getByText('Direct Calendar Editing'));

    // Ensure breakMinutes defaults to 0 for seamless handoff and submit
    const breakInput = screen.getByLabelText('Gap minutes') as HTMLInputElement;
    expect(breakInput.value).toBe('0');
    fireEvent.click(screen.getByRole('button', { name: /Split into block/i }));

    await waitFor(() => {
      expect(splitBodies).toHaveLength(1);
    });
    expect(splitBodies[0]).toMatchObject({
      breakMinutes: 0,
      secondBlockId: BLOCK_B_ID,
    });
  });

  it('reassigns a session to another block via POST /api/sessions/:id/trim', async () => {
    const user = userEvent.setup();
    const trimBodies: unknown[] = [];
    const session: FocusSession = {
      id: SESSION_ID,
      blockId: BLOCK_A_ID,
      startedAt: new Date(2026, 10, 30, 9, 15, 0).toISOString(),
      endedAt: new Date(2026, 10, 30, 9, 45, 0).toISOString(),
      note: null,
      updatedAt: new Date(2026, 10, 30, 9, 45, 0).toISOString(),
      deletedAt: null,
    };

    const calendarResponse = {
      from: '2026-11-30',
      to: '2026-12-06',
      sessions: [
        {
          id: SESSION_ID,
          blockId: BLOCK_A_ID,
          startedAt: session.startedAt,
          endedAt: session.endedAt,
          durationMinutes: 30,
          source: 'stopwatch',
          blockTitle: BLOCK_A.title,
          blockStatus: BLOCK_A.status,
          projectId: PROJECT_ID,
          projectName: 'Veyra',
          projectColor: '#3B4BD8',
          goalId: null,
          goalTitle: null,
          isOps: false,
        },
      ],
      events: [],
      plannedBlocks: [],
    };

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input.toString(), 'http://localhost');
      const method = (init?.method ?? 'GET').toUpperCase();
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;

      if (url.pathname === '/api/calendar' && method === 'GET') {
        return jsonResponse(calendarResponse);
      }
      if (url.pathname === `/api/blocks/${BLOCK_A_ID}` && method === 'GET') {
        return jsonResponse({
          block: { ...BLOCK_A, sessions: [session], totalFocusMinutes: 30, activities: [] },
        });
      }
      if (url.pathname === '/api/blocks' && method === 'GET') {
        return jsonResponse({ blocks: [BLOCK_A, BLOCK_B] });
      }
      if (url.pathname === '/api/goals' && method === 'GET') {
        return jsonResponse({ goals: [] });
      }
      if (url.pathname === `/api/sessions/${SESSION_ID}/trim` && method === 'PATCH') {
        trimBodies.push(body);
        return jsonResponse({ session: { ...session, blockId: body.blockId } });
      }
      return jsonResponse({});
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <AppShellContext.Provider
          value={createMockShell({
            activeDrawer: {
              kind: 'session',
              sessionId: SESSION_ID,
              initialAction: { mode: 'reassign' },
            },
          })}
        >
          <SessionDetailDrawer
            sessionId={SESSION_ID}
            initialAction={{ mode: 'reassign' }}
            onClose={vi.fn()}
          />
        </AppShellContext.Provider>
      </QueryClientProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Direct Calendar Editing')).toBeTruthy();
    });
    await user.click(screen.getByText('Direct Calendar Editing'));

    await waitFor(() => {
      expect(trimBodies).toHaveLength(1);
    });
    expect(trimBodies[0]).toMatchObject({ blockId: BLOCK_B_ID });
  });
});
