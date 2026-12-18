import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  type Block,
  type CalendarEvent,
  type GoalWithStats,
  type ProjectWithStats,
  SYSTEM_OTHER_PROJECT_ID,
} from '@veyra/core/types';
import {
  Calendar,
  Check,
  Clock,
  Flame,
  Plus,
  Search,
  Target,
  Video,
  X,
} from 'lucide-react';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { apiClient } from '../api/client';
import { invalidateBlockRelated, useBlocksQuery } from '../api/queries';
import { Button } from '../components/Button';
import { GoalKindIconBadge } from '../components/GoalChip';
import { ModalSheet } from '../components/ModalSheet';
import { ProjectBadge } from '../components/ProjectBadge';
import { SelectPopover } from '../components/SelectPopover';
import { goalChipStyle } from '../components/goalTint';
import {
  formatDuration,
  formatLocalTime,
  formatShortDate,
} from '../components/icons';
import {
  formatGridMinutesHHMM,
  gridMinutesToLocalIso,
  isSlotInPast,
  parseHHMMToGridMinutes,
} from './calendar-drag';

export interface CalendarSlotTarget {
  date: string;
  startMin: number;
  endMin: number;
}

export interface CalendarSlotModalProps {
  target: CalendarSlotTarget | null;
  dayMeetings: CalendarEvent[];
  projects: ProjectWithStats[];
  goals: GoalWithStats[];
  onClose: () => void;
}

type SlotMode = 'log' | 'plan';
type BlockSource = 'new' | 'existing';

export function CalendarSlotModal({
  target,
  dayMeetings,
  projects,
  goals,
  onClose,
}: CalendarSlotModalProps) {
  const queryClient = useQueryClient();
  const titleInputRef = useRef<HTMLInputElement>(null);

  const activeProjects = useMemo(
    () => projects.filter((p) => p.status !== 'archived'),
    [projects],
  );
  const projectsById = useMemo(
    () => new Map(projects.map((p) => [p.id, p])),
    [projects],
  );

  const openBlocksQuery = useBlocksQuery({ status: 'todo' }, Boolean(target));
  const openBlocks = openBlocksQuery.data?.blocks ?? [];

  const [mode, setMode] = useState<SlotMode>('log');
  const [source, setSource] = useState<BlockSource>('new');
  const [startHHMM, setStartHHMM] = useState('09:00');
  const [endHHMM, setEndHHMM] = useState('10:00');

  // New block inline form state
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState<string>(SYSTEM_OTHER_PROJECT_ID);
  const [goalId, setGoalId] = useState<string>('');
  const [isOps, setIsOps] = useState(false);
  const [markDone, setMarkDone] = useState(true);

  // Existing block / meeting picker state
  const [selectedExistingId, setSelectedExistingId] = useState<string>('');
  const [existingSearch, setExistingSearch] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!target) return;
    const past = isSlotInPast(target.date, target.endMin);
    setMode(past ? 'log' : 'plan');
    setSource('new');
    setStartHHMM(formatGridMinutesHHMM(target.startMin));
    setEndHHMM(formatGridMinutesHHMM(target.endMin));
    setTitle('');
    const defaultProj =
      activeProjects.find((p) => !p.isSystem) ?? activeProjects[0] ?? null;
    setProjectId(defaultProj?.id ?? SYSTEM_OTHER_PROJECT_ID);
    setGoalId(defaultProj?.defaultGoalId ?? '');
    setIsOps(false);
    setMarkDone(true);
    setSelectedExistingId('');
    setExistingSearch('');
    setError(null);
    window.setTimeout(() => titleInputRef.current?.focus(), 30);
  }, [target, activeProjects]);

  const parsedTimes = useMemo(() => {
    if (!target) return null;
    const sMin = parseHHMMToGridMinutes(startHHMM);
    const eMin = parseHHMMToGridMinutes(endHHMM);
    if (sMin === null || eMin === null) return null;
    const startIso = gridMinutesToLocalIso(target.date, sMin);
    const endIso = gridMinutesToLocalIso(target.date, eMin);
    const durationMins = eMin - sMin;
    return { sMin, eMin, startIso, endIso, durationMins };
  }, [target, startHHMM, endHHMM]);

  // Rank overlapping meetings from this day first, then other day meetings, then open blocks
  const existingOptions = useMemo(() => {
    const slotStartMs = parsedTimes ? Date.parse(parsedTimes.startIso) : Number.NaN;
    const slotEndMs = parsedTimes ? Date.parse(parsedTimes.endIso) : Number.NaN;
    const needle = existingSearch.trim().toLowerCase();

    const overlappingMeetings: CalendarEvent[] = [];
    const otherMeetings: CalendarEvent[] = [];
    for (const ev of dayMeetings) {
      const mStart = Date.parse(ev.startAt);
      const mEnd = Date.parse(ev.endAt);
      const overlaps =
        !Number.isNaN(slotStartMs) &&
        !Number.isNaN(slotEndMs) &&
        mStart < slotEndMs &&
        slotStartMs < mEnd;
      if (overlaps) overlappingMeetings.push(ev);
      else otherMeetings.push(ev);
    }

    type PickerRow =
      | { kind: 'meeting'; id: string; title: string; projectId: string | null; subtitle: string; overlaps: boolean }
      | { kind: 'block'; id: string; title: string; projectId: string; subtitle: string; block: Block };

    const rows: PickerRow[] = [];
    const seenIds = new Set<string>();

    for (const ev of [...overlappingMeetings, ...otherMeetings]) {
      if (seenIds.has(ev.id)) continue;
      seenIds.add(ev.id);
      const proj = ev.projectId ? projectsById.get(ev.projectId) : undefined;
      const hay = `${ev.title} ${proj?.name ?? ''} meeting`.toLowerCase();
      if (needle && !hay.includes(needle)) continue;
      rows.push({
        kind: 'meeting',
        id: ev.id,
        title: ev.title,
        projectId: ev.projectId,
        subtitle: `${formatLocalTime(ev.startAt)} – ${formatLocalTime(ev.endAt)}${proj ? ` · ${proj.name}` : ''}`,
        overlaps: overlappingMeetings.includes(ev),
      });
    }

    for (const blk of openBlocks) {
      if (seenIds.has(blk.id)) continue;
      seenIds.add(blk.id);
      const proj = projectsById.get(blk.projectId);
      const hay = `${blk.title} ${proj?.name ?? ''} ${blk.bucket}`.toLowerCase();
      if (needle && !hay.includes(needle)) continue;
      const bucketLabel =
        blk.bucket === 'scheduled' && blk.scheduledDate
          ? formatShortDate(blk.scheduledDate)
          : blk.bucket;
      rows.push({
        kind: 'block',
        id: blk.id,
        title: blk.title,
        projectId: blk.projectId,
        subtitle: [proj?.name, bucketLabel].filter(Boolean).join(' · '),
        block: blk,
      });
    }

    return rows;
  }, [dayMeetings, openBlocks, parsedTimes, existingSearch, projectsById]);

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!target || !parsedTimes) {
        throw new Error('Enter valid start and end times.');
      }
      if (parsedTimes.durationMins <= 0) {
        throw new Error('End time must be after start time.');
      }
      if (mode === 'log' && Date.parse(parsedTimes.endIso) > Date.now() + 60_000) {
        throw new Error('Logged session end time cannot be in the future.');
      }

      if (mode === 'log') {
        let blockId = selectedExistingId;
        if (source === 'new') {
          const trimmed = title.trim();
          if (!trimmed) {
            throw new Error('Enter a block title or pick an existing block.');
          }
          const created = await apiClient.createBlock({
            title: trimmed,
            projectId,
            goalId: goalId || null,
            isOps,
            bucket: 'scheduled',
            scheduledDate: target.date,
          });
          blockId = created.block.id;
        }
        if (!blockId) {
          throw new Error('Pick a block or meeting to log this session on.');
        }

        await apiClient.logSession({
          blockId,
          startedAt: parsedTimes.startIso,
          endedAt: parsedTimes.endIso,
        });

        if (source === 'new' && markDone) {
          await apiClient.completeFocus({ blockId });
        }
        return blockId;
      }

      // Plan slot mode
      if (source === 'new') {
        const trimmed = title.trim();
        if (!trimmed) {
          throw new Error('Enter a block title or pick an existing block.');
        }
        const created = await apiClient.createBlock({
          title: trimmed,
          projectId,
          goalId: goalId || null,
          isOps,
          bucket: 'scheduled',
          scheduledDate: target.date,
          plannedStartAt: parsedTimes.startIso,
          plannedEndAt: parsedTimes.endIso,
        });
        return created.block.id;
      }

      if (!selectedExistingId) {
        throw new Error('Pick an open block to place in this slot.');
      }
      await apiClient.moveBlock(selectedExistingId, {
        bucket: 'scheduled',
        scheduledDate: target.date,
        plannedStartAt: parsedTimes.startIso,
        plannedEndAt: parsedTimes.endIso,
      });
      return selectedExistingId;
    },
    onSuccess: (blockId) => {
      invalidateBlockRelated(queryClient, blockId);
      onClose();
    },
    onError: (err) => {
      setError(err instanceof Error ? err.message : 'Failed to save calendar slot');
    },
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    submitMutation.mutate();
  };

  const handleProjectChange = (nextId: string) => {
    setProjectId(nextId);
    const proj = activeProjects.find((p) => p.id === nextId);
    if (proj?.defaultGoalId) {
      setGoalId(proj.defaultGoalId);
    }
  };

  const selectedGoal = goalId ? goals.find((g) => g.id === goalId) : undefined;
  const durationLabel =
    parsedTimes && parsedTimes.durationMins > 0
      ? formatDuration(parsedTimes.durationMins)
      : '—';

  const canSubmit =
    !submitMutation.isPending &&
    Boolean(parsedTimes && parsedTimes.durationMins > 0) &&
    (source === 'new' ? title.trim().length > 0 : Boolean(selectedExistingId));

  return (
    <ModalSheet
      open={Boolean(target)}
      onClose={onClose}
      width={520}
      ariaLabel="Calendar time slot"
      title={mode === 'log' ? 'Log Session in Calendar' : 'Plan Slot in Calendar'}
      subtitle={
        target ? `${formatShortDate(target.date)} · ${durationLabel}` : undefined
      }
    >
      {target ? (
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Time Range + Mode Switcher */}
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="inline-flex items-center gap-1.5">
              <Clock size={12} className="text-[#9A9A9A]" />
              <input
                type="time"
                aria-label="Slot start time"
                value={startHHMM}
                onChange={(e) => {
                  setStartHHMM(e.target.value);
                  setError(null);
                }}
                className="h-8 px-2.5 rounded-[6px] bg-[#262626] border border-[#3C3C3C] text-[12.5px] text-[#EDEDED] tabular-nums focus:outline-none focus:border-[#5566F2]"
              />
              <span className="text-[12px] text-[#6E6E6E]">to</span>
              <input
                type="time"
                aria-label="Slot end time"
                value={endHHMM}
                onChange={(e) => {
                  setEndHHMM(e.target.value);
                  setError(null);
                }}
                className="h-8 px-2.5 rounded-[6px] bg-[#262626] border border-[#3C3C3C] text-[12.5px] text-[#EDEDED] tabular-nums focus:outline-none focus:border-[#5566F2]"
              />
              <span className="text-[11.5px] text-[#9A9A9A] tabular-nums pl-1">
                {durationLabel}
              </span>
            </div>

            <div
              role="radiogroup"
              aria-label="Slot mode"
              className="inline-flex rounded-[7px] bg-[#181818] border border-[#2A2A2A] p-0.5"
            >
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'log'}
                onClick={() => {
                  setMode('log');
                  setError(null);
                }}
                className={[
                  'h-7 px-2.5 rounded-[5px] text-[11.5px] font-medium transition-colors inline-flex items-center gap-1.5',
                  mode === 'log'
                    ? 'bg-[#1F2759] text-[#D6DCFF] border border-[#3B4BD8]'
                    : 'text-[#9A9A9A] hover:text-[#EDEDED] border border-transparent',
                ].join(' ')}
              >
                <Check size={11} />
                <span>Log session</span>
              </button>
              <button
                type="button"
                role="radio"
                aria-checked={mode === 'plan'}
                onClick={() => {
                  setMode('plan');
                  setError(null);
                }}
                className={[
                  'h-7 px-2.5 rounded-[5px] text-[11.5px] font-medium transition-colors inline-flex items-center gap-1.5',
                  mode === 'plan'
                    ? 'bg-[#171A30] text-[#D6DCFF] border border-dashed border-[#3B4BD8]'
                    : 'text-[#9A9A9A] hover:text-[#EDEDED] border border-transparent',
                ].join(' ')}
              >
                <Calendar size={11} />
                <span>Plan slot</span>
              </button>
            </div>
          </div>

          {/* New Block Inline Form */}
          <div
            className={[
              'rounded-[9px] border p-3 space-y-2.5 transition-colors',
              source === 'new'
                ? 'bg-[#181818] border-[#3C3C3C]'
                : 'bg-[#151515] border-[#262626] opacity-75',
            ].join(' ')}
            onClick={() => {
              if (source !== 'new') setSource('new');
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#9A9A9A] inline-flex items-center gap-1.5">
                <Plus size={11} />
                New block
              </span>
              {source === 'existing' ? (
                <button
                  type="button"
                  onClick={() => {
                    setSource('new');
                    setSelectedExistingId('');
                    window.setTimeout(() => titleInputRef.current?.focus(), 20);
                  }}
                  className="text-[11px] text-[#AEB8FF] hover:text-[#D6DCFF]"
                >
                  Switch to new block
                </button>
              ) : null}
            </div>

            <input
              ref={titleInputRef}
              type="text"
              aria-label="New block title"
              value={title}
              onFocus={() => setSource('new')}
              onChange={(e) => {
                setTitle(e.target.value);
                if (source !== 'new') setSource('new');
                setError(null);
              }}
              placeholder={
                mode === 'log'
                  ? 'What did you work on in this slot?'
                  : 'What do you plan to work on?'
              }
              className="w-full bg-transparent text-[14.5px] font-medium text-[#EDEDED] placeholder:text-[#6E6E6E] focus:outline-none"
            />

            <div className="flex items-center flex-wrap gap-1.5">
              <SelectPopover
                ariaLabel="Slot project"
                menuTitle="Project"
                value={projectId}
                searchable
                searchPlaceholder="Filter projects…"
                onChange={handleProjectChange}
                options={activeProjects.map((p) => ({
                  value: p.id,
                  label: p.name,
                  leading: (
                    <ProjectBadge name={p.name} color={p.color} icon={p.icon} size="xs" />
                  ),
                }))}
              />

              <SelectPopover
                ariaLabel="Slot goal"
                menuTitle="Goal"
                value={goalId}
                placeholder="No goal"
                onChange={setGoalId}
                triggerStyle={selectedGoal ? goalChipStyle(selectedGoal.color) : undefined}
                triggerClassName={selectedGoal ? '' : 'text-[#9A9A9A]'}
                leading={
                  selectedGoal ? (
                    <GoalKindIconBadge
                      kind={selectedGoal.kind}
                      color={selectedGoal.color}
                      size="xs"
                    />
                  ) : (
                    <Target size={12} className="text-[#6E6E6E] shrink-0" />
                  )
                }
                options={[
                  { value: '', label: 'No goal', muted: true },
                  ...goals.map((g) => ({
                    value: g.id,
                    label: g.name,
                    leading: <GoalKindIconBadge kind={g.kind} color={g.color} size="xs" />,
                  })),
                ]}
              />

              <button
                type="button"
                onClick={() => setIsOps((v) => !v)}
                className={[
                  'inline-flex items-center gap-1.5 h-9 px-3 rounded-[8px] border text-[12.5px] font-medium transition-colors',
                  isOps
                    ? 'bg-[#3A3110] border-[#E8B417]/45 text-[#F2D06B]'
                    : 'bg-[#262626] border-[#3C3C3C] text-[#9A9A9A] hover:text-[#EDEDED]',
                ].join(' ')}
              >
                <Flame size={11} />
                <span>Ops</span>
              </button>
            </div>

            {mode === 'log' ? (
              <label className="inline-flex items-center gap-2 text-[12px] text-[#C4C4C4] cursor-pointer pt-0.5 select-none">
                <input
                  type="checkbox"
                  checked={markDone}
                  onChange={(e) => setMarkDone(e.target.checked)}
                  className="rounded border-[#3C3C3C] bg-[#262626] accent-[#3B4BD8]"
                />
                <span>Mark block done</span>
              </label>
            ) : null}
          </div>

          {/* Or pick an existing block or meeting */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#6E6E6E]">
                {mode === 'log'
                  ? 'Or log on a meeting / existing block'
                  : 'Or place an existing open block'}
              </span>
            </div>

            <div className="flex items-center gap-2 px-2.5 h-8 rounded-[7px] bg-[#181818] border border-[#2A2A2A] focus-within:border-[#5566F2]">
              <Search size={12} className="text-[#6E6E6E] shrink-0" />
              <input
                type="text"
                aria-label="Filter existing blocks and meetings"
                value={existingSearch}
                onChange={(e) => setExistingSearch(e.target.value)}
                placeholder="Filter meetings or open blocks…"
                className="flex-1 bg-transparent text-[12px] text-[#EDEDED] placeholder:text-[#6E6E6E] focus:outline-none"
              />
            </div>

            <div className="max-h-44 overflow-y-auto space-y-1 pr-1">
              {openBlocksQuery.isLoading && existingOptions.length === 0 ? (
                <div className="text-[12px] text-[#6E6E6E] py-2">Loading blocks…</div>
              ) : existingOptions.length === 0 ? (
                <div className="text-[12px] text-[#6E6E6E] py-2">
                  No matching meetings or open blocks.
                </div>
              ) : (
                existingOptions
                  .filter((row) => mode === 'log' || row.kind === 'block')
                  .map((row) => {
                    const active = source === 'existing' && selectedExistingId === row.id;
                    const proj = row.projectId ? projectsById.get(row.projectId) : undefined;
                    return (
                      <button
                        key={`${row.kind}-${row.id}`}
                        type="button"
                        onClick={() => {
                          setSource('existing');
                          setSelectedExistingId(row.id);
                          setError(null);
                        }}
                        className={[
                          'w-full px-2.5 py-1.5 rounded-[7px] border text-left transition-colors flex items-center justify-between gap-2',
                          active
                            ? 'bg-[#1F2759] border-[#5566F2] text-[#EDEDED]'
                            : 'bg-[#1C1C1C] border-[#2A2A2A] text-[#C4C4C4] hover:border-[#3C3C3C]',
                        ].join(' ')}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {row.kind === 'meeting' ? (
                            <Video size={12} className="text-[#AEB8FF] shrink-0" />
                          ) : proj ? (
                            <ProjectBadge
                              name={proj.name}
                              color={proj.color}
                              icon={proj.icon}
                              size="xs"
                            />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-[#6E6E6E] shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-medium truncate text-[#EDEDED]">
                              {row.title}
                            </div>
                            <div className="text-[11px] text-[#9A9A9A] truncate tabular-nums">
                              {row.subtitle}
                            </div>
                          </div>
                        </div>
                        {row.kind === 'meeting' && row.overlaps ? (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-[#242A54] text-[#AEB8FF] shrink-0">
                            In slot
                          </span>
                        ) : null}
                      </button>
                    );
                  })
              )}
            </div>
          </div>

          {error ? <div className="text-[12px] text-[#FF9EC5]">{error}</div> : null}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#2A2A2A]">
            <Button variant="ghost" size="sm" onClick={onClose}>
              <X size={12} /> Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" disabled={!canSubmit}>
              {submitMutation.isPending
                ? 'Saving…'
                : mode === 'log'
                  ? 'Log Session'
                  : 'Place Planned'}
            </Button>
          </div>
        </form>
      ) : null}
    </ModalSheet>
  );
}
