/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';

export interface DonutSegmentInput {
  id: string;
  label: string;
  value: number;
  color: string;
  subtitle?: string;
}

interface BudgetDonutChartProps {
  segments: DonutSegmentInput[];
  totalPrimary: number;
  totalSecondary: number;
  primaryCaption: string;
  secondaryCaption: string;
  unusedValue?: number;
  unusedColor?: string;
  activeSegmentId?: string | null;
  onSelectSegment?: (id: string | null) => void;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number
): string {
  const clampedEnd = Math.min(endAngle, startAngle + 359.6);
  const start = polarToCartesian(cx, cy, r, clampedEnd);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArc = clampedEnd - startAngle <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`;
}

export const BudgetDonutChart: React.FC<BudgetDonutChartProps> = ({
  segments,
  totalPrimary,
  totalSecondary,
  primaryCaption,
  secondaryCaption,
  unusedValue = 0,
  unusedColor = 'var(--budget-unused-fill)',
  activeSegmentId,
  onSelectSegment,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const focusedId = activeSegmentId ?? hoveredId;

  const computed = useMemo(() => {
    const valid = segments.filter((s) => s.value > 0);
    const items: DonutSegmentInput[] = [...valid];
    if (unusedValue > 0) {
      items.push({
        id: '__unused__',
        label: 'Sisa Anggaran Belum Terpakai',
        value: unusedValue,
        color: unusedColor,
      });
    }

    const sum = items.reduce((acc, s) => acc + s.value, 0);
    if (sum <= 0) {
      return { arcs: [], sum: 0 };
    }

    const padDeg = items.length > 1 ? 3.2 : 0;
    let cursor = 0;

    const arcs = items.map((item) => {
      const sliceDeg = (item.value / sum) * 360;
      const startAngle = cursor + padDeg / 2;
      const endAngle = cursor + sliceDeg - padDeg / 2;
      cursor += sliceDeg;
      return {
        ...item,
        startAngle,
        endAngle: Math.max(startAngle + 0.5, endAngle),
        pct: (item.value / sum) * 100,
      };
    });

    return { arcs, sum };
  }, [segments, unusedValue, unusedColor]);

  const focusedSegment = useMemo(() => {
    if (!focusedId) return null;
    return computed.arcs.find((a) => a.id === focusedId) || null;
  }, [focusedId, computed.arcs]);

  const size = 240;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 88;
  const strokeWidth = 24;

  return (
    <div className="relative flex flex-col items-center justify-center">
      <div className="relative w-60 h-60 flex items-center justify-center">
        <svg
          viewBox={`0 0 ${size} ${size}`}
          className="w-full h-full overflow-visible"
          role="img"
          aria-label="Diagram Alokasi Anggaran Bulanan"
          onMouseLeave={() => {
            setHoveredId(null);
            onSelectSegment?.(null);
          }}
        >
          {computed.arcs.length === 0 ? (
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke="var(--budget-unused-fill)"
              strokeWidth={strokeWidth}
              strokeDasharray="6 6"
            />
          ) : (
            computed.arcs.map((arc) => {
              const isUnused = arc.id === '__unused__';
              const isFocused = focusedId === arc.id;
              const dimmed = focusedId !== null && !isFocused;
              const d = describeArc(cx, cy, radius, arc.startAngle, arc.endAngle);
              return (
                <path
                  key={arc.id}
                  d={d}
                  fill="none"
                  stroke={arc.color}
                  strokeWidth={isFocused ? strokeWidth + 4 : strokeWidth}
                  strokeLinecap="round"
                  style={{
                    opacity: dimmed ? 0.25 : 1,
                    transition: 'opacity 160ms ease, stroke-width 160ms ease',
                  }}
                  className={isUnused ? 'cursor-default' : 'cursor-pointer'}
                  onMouseEnter={() => {
                    if (!isUnused) {
                      setHoveredId(arc.id);
                      onSelectSegment?.(arc.id);
                    }
                  }}
                  onClick={() => {
                    if (!isUnused) {
                      const next = focusedId === arc.id ? null : arc.id;
                      setHoveredId(next);
                      onSelectSegment?.(next);
                    }
                  }}
                />
              );
            })
          )}
        </svg>

        {/* Center Readout (Modeled on _budget_donut.html.erb) */}
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-7">
          {focusedSegment ? (
            <>
              <span
                className="text-[11px] font-semibold truncate max-w-[140px]"
                style={{ color: focusedSegment.color }}
              >
                {focusedSegment.label}
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                Rp {focusedSegment.value.toLocaleString('id-ID')}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {focusedSegment.pct.toFixed(1)}% dari total
              </span>
            </>
          ) : (
            <>
              <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {primaryCaption}
              </span>
              <span className="text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                Rp {totalPrimary.toLocaleString('id-ID')}
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums mt-0.5">
                {secondaryCaption} Rp {totalSecondary.toLocaleString('id-ID')}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
