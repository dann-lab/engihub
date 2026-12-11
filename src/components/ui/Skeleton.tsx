import React from 'react';

export function PostSkeleton() {
  return (
    <div className="p-5 border-b border-slate-200 dark:border-slate-800/80 animate-pulse">
      <div className="flex gap-3">
        <div className="w-11 h-11 rounded-full bg-slate-200 dark:bg-slate-800 shrink-0" />
        <div className="flex-1 space-y-2.5">
          <div className="h-3.5 w-44 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-3 w-4/5 rounded bg-slate-200 dark:bg-slate-800" />
          <div className="h-44 w-full rounded-lg bg-slate-200 dark:bg-slate-800 mt-2" />
        </div>
      </div>
    </div>
  );
}

export function CardSkeleton() {
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-3 animate-pulse">
      <div className="h-40 rounded-lg bg-slate-200 dark:bg-slate-800" />
      <div className="h-4 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
      <div className="h-3 w-full rounded bg-slate-200 dark:bg-slate-800" />
      <div className="h-3 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
    </div>
  );
}
