import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ProjectWithStats } from '@veyra/core/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShellContext, type AppShellContextValue } from '../src/app/AppShellContext';
import { CreateBlockModal } from '../src/app/CreateBlockModal';
import { PriorityBadge, PriorityPicker } from '../src/components/PriorityPicker';

const PROJECT_ID = '11111111-1111-4111-8111-111111111111';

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
  openBlockCount: 1,
  nextBlockTitle: 'Priority test',
  lastTouchedAt: '2026-11-30T08:00:00.000Z',
};

function createMockShell(): AppShellContextValue {
  return {
    route: 'today',
    previousRoute: 'today',
    activeProjectId: null,
    settingsSection: 'integrations',
    activeDrawer: null,
    liveSyncStatus: 'connected',
    focusStatus: null,
    liveElapsedSeconds: 0,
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
    startFocusAndNavigate: vi.fn().mockResolvedValue(undefined),
  };
}

describe('PriorityBadge & PriorityPicker', () => {
  afterEach(() => {
    cleanup();
  });

  it('renders nothing for normal, warm upward badge for high, and muted downward badge for low', () => {
    const { container, rerender } = render(<PriorityBadge priority="normal" />);
    expect(container.firstChild).toBeNull();

    rerender(<PriorityBadge priority="high" />);
    expect(screen.getByTestId('priority-badge-high')).toBeTruthy();
    expect(screen.getByText('High')).toBeTruthy();

    rerender(<PriorityBadge priority="low" />);
    expect(screen.getByTestId('priority-badge-low')).toBeTruthy();
    expect(screen.getByText('Low')).toBeTruthy();
  });

  it('supports segmented selection and 1-click cycle mode', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(<PriorityPicker value="normal" onChange={onChange} />);
    await user.click(screen.getByRole('radio', { name: /High/i }));
    expect(onChange).toHaveBeenCalledWith('high');

    onChange.mockReset();
    rerender(<PriorityPicker variant="cycle" value="normal" onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: /Priority: normal/i }));
    expect(onChange).toHaveBeenCalledWith('high');

    onChange.mockReset();
    rerender(<PriorityPicker variant="cycle" value="high" onChange={onChange} />);
    await user.click(screen.getByRole('button', { name: /Priority: high/i }));
    expect(onChange).toHaveBeenCalledWith('low');
  });
});

describe('CreateBlockModal priority integration', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('sends selected priority when creating a block', async () => {
    const user = userEvent.setup();
    const createdBodies: unknown[] = [];

    fetchMock.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input.toString(), 'http://localhost');
      if (url.pathname === '/api/blocks' && (init?.method ?? 'GET').toUpperCase() === 'POST') {
        const body = JSON.parse(String(init?.body));
        createdBodies.push(body);
        return new Response(
          JSON.stringify({ block: { id: '99999999-9999-4999-8999-999999999999', ...body } }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({}), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const onClose = vi.fn();
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <AppShellContext.Provider value={createMockShell()}>
          <CreateBlockModal open onClose={onClose} />
        </AppShellContext.Provider>
      </QueryClientProvider>,
    );

    await user.type(screen.getByPlaceholderText(/What do you want to finish in this block/i), 'Finish urgent rollout');
    await user.click(screen.getByRole('radio', { name: /High/i }));
    await user.click(screen.getByRole('button', { name: /Create Block/i }));

    await waitFor(() => {
      expect(createdBodies).toHaveLength(1);
    });
    expect(createdBodies[0]).toMatchObject({
      title: 'Finish urgent rollout',
      priority: 'high',
    });
  });
});
