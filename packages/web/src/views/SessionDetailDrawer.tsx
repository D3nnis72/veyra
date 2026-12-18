import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type EnergySignal,
  type ExternalLink,
  type FocusSession,
  SYSTEM_OTHER_PROJECT_ID,
  type UpdateBlockInput,
} from '@veyra/core/types';
import {
  ArrowDown,
  ArrowRightLeft,
  ArrowUp,
  Check,
  Clock,
  Flame,
  Link2,
  Minus,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  Trash2,
  Video,
} from 'lucide-react';
import { type FormEvent, useCallback, useEffect, useMemo, useState } from 'react';
import {
  type CalendarResponse,
  type CalendarSessionItem,
  apiClient,
} from '../api/client';
import {
  invalidateBlockRelated,
  useBlockDetailQuery,
  useBlocksQuery,
  useCalendarQuery,
  useGoalsQuery,
  useProjectsQuery,
} from '../api/queries';
import { type SessionDrawerInitialAction, useAppShell } from '../app/AppShellContext';
import { AutoSummarySection } from '../components/AutoSummarySection';
import { Button } from '../components/Button';
import { DockedDrawer } from '../components/DockedDrawer';
import { GoalChip } from '../components/GoalChip';
import { LinkChip, inferLinkSource, inferLinkTitle } from '../components/LinkChip';
import { Pill } from '../components/Pill';
import { ProjectBadge } from '../components/ProjectBadge';
import { SelectPopover } from '../components/SelectPopover';
import {
  formatDuration,
  formatLocalTime,
  formatShortDate,
  getSessionDurationMinutes,
  getTodayDateString,
} from '../components/icons';

export interface SessionDetailDrawerProps {
  sessionId: string | null;
  initialAction?: SessionDrawerInitialAction;
  onClose: () => void;
}

function toDatetimeLocalValue(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(
    dt.getHours(),
  )}:${pad(dt.getMinutes())}`;
}

function fromDatetimeLocalValue(val: string): string | null {
  const dt = new Date(val);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString();
}

function findSessionInCache(
  queryClient: ReturnType<typeof useQueryClient>,
  sessionId: string | null,
): CalendarSessionItem | undefined {
  if (!sessionId) return undefined;
  for (const [, data] of queryClient.getQueriesData<CalendarResponse>({ queryKey: ['calendar'] })) {
    const match = data?.sessions?.find((s) => s.id === sessionId);
    if (match) return match;
  }
  return undefined;
}

function findCalendarEventsInCache(
  queryClient: ReturnType<typeof useQueryClient>,
): CalendarResponse['events'] {
  const seen = new Set<string>();
  const events: CalendarResponse['events'] = [];
  for (const [, data] of queryClient.getQueriesData<CalendarResponse>({ queryKey: ['calendar'] })) {
    for (const ev of data?.events ?? []) {
      if (seen.has(ev.id)) continue;
      seen.add(ev.id);
      events.push(ev);
    }
  }
  return events;
}

export function SessionDetailDrawer({
  sessionId,
  initialAction,
  onClose,
}: SessionDetailDrawerProps) {
  const queryClient = useQueryClient();
  const { openBlockDrawer } = useAppShell();

  const cachedSession = findSessionInCache(queryClient, sessionId);
  const fallbackCalendarQuery = useCalendarQuery(
    undefined,
    undefined,
    Boolean(sessionId) && !cachedSession,
  );
  const calendarSession: CalendarSessionItem | undefined =
    cachedSession ?? fallbackCalendarQuery.data?.sessions?.find((s) => s.id === sessionId);

  const blockId = calendarSession?.blockId ?? null;
  const blockDetailQuery = useBlockDetailQuery(blockId);
  const block = blockDetailQuery.data?.block;

  const projectsQuery = useProjectsQuery({ includeArchived: false });
  const goalsQuery = useGoalsQuery({ includeArchived: true });
  const projects = projectsQuery.data?.projects ?? [];
  const goals = goalsQuery.data?.goals ?? [];

  const session: FocusSession | CalendarSessionItem | undefined = useMemo(() => {
    const fresh = block?.sessions.find((s) => s.id === sessionId);
    return fresh ?? calendarSession;
  }, [block?.sessions, sessionId, calendarSession]);

  // Trim / split / reassign state
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');
  const [splitOpen, setSplitOpen] = useState(false);
  const [splitMode, setSplitMode] = useState<'break' | 'block'>('break');
  const [splitBreakStart, setSplitBreakStart] = useState('');
  const [splitBreakMinutes, setSplitBreakMinutes] = useState('15');
  const [splitTargetSource, setSplitTargetSource] = useState<'existing' | 'new'>('existing');
  const [splitTargetBlockId, setSplitTargetBlockId] = useState('');
  const [splitTargetSearch, setSplitTargetSearch] = useState('');
  const [splitNewTitle, setSplitNewTitle] = useState('');
  const [splitNewProjectId, setSplitNewProjectId] = useState<string>(SYSTEM_OTHER_PROJECT_ID);
  const [splitNewMarkDone, setSplitNewMarkDone] = useState(true);

  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignSearch, setReassignSearch] = useState('');

  const [timeMessage, setTimeMessage] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | null>(null);

  const openBlocksQuery = useBlocksQuery(
    { status: 'todo' },
    Boolean(sessionId) && (splitOpen || reassignOpen),
  );
  const openBlocks = openBlocksQuery.data?.blocks ?? [];
  const cachedEvents = useMemo(
    () => (sessionId && (splitOpen || reassignOpen) ? findCalendarEventsInCache(queryClient) : []),
    [queryClient, sessionId, splitOpen, reassignOpen],
  );

  // Outcome & Notes drafts
  const [outcomeDraft, setOutcomeDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>('idle');

  // Add link inline state
  const [addingLink, setAddingLink] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkError, setLinkError] = useState<string | null>(null);

  useEffect(() => {
    if (!session) return;
    setStartLocal(toDatetimeLocalValue(session.startedAt));
    setEndLocal(toDatetimeLocalValue(session.endedAt ?? new Date().toISOString()));
    const sMs = Date.parse(session.startedAt);
    const eMs = session.endedAt ? Date.parse(session.endedAt) : Date.now();
    const defaultMidIso =
      !Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs > sMs
        ? new Date(sMs + Math.floor((eMs - sMs) / 2)).toISOString()
        : session.startedAt;

    if (initialAction?.mode === 'split-block' && session.endedAt) {
      setSplitOpen(true);
      setSplitMode('block');
      setSplitBreakMinutes('0');
      setSplitBreakStart(toDatetimeLocalValue(initialAction.splitAtIso ?? defaultMidIso));
      setReassignOpen(false);
    } else if (initialAction?.mode === 'reassign' && session.endedAt) {
      setReassignOpen(true);
      setSplitOpen(false);
      setSplitBreakStart(toDatetimeLocalValue(defaultMidIso));
    } else {
      setSplitOpen(false);
      setSplitMode('break');
      setSplitBreakMinutes('15');
      setSplitBreakStart(toDatetimeLocalValue(defaultMidIso));
      setReassignOpen(false);
    }

    setSplitTargetSource('existing');
    setSplitTargetBlockId('');
    setSplitTargetSearch('');
    setSplitNewTitle('');
    setSplitNewProjectId(
      block?.projectId ??
        projects.find((p) => !p.isSystem)?.id ??
        SYSTEM_OTHER_PROJECT_ID,
    );
    setSplitNewMarkDone(true);
    setReassignSearch('');
    setTimeError(null);
    setTimeMessage(null);
  }, [session?.id, session?.startedAt, session?.endedAt, initialAction]);

  useEffect(() => {
    if (!block) return;
    setOutcomeDraft(block.outcomeNote ?? '');
    setNotesDraft(block.notes);
    setSaveState('idle');
  }, [block?.id, block?.updatedAt]);

  const projectsById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);

  const candidateTargets = useMemo(() => {
    const currentId = blockId ?? session?.blockId ?? '';
    const sessionStartMs = session ? Date.parse(session.startedAt) : Number.NaN;
    const sessionEndMs = session?.endedAt ? Date.parse(session.endedAt) : Date.now();

    type TargetItem = {
      id: string;
      kind: 'meeting' | 'block';
      title: string;
      projectId: string | null;
      subtitle: string;
      overlaps: boolean;
    };

    const items: TargetItem[] = [];
    const seen = new Set<string>([currentId]);

    const overlappingMeetings: TargetItem[] = [];
    const otherMeetings: TargetItem[] = [];
    for (const ev of cachedEvents) {
      if (seen.has(ev.id)) continue;
      seen.add(ev.id);
      const mStart = Date.parse(ev.startAt);
      const mEnd = Date.parse(ev.endAt);
      const overlaps =
        !Number.isNaN(sessionStartMs) &&
        !Number.isNaN(sessionEndMs) &&
        mStart < sessionEndMs &&
        sessionStartMs < mEnd;
      const proj = ev.projectId ? projectsById.get(ev.projectId) : undefined;
      const entry: TargetItem = {
        id: ev.id,
        kind: 'meeting',
        title: ev.title,
        projectId: ev.projectId,
        subtitle: `${formatLocalTime(ev.startAt)} – ${formatLocalTime(ev.endAt)}${proj ? ` · ${proj.name}` : ''}`,
        overlaps,
      };
      if (overlaps) overlappingMeetings.push(entry);
      else otherMeetings.push(entry);
    }

    items.push(...overlappingMeetings, ...otherMeetings);

    for (const blk of openBlocks) {
      if (seen.has(blk.id)) continue;
      seen.add(blk.id);
      const proj = projectsById.get(blk.projectId);
      const bucketLabel =
        blk.bucket === 'scheduled' && blk.scheduledDate
          ? formatShortDate(blk.scheduledDate)
          : blk.bucket;
      items.push({
        id: blk.id,
        kind: 'block',
        title: blk.title,
        projectId: blk.projectId,
        subtitle: [proj?.name, bucketLabel].filter(Boolean).join(' · '),
        overlaps: false,
      });
    }

    return items;
  }, [blockId, session, cachedEvents, openBlocks, projectsById]);

  const filteredSplitTargets = useMemo(() => {
    const needle = splitTargetSearch.trim().toLowerCase();
    if (!needle) return candidateTargets;
    return candidateTargets.filter((item) =>
      `${item.title} ${item.subtitle}`.toLowerCase().includes(needle),
    );
  }, [candidateTargets, splitTargetSearch]);

  const filteredReassignTargets = useMemo(() => {
    const needle = reassignSearch.trim().toLowerCase();
    if (!needle) return candidateTargets;
    return candidateTargets.filter((item) =>
      `${item.title} ${item.subtitle}`.toLowerCase().includes(needle),
    );
  }, [candidateTargets, reassignSearch]);

  const trimMutation = useMutation({
    mutationFn: (input: { startedAt: string; endedAt: string; blockId?: string }) =>
      apiClient.trimSession(sessionId!, input),
    onSuccess: (_res, vars) => {
      setTimeError(null);
      setReassignOpen(false);
      setTimeMessage(vars.blockId ? 'Session moved to block' : 'Session time saved');
      invalidateBlockRelated(queryClient, blockId ?? undefined);
      if (vars.blockId) {
        invalidateBlockRelated(queryClient, vars.blockId);
      }
      window.setTimeout(() => setTimeMessage(null), 1800);
    },
    onError: (err) => {
      setTimeError(err instanceof Error ? err.message : 'Failed to update session');
    },
  });

  const splitMutation = useMutation({
    mutationFn: async (input: {
      breakStartAt: string;
      breakMinutes: number;
      secondBlockId?: string;
      newBlock?: { title: string; projectId: string; markDone: boolean; date: string };
    }) => {
      let targetBlockId = input.secondBlockId;
      if (input.newBlock) {
        const proj = projectsById.get(input.newBlock.projectId);
        const created = await apiClient.createBlock({
          title: input.newBlock.title,
          projectId: input.newBlock.projectId,
          goalId: proj?.defaultGoalId ?? null,
          bucket: 'scheduled',
          scheduledDate: input.newBlock.date,
        });
        targetBlockId = created.block.id;
      }

      const result = await apiClient.splitSession(sessionId!, {
        breakStartAt: input.breakStartAt,
        breakMinutes: input.breakMinutes,
        ...(targetBlockId ? { secondBlockId: targetBlockId } : {}),
      });

      if (input.newBlock?.markDone && targetBlockId) {
        await apiClient.completeFocus({ blockId: targetBlockId });
      }
      return { result, targetBlockId };
    },
    onSuccess: ({ targetBlockId }) => {
      setSplitOpen(false);
      setTimeError(null);
      setTimeMessage(
        targetBlockId ? 'Split into second block' : 'Break split into two sessions',
      );
      invalidateBlockRelated(queryClient, blockId ?? undefined);
      if (targetBlockId) {
        invalidateBlockRelated(queryClient, targetBlockId);
      }
      window.setTimeout(() => setTimeMessage(null), 2000);
    },
    onError: (err) => {
      setTimeError(err instanceof Error ? err.message : 'Failed to split session');
    },
  });

  const deleteSessionMutation = useMutation({
    mutationFn: () => apiClient.deleteSession(sessionId!),
    onSuccess: () => {
      invalidateBlockRelated(queryClient, blockId ?? undefined);
      onClose();
    },
  });

  const reopenMutation = useMutation({
    mutationFn: () => apiClient.reopenBlock(blockId!),
    onSuccess: () => {
      invalidateBlockRelated(queryClient, blockId ?? undefined);
    },
  });

  const updateBlockMutation = useMutation({
    mutationFn: (input: UpdateBlockInput) => apiClient.updateBlock(blockId!, input),
    onMutate: () => setSaveState('saving'),
    onSuccess: () => {
      setSaveState('saved');
      invalidateBlockRelated(queryClient, blockId ?? undefined);
      window.setTimeout(() => setSaveState((s) => (s === 'saved' ? 'idle' : s)), 1400);
    },
    onError: () => setSaveState('idle'),
  });

  const flushBlockEdits = useCallback(() => {
    if (!block || !blockId) return;
    const patch: UpdateBlockInput = {};
    const nextOutcome = outcomeDraft.trim() || null;
    if (nextOutcome !== (block.outcomeNote ?? null)) {
      patch.outcomeNote = nextOutcome;
    }
    if (notesDraft !== block.notes) {
      patch.notes = notesDraft;
    }
    if (Object.keys(patch).length > 0) {
      updateBlockMutation.mutate(patch);
    }
  }, [block, blockId, outcomeDraft, notesDraft, updateBlockMutation]);

  useEffect(() => {
    if (!sessionId) return;
    const onGlobalSave = () => flushBlockEdits();
    window.addEventListener('veyra:save', onGlobalSave);
    return () => window.removeEventListener('veyra:save', onGlobalSave);
  }, [sessionId, flushBlockEdits]);

  const handleSaveTime = (e: FormEvent) => {
    e.preventDefault();
    const sIso = fromDatetimeLocalValue(startLocal);
    const eIso = fromDatetimeLocalValue(endLocal);
    if (!sIso || !eIso || Date.parse(eIso) <= Date.parse(sIso)) {
      setTimeError('End time must be after start time.');
      return;
    }
    trimMutation.mutate({ startedAt: sIso, endedAt: eIso });
  };

  const handleReassignBlock = (targetId: string) => {
    if (!session || !session.endedAt) return;
    setTimeError(null);
    trimMutation.mutate({
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      blockId: targetId,
    });
  };

  const handleSplitSubmit = (e: FormEvent) => {
    e.preventDefault();
    const breakIso = fromDatetimeLocalValue(splitBreakStart);
    const mins = Number.parseInt(splitBreakMinutes, 10);
    if (!breakIso || Number.isNaN(mins) || mins < (splitMode === 'break' ? 1 : 0)) {
      setTimeError(
        splitMode === 'break'
          ? 'Enter a valid break start time and at least 1 break minute.'
          : 'Enter a valid split time and gap minutes (0 or more).',
      );
      return;
    }

    if (splitMode === 'block') {
      if (splitTargetSource === 'new') {
        const trimmedTitle = splitNewTitle.trim();
        if (!trimmedTitle) {
          setTimeError('Enter a title for the new block or pick an existing one.');
          return;
        }
        splitMutation.mutate({
          breakStartAt: breakIso,
          breakMinutes: mins,
          newBlock: {
            title: trimmedTitle,
            projectId: splitNewProjectId,
            markDone: splitNewMarkDone,
            date: sessionDate || getTodayDateString(),
          },
        });
        return;
      }
      if (!splitTargetBlockId) {
        setTimeError('Pick a target block or meeting for the second half.');
        return;
      }
      splitMutation.mutate({
        breakStartAt: breakIso,
        breakMinutes: mins,
        secondBlockId: splitTargetBlockId,
      });
      return;
    }

    splitMutation.mutate({ breakStartAt: breakIso, breakMinutes: mins });
  };

  const handleAddLink = (e: FormEvent) => {
    e.preventDefault();
    if (!block) return;
    const rawUrl = linkUrl.trim();
    if (!rawUrl) return;
    const normalizedUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
    try {
      new URL(normalizedUrl);
    } catch {
      setLinkError('Enter a valid URL');
      return;
    }
    const nextLink: ExternalLink = {
      url: normalizedUrl,
      title: linkTitle.trim() || inferLinkTitle(normalizedUrl),
      source: inferLinkSource(normalizedUrl),
    };
    setLinkError(null);
    setLinkUrl('');
    setLinkTitle('');
    setAddingLink(false);
    updateBlockMutation.mutate({ externalLinks: [...block.externalLinks, nextLink] });
  };

  const handleRemoveLink = (index: number) => {
    if (!block) return;
    updateBlockMutation.mutate({
      externalLinks: block.externalLinks.filter((_, i) => i !== index),
    });
  };

  const durationMins = session ? getSessionDurationMinutes(session.startedAt, session.endedAt) : 0;
  const project = projects.find(
    (p) => p.id === (block?.projectId ?? calendarSession?.projectId ?? ''),
  );
  const goal = goals.find((g) => g.id === (block?.goalId ?? calendarSession?.goalId ?? ''));
  const sessionDate = session ? getTodayDateString(new Date(session.startedAt)) : '';
  const isDone = (block?.status ?? calendarSession?.blockStatus) === 'done';

  return (
    <DockedDrawer
      open={Boolean(sessionId)}
      onClose={() => {
        flushBlockEdits();
        onClose();
      }}
      width={520}
      ariaLabel="Session detail"
      title={
        <div className="flex items-center gap-2">
          <Pill tone={isDone ? 'energy-up' : 'accent'} dot>
            {isDone ? `Done · ${formatDuration(durationMins)}` : `Logged · ${formatDuration(durationMins)}`}
          </Pill>
          {project ? (
            <span className="inline-flex items-center gap-1.5 text-[12px] text-[#9A9A9A] min-w-0">
              <ProjectBadge
                name={project.name}
                color={project.color}
                icon={project.icon}
                size="xs"
              />
              <span className="truncate">{project.name}</span>
            </span>
          ) : null}
        </div>
      }
      headerActions={
        <div className="flex items-center gap-1.5">
          {saveState === 'saved' ? (
            <span className="text-[11px] text-[#7BE0A0] inline-flex items-center gap-1">
              <Check size={11} /> Saved
            </span>
          ) : null}
          {isDone && blockId ? (
            <Button
              variant="secondary"
              size="xs"
              leftIcon={<RotateCcw size={11} />}
              onClick={() => reopenMutation.mutate()}
              disabled={reopenMutation.isPending}
            >
              Reopen
            </Button>
          ) : null}
        </div>
      }
      footer={
        session && blockId ? (
          <div className="flex items-center justify-between gap-2">
            <Button
              variant="ghost"
              size="sm"
              leftIcon={<Trash2 size={13} />}
              onClick={() => deleteSessionMutation.mutate()}
              disabled={deleteSessionMutation.isPending}
              className="text-[#9A9A9A] hover:text-[#FF9EC5] hover:bg-[#3D1A2B]/60"
            >
              Delete session
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                flushBlockEdits();
                openBlockDrawer(blockId);
              }}
            >
              Open Full Block
            </Button>
          </div>
        ) : null
      }
    >
      {!session ? (
        <div className="py-12 text-center text-[13px] text-[#6E6E6E]">
          {fallbackCalendarQuery.isLoading ? 'Loading session…' : 'Session not found.'}
        </div>
      ) : (
        <div className="space-y-6">
          {/* Block Title & Metadata */}
          <div className="space-y-2">
            <h3 className="font-display text-[20px] font-semibold leading-snug text-[#EDEDED]">
              {block?.title ?? calendarSession?.blockTitle ?? 'Focus Session'}
            </h3>
            <div className="flex items-center flex-wrap gap-1.5">
              {sessionDate ? (
                <Pill tone="neutral" icon={<Clock size={10} />} className="tabular-nums">
                  {formatShortDate(sessionDate)} · {formatLocalTime(session.startedAt)} –{' '}
                  {session.endedAt ? formatLocalTime(session.endedAt) : 'now'}
                </Pill>
              ) : null}
              {goal ? (
                <GoalChip name={goal.name} kind={goal.kind} color={goal.color} />
              ) : null}
              {block?.isOps || calendarSession?.isOps ? (
                <Pill tone="ops" icon={<Flame size={10} />}>
                  Ops
                </Pill>
              ) : null}
              {block && block.totalFocusMinutes > durationMins ? (
                <Pill tone="neutral" className="tabular-nums">
                  Block total {formatDuration(block.totalFocusMinutes)}
                </Pill>
              ) : null}
            </div>
          </div>

          {/* LOGGED SESSION · TRIM, MOVE OR SPLIT */}
          <section className="space-y-3 pt-3 border-t border-[#2A2A2A]">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#6E6E6E]">
                Logged Session · Trim or Split
              </span>
              {session.endedAt ? (
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setReassignOpen((v) => !v);
                      setSplitOpen(false);
                      setTimeError(null);
                    }}
                    className="text-[12px] font-medium text-[#C4C4C4] hover:text-[#EDEDED] inline-flex items-center gap-1"
                  >
                    <ArrowRightLeft size={12} />
                    {reassignOpen ? 'Hide move' : 'Move session to block'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSplitOpen((v) => !v);
                      setReassignOpen(false);
                      setTimeError(null);
                    }}
                    className="text-[12px] font-medium text-[#AEB8FF] hover:text-[#D6DCFF] inline-flex items-center gap-1"
                  >
                    <Scissors size={12} />
                    {splitOpen ? 'Hide split' : 'Split'}
                  </button>
                </div>
              ) : null}
            </div>

            <form onSubmit={handleSaveTime} className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <label className="space-y-1">
                  <span className="text-[11px] text-[#9A9A9A] block">Start</span>
                  <input
                    type="datetime-local"
                    aria-label="Session start"
                    value={startLocal}
                    onChange={(e) => setStartLocal(e.target.value)}
                    disabled={!session.endedAt}
                    className="w-full h-8 px-3 rounded-[6px] bg-[#262626] border border-[#3C3C3C] text-[12px] text-[#EDEDED] tabular-nums focus:outline-none focus:border-[#5566F2] disabled:opacity-50"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[11px] text-[#9A9A9A] block">End</span>
                  <input
                    type="datetime-local"
                    aria-label="Session end"
                    value={endLocal}
                    onChange={(e) => setEndLocal(e.target.value)}
                    disabled={!session.endedAt}
                    className="w-full h-8 px-3 rounded-[6px] bg-[#262626] border border-[#3C3C3C] text-[12px] text-[#EDEDED] tabular-nums focus:outline-none focus:border-[#5566F2] disabled:opacity-50"
                  />
                </label>
              </div>

              {session.endedAt ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[12px]">
                    {timeError ? <span className="text-[#FF9EC5]">{timeError}</span> : null}
                    {!timeError && timeMessage ? (
                      <span className="text-[#7BE0A0]">{timeMessage}</span>
                    ) : null}
                  </div>
                  <Button
                    type="submit"
                    variant="primary"
                    size="xs"
                    disabled={trimMutation.isPending}
                  >
                    Save time
                  </Button>
                </div>
              ) : (
                <div className="text-[12px] text-[#9A9A9A]">
                  Session is currently running — drag its edges in Calendar or adjust in Focus.
                </div>
              )}
            </form>

            {/* Reassign Session to Another Block */}
            {reassignOpen && session.endedAt ? (
              <div className="space-y-2 pt-3 border-t border-[#2A2A2A]">
                <div className="text-[12px] text-[#C4C4C4]">
                  Move this entire logged session onto a different block or meeting:
                </div>
                <div className="flex items-center gap-2 px-2.5 h-8 rounded-[6px] bg-[#181818] border border-[#2A2A2A] focus-within:border-[#5566F2]">
                  <Search size={12} className="text-[#6E6E6E] shrink-0" />
                  <input
                    type="text"
                    aria-label="Search target block to move session"
                    value={reassignSearch}
                    onChange={(e) => setReassignSearch(e.target.value)}
                    placeholder="Filter blocks or meetings…"
                    className="flex-1 bg-transparent text-[12px] text-[#EDEDED] placeholder:text-[#6E6E6E] focus:outline-none"
                  />
                </div>
                <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
                  {filteredReassignTargets.length === 0 ? (
                    <div className="text-[12px] text-[#6E6E6E] py-2">No other blocks available.</div>
                  ) : (
                    filteredReassignTargets.map((item) => {
                      const proj = item.projectId ? projectsById.get(item.projectId) : undefined;
                      return (
                        <button
                          key={`reassign-${item.id}`}
                          type="button"
                          disabled={trimMutation.isPending}
                          onClick={() => handleReassignBlock(item.id)}
                          className="w-full px-2.5 py-1.5 rounded-[7px] bg-[#1C1C1C] border border-[#2A2A2A] hover:border-[#5566F2] text-left flex items-center justify-between gap-2 transition-colors"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {item.kind === 'meeting' ? (
                              <Video size={12} className="text-[#AEB8FF] shrink-0" />
                            ) : proj ? (
                              <ProjectBadge
                                name={proj.name}
                                color={proj.color}
                                icon={proj.icon}
                                size="xs"
                              />
                            ) : null}
                            <div className="min-w-0">
                              <div className="text-[12.5px] font-medium text-[#EDEDED] truncate">
                                {item.title}
                              </div>
                              <div className="text-[11px] text-[#9A9A9A] truncate">
                                {item.subtitle}
                              </div>
                            </div>
                          </div>
                          {item.overlaps ? (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#242A54] text-[#AEB8FF] shrink-0">
                              Overlaps
                            </span>
                          ) : null}
                        </button>
                      );
                    })
                  )}
                </div>
              </div>
            ) : null}

            {/* Split Session (Break OR Another Block) */}
            {splitOpen && session.endedAt ? (
              <form
                onSubmit={handleSplitSubmit}
                className="space-y-3 pt-3 border-t border-[#2A2A2A]"
              >
                <div
                  role="radiogroup"
                  aria-label="Split mode"
                  className="inline-flex rounded-[7px] bg-[#181818] border border-[#2A2A2A] p-0.5"
                >
                  <button
                    type="button"
                    role="radio"
                    aria-checked={splitMode === 'break'}
                    onClick={() => {
                      setSplitMode('break');
                      if (splitBreakMinutes === '0') setSplitBreakMinutes('15');
                      setTimeError(null);
                    }}
                    className={[
                      'h-7 px-2.5 rounded-[5px] text-[11.5px] font-medium transition-colors',
                      splitMode === 'break'
                        ? 'bg-[#262626] text-[#EDEDED]'
                        : 'text-[#9A9A9A] hover:text-[#EDEDED]',
                    ].join(' ')}
                  >
                    Split out break
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={splitMode === 'block'}
                    onClick={() => {
                      setSplitMode('block');
                      setSplitBreakMinutes('0');
                      setTimeError(null);
                    }}
                    className={[
                      'h-7 px-2.5 rounded-[5px] text-[11.5px] font-medium transition-colors',
                      splitMode === 'block'
                        ? 'bg-[#1F2759] text-[#D6DCFF]'
                        : 'text-[#9A9A9A] hover:text-[#EDEDED]',
                    ].join(' ')}
                  >
                    Split into another block
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#9A9A9A] block">
                      {splitMode === 'break' ? 'Break start' : 'Split at'}
                    </span>
                    <input
                      type="datetime-local"
                      aria-label={splitMode === 'break' ? 'Break start' : 'Split at'}
                      value={splitBreakStart}
                      onChange={(e) => setSplitBreakStart(e.target.value)}
                      className="w-full h-8 px-3 rounded-[6px] bg-[#262626] border border-[#3C3C3C] text-[12px] text-[#EDEDED] tabular-nums focus:outline-none focus:border-[#5566F2]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] text-[#9A9A9A] block">
                      {splitMode === 'break' ? 'Break minutes' : 'Gap minutes (0 = seamless)'}
                    </span>
                    <input
                      type="number"
                      aria-label={splitMode === 'break' ? 'Break minutes' : 'Gap minutes'}
                      min={splitMode === 'break' ? 1 : 0}
                      max={300}
                      value={splitBreakMinutes}
                      onChange={(e) => setSplitBreakMinutes(e.target.value)}
                      className="w-full h-8 px-3 rounded-[6px] bg-[#262626] border border-[#3C3C3C] text-[12px] text-[#EDEDED] tabular-nums focus:outline-none focus:border-[#5566F2]"
                    />
                  </label>
                </div>

                {splitMode === 'block' ? (
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-[11.5px]">
                      <button
                        type="button"
                        onClick={() => setSplitTargetSource('existing')}
                        className={
                          splitTargetSource === 'existing'
                            ? 'text-[#AEB8FF] font-medium'
                            : 'text-[#9A9A9A] hover:text-[#EDEDED]'
                        }
                      >
                        Existing block / meeting
                      </button>
                      <span className="text-[#4E4E4E]">·</span>
                      <button
                        type="button"
                        onClick={() => setSplitTargetSource('new')}
                        className={
                          splitTargetSource === 'new'
                            ? 'text-[#AEB8FF] font-medium'
                            : 'text-[#9A9A9A] hover:text-[#EDEDED]'
                        }
                      >
                        + New block
                      </button>
                    </div>

                    {splitTargetSource === 'existing' ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-2 px-2.5 h-8 rounded-[6px] bg-[#181818] border border-[#2A2A2A] focus-within:border-[#5566F2]">
                          <Search size={12} className="text-[#6E6E6E] shrink-0" />
                          <input
                            type="text"
                            aria-label="Filter second block"
                            value={splitTargetSearch}
                            onChange={(e) => setSplitTargetSearch(e.target.value)}
                            placeholder="Filter blocks or meetings…"
                            className="flex-1 bg-transparent text-[12px] text-[#EDEDED] placeholder:text-[#6E6E6E] focus:outline-none"
                          />
                        </div>
                        <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                          {filteredSplitTargets.length === 0 ? (
                            <div className="text-[12px] text-[#6E6E6E] py-1.5">
                              No matching blocks. Switch to "+ New block" above.
                            </div>
                          ) : (
                            filteredSplitTargets.map((item) => {
                              const selected = splitTargetBlockId === item.id;
                              const proj = item.projectId ? projectsById.get(item.projectId) : undefined;
                              return (
                                <button
                                  key={`split-target-${item.id}`}
                                  type="button"
                                  onClick={() => setSplitTargetBlockId(item.id)}
                                  className={[
                                    'w-full px-2.5 py-1.5 rounded-[7px] border text-left flex items-center justify-between gap-2 transition-colors',
                                    selected
                                      ? 'bg-[#1F2759] border-[#5566F2] text-[#EDEDED]'
                                      : 'bg-[#1C1C1C] border-[#2A2A2A] text-[#C4C4C4] hover:border-[#3C3C3C]',
                                  ].join(' ')}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    {item.kind === 'meeting' ? (
                                      <Video size={11} className="text-[#AEB8FF] shrink-0" />
                                    ) : proj ? (
                                      <ProjectBadge
                                        name={proj.name}
                                        color={proj.color}
                                        icon={proj.icon}
                                        size="xs"
                                      />
                                    ) : null}
                                    <span className="text-[12.5px] font-medium text-[#EDEDED] truncate">
                                      {item.title}
                                    </span>
                                  </div>
                                  <span className="text-[10.5px] text-[#9A9A9A] shrink-0 truncate max-w-[140px]">
                                    {item.subtitle}
                                  </span>
                                </button>
                              );
                            })
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-[8px] bg-[#181818] border border-[#2A2A2A] p-2.5 space-y-2">
                        <input
                          type="text"
                          aria-label="Second block title"
                          value={splitNewTitle}
                          onChange={(e) => setSplitNewTitle(e.target.value)}
                          placeholder="What did you work on in the second half?"
                          className="w-full h-8 px-2.5 rounded-[6px] bg-[#222222] border border-[#3C3C3C] text-[12.5px] text-[#EDEDED] placeholder:text-[#6E6E6E] focus:outline-none focus:border-[#5566F2]"
                        />
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <SelectPopover
                            ariaLabel="Second block project"
                            menuTitle="Project"
                            value={splitNewProjectId}
                            searchable
                            onChange={setSplitNewProjectId}
                            options={projects.map((p) => ({
                              value: p.id,
                              label: p.name,
                              leading: (
                                <ProjectBadge
                                  name={p.name}
                                  color={p.color}
                                  icon={p.icon}
                                  size="xs"
                                />
                              ),
                            }))}
                          />
                          <label className="inline-flex items-center gap-1.5 text-[11.5px] text-[#C4C4C4] cursor-pointer">
                            <input
                              type="checkbox"
                              checked={splitNewMarkDone}
                              onChange={(e) => setSplitNewMarkDone(e.target.checked)}
                              className="accent-[#3B4BD8]"
                            />
                            <span>Mark done</span>
                          </label>
                        </div>
                      </div>
                    )}
                  </div>
                ) : null}

                <div className="flex items-center justify-end gap-1.5">
                  <Button variant="ghost" size="xs" onClick={() => setSplitOpen(false)}>
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    variant="accent-soft"
                    size="xs"
                    disabled={splitMutation.isPending}
                  >
                    {splitMode === 'break' ? 'Split out break' : 'Split into block'}
                  </Button>
                </div>
              </form>
            ) : null}
          </section>

          {/* OUTCOME + ENERGY */}
          {block ? (
            <section className="space-y-2.5 pt-3 border-t border-[#2A2A2A]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#6E6E6E]">
                  Outcome
                </span>
                <div className="flex items-center gap-1">
                  {(['up', 'neutral', 'down'] as EnergySignal[]).map((sig) => {
                    const active = block.energySignal === sig;
                    const label = sig === 'up' ? 'Energy +' : sig === 'down' ? 'Energy −' : 'Neutral';
                    const Icon = sig === 'up' ? ArrowUp : sig === 'down' ? ArrowDown : Minus;
                    return (
                      <button
                        key={sig}
                        type="button"
                        onClick={() =>
                          updateBlockMutation.mutate({
                            energySignal: active ? null : sig,
                          })
                        }
                        className={[
                          'h-6 px-2 rounded-[6px] text-[11px] font-medium inline-flex items-center gap-1 border transition-colors',
                          active
                            ? sig === 'up'
                              ? 'bg-[#14331F] border-[#2FB463]/60 text-[#7BE0A0]'
                              : sig === 'down'
                                ? 'bg-[#3D1A2B] border-[#EC659B]/60 text-[#FF9EC5]'
                                : 'bg-[#2A2A2A] border-[#A3A3A3]/50 text-[#EDEDED]'
                            : 'bg-transparent border-[#2A2A2A] text-[#6E6E6E] hover:text-[#C4C4C4] hover:border-[#3C3C3C]',
                        ].join(' ')}
                      >
                        <Icon size={10} />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <input
                type="text"
                value={outcomeDraft}
                onChange={(e) => setOutcomeDraft(e.target.value)}
                onBlur={flushBlockEdits}
                placeholder="One-line outcome for this completed block…"
                className="w-full h-9 px-3 rounded-[8px] bg-[#171717] border border-[#2A2A2A] focus:border-[#5566F2] text-[13px] text-[#EDEDED] placeholder:text-[#6E6E6E] focus:outline-none"
              />
            </section>
          ) : null}

          {/* AUTO SUMMARY */}
          {block ? (
            <AutoSummarySection
              summary={block.autoSummary}
              onSave={(next) => updateBlockMutation.mutate({ autoSummary: next })}
              saving={updateBlockMutation.isPending}
            />
          ) : null}

          {/* LINKS */}
          {block ? (
            <section className="space-y-2 pt-3 border-t border-[#2A2A2A]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#6E6E6E] flex items-center gap-1.5">
                  <Link2 size={12} />
                  Links
                </span>
                {!addingLink ? (
                  <button
                    type="button"
                    onClick={() => setAddingLink(true)}
                    className="text-[12px] font-medium text-[#AEB8FF] hover:text-[#D6DCFF] inline-flex items-center gap-1"
                  >
                    <Plus size={12} />
                    Add link
                  </button>
                ) : null}
              </div>

              {block.externalLinks.length > 0 ? (
                <div className="flex items-center flex-wrap gap-1.5">
                  {block.externalLinks.map((link, idx) => (
                    <LinkChip
                      key={`${link.url}-${idx}`}
                      link={link}
                      onRemove={() => handleRemoveLink(idx)}
                    />
                  ))}
                </div>
              ) : !addingLink ? (
                <div className="text-[12px] text-[#6E6E6E]">No links attached.</div>
              ) : null}

              {addingLink ? (
                <form onSubmit={handleAddLink} className="space-y-2 pt-1">
                  <div className="flex items-center gap-2">
                    <input
                      autoFocus
                      type="text"
                      value={linkUrl}
                      onChange={(e) => setLinkUrl(e.target.value)}
                      placeholder="https://notion.so/…"
                      className="flex-1 h-8 px-3 rounded-[6px] bg-[#262626] border border-[#3C3C3C] text-[12.5px] text-[#EDEDED] placeholder:text-[#6E6E6E] focus:outline-none focus:border-[#5566F2]"
                    />
                    <input
                      type="text"
                      value={linkTitle}
                      onChange={(e) => setLinkTitle(e.target.value)}
                      placeholder="Label"
                      className="w-32 h-8 px-3 rounded-[6px] bg-[#262626] border border-[#3C3C3C] text-[12.5px] text-[#EDEDED] placeholder:text-[#6E6E6E] focus:outline-none focus:border-[#5566F2]"
                    />
                  </div>
                  {linkError ? <div className="text-[11.5px] text-[#FF9EC5]">{linkError}</div> : null}
                  <div className="flex items-center gap-1.5">
                    <Button type="submit" variant="primary" size="xs">
                      Save link
                    </Button>
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => {
                        setAddingLink(false);
                        setLinkError(null);
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              ) : null}
            </section>
          ) : null}

          {/* NOTES & AI CONTEXT */}
          {block ? (
            <section className="space-y-2 pt-3 border-t border-[#2A2A2A]">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-[0.07em] text-[#6E6E6E]">
                  Notes &amp; AI Context
                </span>
                <span className="text-[11px] text-[#6E6E6E]">⌘S to save</span>
              </div>
              <textarea
                value={notesDraft}
                onChange={(e) => setNotesDraft(e.target.value)}
                onBlur={flushBlockEdits}
                rows={6}
                placeholder="Notes, implementation links, or AI context…"
                className="w-full px-3 py-2.5 rounded-[8px] bg-[#171717] border border-[#2A2A2A] focus:border-[#5566F2] text-[13px] leading-relaxed text-[#EDEDED] placeholder:text-[#6E6E6E] focus:outline-none resize-y"
              />
            </section>
          ) : null}
        </div>
      )}
    </DockedDrawer>
  );
}
