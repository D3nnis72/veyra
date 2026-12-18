import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Block, CalendarEvent, ProjectWithStats } from '@veyra/core/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellContext, type AppShellContextValue } from '../src/app/AppShellContext';
import { FocusLauncher } from '../src/app/FocusLauncher';

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const MEETING_BLOCK_ID = '22222222-2222-4222-8222-222222222222';
const NEXT_BLOCK_ID = '33333333-3333-4333-8333-333333333333';

const PROJECT: ProjectWithStats = {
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
  nextBlockTitle: 'Ship Calendar Drag & Resize',
  lastTouchedAt: '2026-11-30T08:00:00.000Z',
};

const MEETING_BLOCK: Block = {
  id: MEETING_BLOCK_ID,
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

const NEXT_BLOCK: Block = {
  ...MEETING_BLOCK,
  id: NEXT_BLOCK_ID,
  title: 'Ship Calendar Drag & Resize',
  sizeMinutes: 60,
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('FocusLauncher retroactive switch mode', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('shows switch timing strip with At meeting end chip and forwards startedAt on switch', async () => {
    const user = userEvent.setup();
    const now = Date.now();
    const startedAt = new Date(now - 60 * 60_000).toISOString();
    const meetingEndAt = new Date(now - 20 * 60_000).toISOString();

    const meetingEvent: CalendarEvent = {
      id: MEETING_BLOCK_ID,
      externalId: 'ext-1',
      source: 'outlook_cli',
      title: 'Mandatory Info Security',
      startAt: startedAt,
      endAt: meetingEndAt,
      projectId: PROJECT_ID,
      goalId: null,
      isOps: false,
      status: 'todo',
      notes: '',
      meetingUrl: null,
      externalLinks: [],
      updatedAt: startedAt,
      deletedAt: null,
    };

    const focusStatus = {
      activeSession: {
        id: '99999999-9999-4999-8999-999999999999',
        blockId: MEETING_BLOCK_ID,
        startedAt,
        endedAt: null,
        note: null,
        updatedAt: startedAt,
        deletedAt: null,
      },
      activeBlock: MEETING_BLOCK,
      elapsedSeconds: 3600,
      focusedTodayMinutes: 60,
      lastClosedSessionEndedAt: null,
    };

    fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
      const url = new URL(typeof input === 'string' ? input : input.toString(), 'http://localhost');
      if (url.pathname === '/api/projects') {
        return jsonResponse({ projects: [PROJECT] });
      }
      if (url.pathname === '/api/focus') {
        return jsonResponse(focusStatus);
      }
      if (url.pathname === '/api/today') {
        return jsonResponse({
          date: '2026-11-30',
          upNext: [MEETING_BLOCK, NEXT_BLOCK],
          upcomingEvents: [],
          todayEvents: [meetingEvent],
          projects: [PROJECT],
          focusStatus,
        });
      }
      if (url.pathname === '/api/blocks') {
        return jsonResponse({ blocks: [MEETING_BLOCK, NEXT_BLOCK] });
      }
      return jsonResponse({});
    });

    const startFocusAndNavigate = vi.fn().mockResolvedValue(undefined);
    const shell: AppShellContextValue = {
      route: 'focus',
      previousRoute: 'today',
      activeProjectId: null,
      settingsSection: 'integrations',
      activeDrawer: null,
      liveSyncStatus: 'connected',
      focusStatus,
      liveElapsedSeconds: 3600,
      projects: [PROJECT],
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
      startFocusAndNavigate,
    };

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <AppShellContext.Provider value={shell}>
          <FocusLauncher open onClose={vi.fn()} />
        </AppShellContext.Provider>
      </QueryClientProvider>,
    );

    // Switch timing strip and "At meeting end" chip appear
    await waitFor(() => {
      expect(screen.getByLabelText('Retroactive switch timing')).toBeTruthy();
      expect(screen.getByRole('button', { name: /At meeting end/i })).toBeTruthy();
    });

    // Currently active meeting block is excluded from candidate list; NEXT_BLOCK is shown
    expect(screen.queryByText('Mandatory Info Security')).toBeNull();
    expect(screen.getByText('Ship Calendar Drag & Resize')).toBeTruthy();

    // Select "At meeting end" and click NEXT_BLOCK -> forwards meetingEndAt as startedAt
    await user.click(screen.getByRole('button', { name: /At meeting end/i }));
    await user.click(screen.getByText('Ship Calendar Drag & Resize'));

    expect(startFocusAndNavigate).toHaveBeenCalledWith(NEXT_BLOCK_ID, meetingEndAt);
  });
});

describe('FocusLauncher project prefix', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('assigns the project from a "Project - Title" prefix and strips it from the new block title', async () => {
    const user = userEvent.setup();
    const accenture: ProjectWithStats = {
      ...PROJECT,
      id: '44444444-4444-4444-8444-444444444444',
      name: 'Accenture',
      matchKeywords: ['Accenture', 'SLB'],
      defaultGoalId: '55555555-5555-4555-8555-555555555555',
    };
    const idleFocus = {
      activeSession: null,
      activeBlock: null,
      elapsedSeconds: 0,
      focusedTodayMinutes: 0,
      lastClosedSessionEndedAt: null,
    };
    const createdBodies: Array<Record<string, unknown>> = [];

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input.toString(), 'http://localhost');
      if (url.pathname === '/api/projects') return jsonResponse({ projects: [PROJECT, accenture] });
      if (url.pathname === '/api/focus') return jsonResponse(idleFocus);
      if (url.pathname === '/api/today') {
        return jsonResponse({
          date: '2026-11-30',
          upNext: [],
          upcomingEvents: [],
          todayEvents: [],
          projects: [PROJECT, accenture],
          focusStatus: idleFocus,
        });
      }
      if (url.pathname === '/api/blocks' && init?.method === 'POST') {
        const body = JSON.parse(String(init.body)) as Record<string, unknown>;
        createdBodies.push(body);
        return jsonResponse({ block: { ...NEXT_BLOCK, id: 'new-block', ...body } }, 201);
      }
      if (url.pathname === '/api/blocks') return jsonResponse({ blocks: [] });
      return jsonResponse({});
    });

    const navigate = vi.fn();
    const shell = {
      focusStatus: idleFocus,
      projects: [PROJECT, accenture],
      navigate,
    } as unknown as AppShellContextValue;

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <AppShellContext.Provider value={shell}>
          <FocusLauncher open onClose={vi.fn()} />
        </AppShellContext.Provider>
      </QueryClientProvider>,
    );

    await user.type(screen.getByLabelText('Focus launcher search'), 'Accenture - Strategic Sourcing');

    expect(await screen.findByText('Create & focus "Strategic Sourcing"')).toBeTruthy();
    expect(screen.getByText('Today · Accenture')).toBeTruthy();

    await user.keyboard('{Enter}');

    await waitFor(() => expect(createdBodies).toHaveLength(1));
    expect(createdBodies[0]).toMatchObject({
      title: 'Strategic Sourcing',
      projectId: accenture.id,
      goalId: accenture.defaultGoalId,
    });
    await waitFor(() => expect(navigate).toHaveBeenCalledWith('focus'));
  });
});
