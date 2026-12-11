import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';

export function NotFoundPage() {
  return (
    <div className="min-h-[68vh] flex items-center justify-center px-4 py-16 blueprint-grid">
      <div className="max-w-md w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-8 sm:p-10 text-center space-y-5">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-[#E85D04]">
          Error 404 · Open Circuit
        </p>
        <h1 className="font-display font-extrabold text-3xl text-slate-950 dark:text-white">
          Page not found
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          The route you tried does not exist on NIGINE. Head back to the home page or jump straight into the student community.
        </p>
        <div className="flex flex-wrap justify-center gap-3 pt-2">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-lg bg-[#E85D04] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#d15203]"
          >
            <ArrowLeft className="w-4 h-4" /> Back Home
          </Link>
          <Link
            to="/community"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold"
          >
            <Compass className="w-4 h-4" /> Open Community
          </Link>
        </div>
      </div>
    </div>
  );
}
