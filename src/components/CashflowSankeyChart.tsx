/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useMemo, useState } from 'react';
import { GitFork, TrendingUp, TrendingDown } from 'lucide-react';
import { CashflowSankeyData, SankeyLinkDatum, SankeyNodeDatum } from '../core/financeAnalytics';

interface CashflowSankeyChartProps {
  data: CashflowSankeyData;
  compact?: boolean;
}

interface PositionedNode extends SankeyNodeDatum {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PositionedLink extends SankeyLinkDatum {
  d: string;
  strokeWidth: number;
  sourceName: string;
  targetName: string;
  pctOfTotal: number;
}

function roundedNodePath(
  x: number,
  y: number,
  w: number,
  h: number,
  roundLeft: boolean,
  roundRight: boolean,
  r = 5
): string {
  const rad = Math.min(r, w / 2, h / 2);
  const tl = roundLeft ? rad : 0;
  const bl = roundLeft ? rad : 0;
  const tr = roundRight ? rad : 0;
  const br = roundRight ? rad : 0;

  return [
    `M ${x + tl} ${y}`,
    `H ${x + w - tr}`,
    tr > 0 ? `Q ${x + w} ${y} ${x + w} ${y + tr}` : `L ${x + w} ${y}`,
    `V ${y + h - br}`,
    br > 0 ? `Q ${x + w} ${y + h} ${x + w - br} ${y + h}` : `L ${x + w} ${y + h}`,
    `H ${x + bl}`,
    bl > 0 ? `Q ${x} ${y + h} ${x} ${y + h - bl}` : `L ${x} ${y + h}`,
    `V ${y + tl}`,
    tl > 0 ? `Q ${x} ${y} ${x + tl} ${y}` : `L ${x} ${y}`,
    'Z',
  ].join(' ');
}

export const CashflowSankeyChart: React.FC<CashflowSankeyChartProps> = ({ data, compact = false }) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  const layout = useMemo(() => {
    if (!data.hasData || data.nodes.length === 0) {
      return { nodes: [] as PositionedNode[], links: [] as PositionedLink[], totalFlow: 0 };
    }

    const svgW = compact ? 520 : 760;
    const svgH = compact ? 220 : 320;
    const padTop = compact ? 18 : 22;
    const padBottom = compact ? 18 : 22;
    const col0X = compact ? 14 : 20;
    const col1X = Math.round(svgW / 2 - 9);
    const col2X = svgW - (compact ? 156 : 196);
    const nodeW = 16;
    const gap = compact ? 8 : 11;
    const usableH = svgH - padTop - padBottom;

    const colGroups: [SankeyNodeDatum[], SankeyNodeDatum[], SankeyNodeDatum[]] = [[], [], []];
    data.nodes.forEach((n) => colGroups[n.column].push(n));

    const maxColCount = Math.max(colGroups[0].length, colGroups[1].length, colGroups[2].length);
    const maxColVal = Math.max(
      ...colGroups.map((grp) => grp.reduce((s, n) => s + n.value, 0)),
      1
    );
    const availableForBars = Math.max(40, usableH - Math.max(0, maxColCount - 1) * gap);
    const scale = availableForBars / maxColVal;

    const posMap = new Map<string, PositionedNode>();
    const positionedNodes: PositionedNode[] = [];

    colGroups.forEach((grp, colIdx) => {
      if (grp.length === 0) return;
      const totalGroupH =
        grp.reduce((s, n) => s + Math.max(12, n.value * scale), 0) + (grp.length - 1) * gap;
      let cursorY = padTop + Math.max(0, (usableH - totalGroupH) / 2);

      const x = colIdx === 0 ? col0X : colIdx === 1 ? col1X : col2X;
      grp.forEach((n) => {
        const h = Math.max(12, n.value * scale);
        const pn: PositionedNode = {
          ...n,
          x,
          y: cursorY,
          width: nodeW,
          height: h,
        };
        posMap.set(n.id, pn);
        positionedNodes.push(pn);
        cursorY += h + gap;
      });
    });

    // Track cumulative link attachment offsets per node out/in side
    const outOffset = new Map<string, number>();
    const inOffset = new Map<string, number>();

    const totalFlow = Math.max(data.totalIncome, data.totalCOGS + data.totalExpenses, 1);

    const positionedLinks: PositionedLink[] = data.links
      .map((l) => {
        const src = posMap.get(l.source);
        const dst = posMap.get(l.target);
        if (!src || !dst) return null;

        const srcShare = src.value > 0 ? l.value / src.value : 0;
        const dstShare = dst.value > 0 ? l.value / dst.value : 0;
        const thicknessSrc = Math.max(3, src.height * srcShare);
        const thicknessDst = Math.max(3, dst.height * dstShare);
        const strokeWidth = (thicknessSrc + thicknessDst) / 2;

        const syOffset = outOffset.get(src.id) || 0;
        const dyOffset = inOffset.get(dst.id) || 0;
        outOffset.set(src.id, syOffset + thicknessSrc);
        inOffset.set(dst.id, dyOffset + thicknessDst);

        const x0 = src.x + src.width;
        const x1 = dst.x;
        const y0Top = src.y + syOffset;
        const y0Bot = y0Top + thicknessSrc;
        const y1Top = dst.y + dyOffset;
        const y1Bot = y1Top + thicknessDst;

        const cx = (x0 + x1) / 2;
        const d = [
          `M ${x0} ${y0Top}`,
          `C ${cx} ${y0Top}, ${cx} ${y1Top}, ${x1} ${y1Top}`,
          `L ${x1} ${y1Bot}`,
          `C ${cx} ${y1Bot}, ${cx} ${y0Bot}, ${x0} ${y0Bot}`,
          'Z',
        ].join(' ');

        return {
          ...l,
          d,
          strokeWidth,
          sourceName: src.name,
          targetName: dst.name,
          pctOfTotal: (l.value / totalFlow) * 100,
        };
      })
      .filter(Boolean) as PositionedLink[];

    return {
      nodes: positionedNodes,
      links: positionedLinks,
      totalFlow,
      svgW,
      svgH,
    };
  }, [data, compact]);

  const activeInspection = useMemo(() => {
    if (!hoveredId) return null;
    const node = layout.nodes.find((n) => n.id === hoveredId);
    if (node) {
      const pct = layout.totalFlow > 0 ? (node.value / layout.totalFlow) * 100 : 0;
      return {
        title: node.name,
        amount: node.value,
        pct,
        color: node.color,
      };
    }
    const link = layout.links.find((l) => l.id === hoveredId);
    if (link) {
      return {
        title: `${link.sourceName} → ${link.targetName}`,
        amount: link.value,
        pct: link.pctOfTotal,
        color: link.color,
      };
    }
    return null;
  }, [hoveredId, layout]);

  if (!data.hasData) {
    return (
      <div className="py-10 text-center space-y-2 text-xs text-slate-500 dark:text-slate-400">
        <GitFork className="w-8 h-8 mx-auto opacity-30" />
        <p className="font-semibold text-slate-700 dark:text-slate-300">
          Belum ada arus kas pada periode ini
        </p>
        <p>Catat penjualan di Kasir POS atau biaya operasional untuk melihat diagram aliran kas.</p>
      </div>
    );
  }

  const svgW = layout.svgW || 760;
  const svgH = layout.svgH || 320;

  return (
    <div className="space-y-3">
      {/* Compact Header Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="skeuo-well px-3 py-2 rounded-xl">
          <div className="text-[10px] text-slate-500 font-medium">Pemasukan Kasir</div>
          <div className="font-mono font-bold text-slate-900 dark:text-white tabular-nums">
            Rp {data.totalIncome.toLocaleString('id-ID')}
          </div>
        </div>
        <div className="skeuo-well px-3 py-2 rounded-xl">
          <div className="text-[10px] text-slate-500 font-medium">HPP Modal Barang</div>
          <div className="font-mono font-bold text-amber-600 dark:text-amber-400 tabular-nums">
            Rp {data.totalCOGS.toLocaleString('id-ID')}
          </div>
        </div>
        <div className="skeuo-well px-3 py-2 rounded-xl">
          <div className="text-[10px] text-slate-500 font-medium">Biaya Operasional</div>
          <div className="font-mono font-bold text-rose-600 dark:text-rose-400 tabular-nums">
            Rp {data.totalExpenses.toLocaleString('id-ID')}
          </div>
        </div>
        <div className="skeuo-well px-3 py-2 rounded-xl">
          <div className="text-[10px] text-slate-500 font-medium flex items-center gap-1">
            {data.isSurplus ? (
              <TrendingUp className="w-3 h-3 text-emerald-500" />
            ) : (
              <TrendingDown className="w-3 h-3 text-rose-500" />
            )}
            <span>{data.isSurplus ? 'Surplus Bersih' : 'Defisit Kas'}</span>
          </div>
          <div
            className={`font-mono font-bold tabular-nums ${
              data.isSurplus
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {data.isSurplus ? '+' : '-'}Rp {Math.abs(data.netCashflow).toLocaleString('id-ID')}
          </div>
        </div>
      </div>

      {/* Interactive SVG Sankey */}
      <div className="skeuo-well rounded-2xl p-3 overflow-x-auto">
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className={`w-full ${compact ? 'h-48 min-w-[420px]' : 'h-64 sm:h-80 min-w-[540px]'}`}
          role="img"
          aria-label="Diagram Aliran Kas Toko"
          onMouseLeave={() => setHoveredId(null)}
        >
          {/* Ribbons */}
          {layout.links.map((link) => {
            const isHighlighted =
              hoveredId === link.id || hoveredId === link.source || hoveredId === link.target;
            const dimmed = hoveredId !== null && !isHighlighted;
            return (
              <path
                key={link.id}
                d={link.d}
                fill={link.color}
                fillOpacity={dimmed ? 0.14 : isHighlighted ? 0.56 : 0.34}
                className="transition-opacity duration-150 cursor-pointer"
                onMouseEnter={() => setHoveredId(link.id)}
                onClick={() => setHoveredId((prev) => (prev === link.id ? null : link.id))}
              />
            );
          })}

          {/* Nodes & Labels */}
          {layout.nodes.map((node) => {
            const isConnected =
              hoveredId === node.id ||
              layout.links.some(
                (l) => l.id === hoveredId && (l.source === node.id || l.target === node.id)
              );
            const dimmed = hoveredId !== null && !isConnected;
            const d = roundedNodePath(
              node.x,
              node.y,
              node.width,
              node.height,
              node.column === 0,
              node.column === 2,
              4
            );
            const centerY = node.y + node.height / 2;
            const labelX =
              node.column === 0
                ? node.x + node.width + 8
                : node.column === 2
                ? node.x + node.width + 8
                : node.x + node.width / 2;
            const anchor = node.column === 1 ? 'middle' : 'start';
            const labelY = node.column === 1 ? node.y - 6 : centerY - 2;
            const subY = node.column === 1 ? node.y - 6 : centerY + 10;

            return (
              <g
                key={node.id}
                className="cursor-pointer transition-opacity duration-150"
                style={{ opacity: dimmed ? 0.38 : 1 }}
                onMouseEnter={() => setHoveredId(node.id)}
                onClick={() => setHoveredId((prev) => (prev === node.id ? null : node.id))}
              >
                <path d={d} fill={node.color} />
                {node.column === 1 ? (
                  <text
                    x={labelX}
                    y={Math.max(12, labelY)}
                    textAnchor={anchor}
                    fontSize={compact ? '9.5' : '10.5'}
                    fontWeight="700"
                    fill="currentColor"
                  >
                    {node.name}
                  </text>
                ) : (
                  <>
                    <text
                      x={labelX}
                      y={labelY}
                      textAnchor={anchor}
                      fontSize={compact ? '9.5' : '10.5'}
                      fontWeight="600"
                      fill="currentColor"
                    >
                      {node.name}
                    </text>
                    <text
                      x={labelX}
                      y={subY}
                      textAnchor={anchor}
                      fontSize={compact ? '9' : '9.5'}
                      fontWeight="700"
                      fill={node.color}
                    >
                      Rp {node.value.toLocaleString('id-ID')}
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Inspection Bar (Fixed height to prevent layout jump) */}
      <div className="min-h-[28px] flex items-center justify-between text-xs text-slate-600 dark:text-slate-300 px-1">
        {activeInspection ? (
          <div className="flex items-center gap-2 font-medium">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{ backgroundColor: activeInspection.color }}
            />
            <span className="font-semibold text-slate-900 dark:text-white">
              {activeInspection.title}
            </span>
            <span className="text-slate-400">·</span>
            <span className="font-mono font-bold tabular-nums">
              Rp {activeInspection.amount.toLocaleString('id-ID')}
            </span>
            <span className="text-slate-400 font-mono tabular-nums">
              ({activeInspection.pct.toFixed(1)}% arus)
            </span>
          </div>
        ) : (
          <span className="text-[11px] text-slate-400">
            Arahkan kursor atau ketuk salah satu pita/batang untuk melihat rincian nominal aliran kas.
          </span>
        )}
      </div>
    </div>
  );
};
