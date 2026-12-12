import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Compass, ShieldCheck, Wrench } from 'lucide-react';
import { Breadcrumbs } from '../components/ui/Breadcrumbs';
import { SafeImage } from '../components/ui/SafeImage';
import { MEDIA } from '../data/media';
import { NIGERIAN_INSTITUTIONS } from '../data/universities';

export function AboutPage() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <div className="lg:col-span-6 space-y-5">
          <Breadcrumbs items={[{ label: 'About NIGINE' }]} />
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04]">
            Our Story
          </p>
          <h1 className="font-display font-extrabold text-3xl sm:text-5xl tracking-tight text-slate-950 dark:text-white leading-tight">
            Built so Nigerian engineering students never have to study or build alone.
          </h1>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            Every year, smart projects die inside department storerooms after final-year defence, while 200L and 300L students across campuses hunt through dead WhatsApp links for past questions and SIWES leads.
          </p>
          <p className="text-base text-slate-600 dark:text-slate-300 leading-relaxed">
            NIGINE gives Nigerian engineering students one permanent home: reliable study tools that work on low data, open field notes from real labs, and a verified social network organised by university and discipline.
          </p>
        </div>

        <div className="lg:col-span-6 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 aspect-[16/10]">
          <SafeImage
            src={MEDIA.campusMeetup.src}
            alt={MEDIA.campusMeetup.alt}
            containerClassName="w-full h-full"
          />
        </div>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          {
            icon: ShieldCheck,
            title: 'Nigerian-Student First',
            body: 'Accounts require selecting a Nigerian university or polytechnic. Students can verify with their .edu.ng email or campus ID photo for a Verified Student badge.',
          },
          {
            icon: Wrench,
            title: 'Practical Over Theory-Only',
            body: 'Our calculators, field reports, and community rooms focus on real lab standards: BS 8110, 5.0 NUC grading, 230V/50Hz power, and locally sourced hardware.',
          },
          {
            icon: Compass,
            title: 'Lightweight on Campus Data',
            body: 'Images are compressed before upload, calculators run offline in your browser, and heavy motion effects automatically lighten on budget Android phones.',
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.title}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 space-y-3"
            >
              <Icon className="w-6 h-6 text-[#E85D04]" />
              <h2 className="font-display font-bold text-lg text-slate-950 dark:text-white">
                {card.title}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                {card.body}
              </p>
            </div>
          );
        })}
      </section>

      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 sm:p-10 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h2 className="font-display font-bold text-2xl text-slate-950 dark:text-white">
              Supported Nigerian Institutions ({NIGERIAN_INSTITUTIONS.length})
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Federal, state, private universities, and polytechnics across all six geopolitical zones.
            </p>
          </div>
          <Link
            to="/contact"
            className="text-xs font-semibold text-[#E85D04] hover:underline whitespace-nowrap"
          >
            Missing your school? Request it →
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-sm">
          {NIGERIAN_INSTITUTIONS.slice(0, 24).map((inst) => (
            <div
              key={inst.name}
              className="flex items-center gap-2 text-slate-700 dark:text-slate-300 py-1"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span className="truncate">{inst.name}</span>
              <span className="font-mono text-[11px] text-slate-400 shrink-0">({inst.short})</span>
            </div>
          ))}
        </div>

        <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <Link
            to="/signup"
            className="inline-flex items-center gap-2 rounded-lg bg-[#E85D04] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#d15203] transition-colors"
          >
            Join Your Campus Network <ArrowRight className="w-4 h-4" />
          </Link>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Created and engineered by{' '}
            <a
              href="https://dannisflow.netlify.app"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-slate-800 dark:text-slate-200 hover:text-[#E85D04] underline underline-offset-2"
            >
              Dannistec
            </a>
            .
          </p>
        </div>
      </section>
    </div>
  );
}
