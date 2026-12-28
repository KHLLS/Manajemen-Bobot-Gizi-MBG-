"use client";

import Link from "next/link";
import { useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CalendarClock,
  RefreshCw,
  Sparkles,
  Wallet,
} from "lucide-react";
import type {
  MbgChatVisual,
  MbgVisualAnalyst,
  MbgVisualBudget,
  MbgVisualFixConnection,
  MbgVisualWorkflow,
} from "@/lib/mbg-chat-visuals";

function niceAxisMax(maxVal: number): number {
  if (maxVal <= 0) return 10;
  if (maxVal <= 100) return Math.min(100, Math.max(20, Math.ceil(maxVal / 20) * 20));
  const order = 10 ** Math.floor(Math.log10(maxVal));
  return Math.ceil(maxVal / (order / 2)) * (order / 2);
}

function formatAxisLabel(val: number): string {
  if (val >= 1000) return `${(val / 1000).toFixed(1).replace(".0", "")}rb`;
  return String(Math.round(val));
}

function FollowUpChips({
  prompts,
  onSend,
}: {
  prompts: string[];
  onSend?: (prompt: string) => void;
}) {
  if (!onSend || prompts.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 pt-0.5">
      {prompts.map((prompt) => (
        <button
          key={prompt}
          type="button"
          onClick={() => onSend(prompt)}
          className="inline-flex items-center gap-1 rounded-full border border-[#DCE8DF] bg-white/90 px-2.5 py-1 text-[11px] font-medium text-[#24382C] transition hover:border-[#15803D]/50 hover:bg-[#F1F8F3] hover:text-[#15803D]"
        >
          <Sparkles className="h-3 w-3 text-[#15803D]/80 shrink-0" aria-hidden="true" />
          <span>{prompt}</span>
        </button>
      ))}
    </div>
  );
}

function AnalystCard({
  visual,
  onSendFollowUp,
}: {
  visual: MbgVisualAnalyst;
  onSendFollowUp?: (prompt: string) => void;
}) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const kpiItems = visual.items.slice(0, 3);
  const maxVal = Math.max(1, ...visual.items.map((r) => r.value));
  const scaleMax = niceAxisMax(maxVal);
  const gridSteps = [1, 0.5, 0];

  return (
    <div className="mt-2.5 w-full space-y-2.5">
      <div
        className={`grid gap-2 ${kpiItems.length === 2 ? "grid-cols-2" : "grid-cols-2 sm:grid-cols-3"}`}
      >
        {kpiItems.map((item) => {
          const share = visual.total > 0 ? Math.round((item.value / visual.total) * 100) : 0;
          return (
            <div
              key={item.label}
              className="rounded-xl border border-[#DCE8DF] bg-white/95 p-3 shadow-[0_1px_2px_rgba(17,34,25,0.04)]"
            >
              <div className="flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                <p className="truncate text-[11px] font-medium text-[#5C6B60]">{item.label}</p>
              </div>
              <p className="mt-1 tabular-nums text-base sm:text-lg font-bold leading-tight text-[#112219]">
                {item.valueText}
              </p>
              <p className="mt-0.5 tabular-nums text-[10.5px] font-medium text-[#15803D]">
                {share}% dari total
              </p>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-[#DCE8DF] bg-white/95 p-3.5 shadow-[0_1px_2px_rgba(17,34,25,0.04)]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[12px] font-semibold text-[#112219]">{visual.title}</p>
          <span className="text-[10.5px] text-[#5C6B60]">{visual.sources.join(" · ")}</span>
        </div>

        <div className="relative h-[156px] w-full pl-9 pr-2 pt-4">
          {gridSteps.map((frac) => (
            <div
              key={frac}
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 flex items-center"
              style={{ bottom: `${frac * 100}%` }}
            >
              <span className="w-8 pr-1.5 text-right tabular-nums text-[10px] text-[#8A998E]">
                {formatAxisLabel(scaleMax * frac)}
              </span>
              <span
                className={`h-px flex-1 ${
                  frac === 0 ? "bg-[#DCE8DF]" : "border-t border-dashed border-[#E4EEE7]"
                }`}
              />
            </div>
          ))}

          <div className="relative z-10 flex h-full items-end justify-around gap-2 sm:gap-4">
            {visual.items.map((item, idx) => {
              const heightPct = Math.max(7, Math.min(100, (item.value / scaleMax) * 100));
              const share = visual.total > 0 ? Math.round((item.value / visual.total) * 100) : 0;
              const active = hoverIdx === idx;
              const dimmed = hoverIdx !== null && !active;

              return (
                <button
                  key={item.label}
                  type="button"
                  onMouseEnter={() => setHoverIdx(idx)}
                  onMouseLeave={() => setHoverIdx(null)}
                  onFocus={() => setHoverIdx(idx)}
                  onBlur={() => setHoverIdx(null)}
                  onClick={() =>
                    onSendFollowUp?.(`Jelaskan lebih detail kandungan gizi ${item.label}.`)
                  }
                  aria-label={`${item.label}: ${item.valueText} (${share}%)`}
                  className={`relative flex h-full flex-1 flex-col items-center justify-end transition-opacity focus:outline-none ${
                    onSendFollowUp ? "cursor-pointer" : "cursor-default"
                  } ${dimmed ? "opacity-40" : "opacity-100"}`}
                >
                  {active && (
                    <div className="pointer-events-none absolute -top-12 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap rounded-lg border border-[#DCE8DF] bg-white px-2.5 py-1.5 text-left shadow-md">
                      <p className="text-[10.5px] font-semibold text-[#112219]">{item.label}</p>
                      <p className="tabular-nums text-[11px] text-[#5C6B60]">
                        <strong className="font-semibold text-[#112219]">{item.valueText}</strong> ·{" "}
                        {share}%
                      </p>
                    </div>
                  )}
                  <span
                    className="block w-full max-w-[54px] rounded-t-lg transition-transform duration-200"
                    style={{
                      height: `${heightPct}%`,
                      background: `linear-gradient(180deg, ${item.color} 0%, ${item.color}bf 100%)`,
                      transform: active ? "translateY(-2px)" : undefined,
                    }}
                  />
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-2 flex items-center justify-around gap-2 pl-9 pr-2 sm:gap-4">
          {visual.items.map((item) => (
            <span
              key={item.label}
              className="flex-1 truncate text-center text-[10.5px] font-medium text-[#5C6B60]"
            >
              {item.label}
            </span>
          ))}
        </div>

        {onSendFollowUp && (
          <p className="mt-2 text-[10.5px] text-[#8A998E]">
            Klik batang untuk menanyakan detailnya
          </p>
        )}
      </div>

      <FollowUpChips prompts={visual.followUps} onSend={onSendFollowUp} />
    </div>
  );
}

function BudgetCard({
  visual,
  onSendFollowUp,
}: {
  visual: MbgVisualBudget;
  onSendFollowUp?: (prompt: string) => void;
}) {
  return (
    <div className="mt-2.5 w-full space-y-2.5">
      <div className="rounded-xl border border-[#DCE8DF] bg-white/95 p-3.5 shadow-[0_1px_2px_rgba(17,34,25,0.04)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#EBF5EE] text-[#15803D]">
              <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <p className="text-[12.5px] font-semibold text-[#112219]">{visual.title}</p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-wide text-[#5C6B60]">
              {visual.totalLabel}
            </p>
            <p className="tabular-nums text-sm font-bold text-[#15803D]">{visual.totalValue}</p>
          </div>
        </div>

        {/* Stacked allocation bar */}
        <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#EEF5F0]">
          {visual.items.map((item) => {
            const pct = visual.total > 0 ? Math.max(4, (item.value / visual.total) * 100) : 0;
            return (
              <div
                key={item.label}
                title={`${item.label}: ${item.valueText}`}
                style={{ width: `${pct}%`, backgroundColor: item.color }}
                className="h-full border-r border-white/60 last:border-r-0"
              />
            );
          })}
        </div>

        {/* Breakdown rows */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {visual.items.map((item) => {
            const pct = visual.total > 0 ? Math.round((item.value / visual.total) * 100) : 0;
            return (
              <div
                key={item.label}
                className="flex items-center justify-between gap-2 rounded-lg border border-[#E4EEE7] bg-[#F7FBF8] px-2.5 py-2 text-xs"
              >
                <span className="flex min-w-0 items-center gap-1.5 text-[#24382C]">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate font-medium">{item.label}</span>
                </span>
                <span className="shrink-0 tabular-nums font-semibold text-[#112219]">
                  {item.valueText}{" "}
                  <span className="font-normal text-[#5C6B60]">({pct}%)</span>
                </span>
              </div>
            );
          })}
        </div>
      </div>

      <FollowUpChips prompts={visual.followUps} onSend={onSendFollowUp} />
    </div>
  );
}

function WorkflowCard({
  visual,
  onSendFollowUp,
}: {
  visual: MbgVisualWorkflow;
  onSendFollowUp?: (prompt: string) => void;
}) {
  return (
    <div className="mt-2.5 w-full space-y-2.5">
      <div className="rounded-xl border border-[#DCE8DF] bg-white/95 p-3.5 shadow-[0_1px_2px_rgba(17,34,25,0.04)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-[#EBF5EE] text-[#15803D]">
              <CalendarClock className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <div>
              <p className="text-[12.5px] font-semibold text-[#112219]">{visual.title}</p>
              <p className="text-[10.5px] text-[#5C6B60]">{visual.subtitle}</p>
            </div>
          </div>
        </div>

        <ol className="relative ml-2 border-l border-[#15803D]/30 pl-4 space-y-2.5">
          {visual.steps.map((step) => (
            <li key={step.id} className="relative">
              <span
                aria-hidden="true"
                className="absolute -left-[21px] top-2.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#15803D] shadow-xs"
              />
              <div className="rounded-lg border border-[#E4EEE7] bg-[#F7FBF8] px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#15803D]/10 px-2 py-0.5 tabular-nums text-[10px] font-semibold text-[#15803D]">
                    {step.badge}
                  </span>
                  <span className="text-xs font-semibold text-[#112219]">{step.title}</span>
                </div>
                {step.detail && (
                  <p className="mt-1 text-[11px] leading-relaxed text-[#47554B]">{step.detail}</p>
                )}
              </div>
            </li>
          ))}
        </ol>
      </div>

      <FollowUpChips prompts={visual.followUps} onSend={onSendFollowUp} />
    </div>
  );
}

function FixConnectionCard({
  visual,
  onSendFollowUp,
}: {
  visual: MbgVisualFixConnection;
  onSendFollowUp?: (prompt: string) => void;
}) {
  return (
    <div className="mt-2.5 rounded-xl border border-[#F59E0B]/35 bg-[#FFFBEB] p-3.5 shadow-[0_1px_2px_rgba(17,34,25,0.04)]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-[#FEF3C7] text-[#B45309]">
            <AlertTriangle className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#78350F]">{visual.title}</p>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-[#92400E]">{visual.detail}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href={visual.href}
            className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-[#15803D] px-3 text-[11.5px] font-semibold text-white transition hover:bg-[#166534]"
          >
            <span>{visual.actionLabel}</span>
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          {onSendFollowUp && (
            <button
              type="button"
              onClick={() => onSendFollowUp(visual.retryPrompt)}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-[#D97706]/40 bg-white px-2.5 text-[11.5px] font-medium text-[#92400E] transition hover:bg-[#FEF3C7]"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>Coba Lagi</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function MbgChatVisualCard({
  visual,
  onSendFollowUp,
}: {
  visual: MbgChatVisual;
  onSendFollowUp?: (prompt: string) => void;
}) {
  switch (visual.kind) {
    case "analyst":
      return <AnalystCard visual={visual} onSendFollowUp={onSendFollowUp} />;
    case "budget":
      return <BudgetCard visual={visual} onSendFollowUp={onSendFollowUp} />;
    case "workflow":
      return <WorkflowCard visual={visual} onSendFollowUp={onSendFollowUp} />;
    case "fix_connection":
      return <FixConnectionCard visual={visual} onSendFollowUp={onSendFollowUp} />;
  }
}
