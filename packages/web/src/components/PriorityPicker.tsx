import type { BlockPriority } from '@veyra/core/types';
import { ArrowDown, ArrowUp, Minus } from 'lucide-react';

export function nextBlockPriority(current: BlockPriority = 'normal'): BlockPriority {
  if (current === 'normal') return 'high';
  if (current === 'high') return 'low';
  return 'normal';
}

export interface PriorityBadgeProps {
  priority?: BlockPriority | null;
  /** Icon-only / ultra-compact treatment for dense rows like CommandPalette or Plan cards. */
  compact?: boolean;
  className?: string;
}

/**
 * Renders a calm priority indicator ONLY for `high` and `low` blocks.
 * `normal` intentionally renders nothing so cards stay quiet by default.
 */
export function PriorityBadge({ priority, compact = false, className = '' }: PriorityBadgeProps) {
  if (!priority || priority === 'normal') {
    return null;
  }

  if (priority === 'high') {
    return (
      <span
        data-testid="priority-badge-high"
        title="High priority"
        aria-label="High priority"
        className={[
          'inline-flex items-center gap-1 rounded-[5px] border font-medium leading-none select-none shrink-0',
          'bg-[#3D2410] border-[#F07C2A]/45 text-[#F5A66B]',
          compact ? 'h-[18px] px-1 text-[10px]' : 'h-[20px] px-1.5 text-[10.5px]',
          className,
        ].join(' ')}
      >
        <ArrowUp size={compact ? 10 : 11} strokeWidth={2.25} />
        {!compact ? <span>High</span> : null}
      </span>
    );
  }

  return (
    <span
      data-testid="priority-badge-low"
      title="Low priority"
      aria-label="Low priority"
      className={[
        'inline-flex items-center gap-1 rounded-[5px] border font-medium leading-none select-none shrink-0',
        'bg-[#222222] border-[#303030] text-[#7E7E7E]',
        compact ? 'h-[18px] px-1 text-[10px]' : 'h-[20px] px-1.5 text-[10.5px]',
        className,
      ].join(' ')}
    >
      <ArrowDown size={compact ? 10 : 11} strokeWidth={2.25} />
      {!compact ? <span>Low</span> : null}
    </span>
  );
}

export interface PriorityPickerProps {
  value: BlockPriority;
  onChange: (next: BlockPriority) => void;
  disabled?: boolean;
  size?: 'sm' | 'xs';
  variant?: 'segmented' | 'cycle';
  className?: string;
}

const PRIORITY_OPTIONS: Array<{
  value: BlockPriority;
  label: string;
}> = [
  { value: 'high', label: 'High' },
  { value: 'normal', label: 'Normal' },
  { value: 'low', label: 'Low' },
];

export function PriorityPicker({
  value,
  onChange,
  disabled = false,
  size = 'sm',
  variant = 'segmented',
  className = '',
}: PriorityPickerProps) {
  if (variant === 'cycle') {
    const isHigh = value === 'high';
    const isLow = value === 'low';
    return (
      <button
        type="button"
        disabled={disabled}
        aria-label={`Priority: ${value}. Click to change.`}
        title={`Priority: ${value} (click to cycle)`}
        onClick={() => onChange(nextBlockPriority(value))}
        className={[
          'inline-flex items-center gap-1 rounded-[6px] border font-medium transition-colors select-none disabled:opacity-50',
          size === 'xs' ? 'h-6 px-2 text-[11px]' : 'h-7 px-2.5 text-[12px]',
          isHigh
            ? 'bg-[#3D2410] border-[#F07C2A]/50 text-[#F5A66B]'
            : isLow
              ? 'bg-[#222222] border-[#343434] text-[#8E8E8E]'
              : 'bg-[#222222] border-[#323232] text-[#7E7E7E] hover:text-[#C4C4C4] hover:border-[#444444]',
          className,
        ].join(' ')}
      >
        {isHigh ? (
          <ArrowUp size={11} strokeWidth={2.25} />
        ) : isLow ? (
          <ArrowDown size={11} strokeWidth={2.25} />
        ) : (
          <Minus size={11} />
        )}
        <span>{isHigh ? 'High' : isLow ? 'Low' : 'Priority'}</span>
      </button>
    );
  }

  return (
    <div
      role="radiogroup"
      aria-label="Block priority"
      className={[
        'inline-flex items-center rounded-[7px] bg-[#181818] border border-[#2A2A2A] p-0.5',
        className,
      ].join(' ')}
    >
      {PRIORITY_OPTIONS.map((opt) => {
        const active = value === opt.value;
        const activeClass =
          opt.value === 'high'
            ? 'bg-[#3D2410] text-[#F5A66B] border-[#F07C2A]/45'
            : opt.value === 'low'
              ? 'bg-[#262626] text-[#9A9A9A] border-[#3A3A3A]'
              : 'bg-[#262626] text-[#EDEDED] border-[#3C3C3C]';
        return (
          <button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onChange(opt.value)}
            className={[
              'inline-flex items-center gap-1 rounded-[5px] border font-medium transition-colors select-none disabled:opacity-50',
              size === 'xs' ? 'h-6 px-2 text-[11px]' : 'h-7 px-2.5 text-[11.5px]',
              active
                ? activeClass
                : 'border-transparent text-[#7E7E7E] hover:text-[#C4C4C4]',
            ].join(' ')}
          >
            {opt.value === 'high' ? <ArrowUp size={10.5} strokeWidth={2.25} /> : null}
            {opt.value === 'low' ? <ArrowDown size={10.5} strokeWidth={2.25} /> : null}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
