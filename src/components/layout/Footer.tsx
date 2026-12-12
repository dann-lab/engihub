import React from 'react';
import { Link } from 'react-router-dom';
import { NigineLogo } from '../ui/NigineLogo';
import { PWAInstallButton } from '../ui/PWAInstallButton';
import { useAuth } from '../../context/AuthContext';

export function Footer() {
  const { isAdmin } = useAuth();

  return (
    <footer className="border-t border-slate-200 dark:border-slate-800/80 bg-[#F1EFE9] dark:bg-[#090D12]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
          <div className="md:col-span-5 space-y-4">
            <NigineLogo />
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-sm leading-relaxed">
              Built for Nigerian engineering undergraduates and graduates across federal, state, private universities, and polytechnics.
            </p>
            <PWAInstallButton />
          </div>

          <div className="md:col-span-2 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Study &amp; Career
            </h3>
            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
              <li><Link to="/tutor" className="hover:text-[#E85D04] transition-colors">Engi AI Tutor</Link></li>
              <li><Link to="/notes" className="hover:text-[#E85D04] transition-colors">Notes Explainer</Link></li>
              <li><Link to="/cbt" className="hover:text-[#E85D04] transition-colors">CBT Practice</Link></li>
              <li><Link to="/courses" className="hover:text-[#E85D04] transition-colors">Course Catalog</Link></li>
              <li><Link to="/siwes" className="hover:text-[#E85D04] transition-colors">SIWES Finder &amp; Logbook</Link></li>
            </ul>
          </div>

          <div className="md:col-span-3 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Student Network
            </h3>
            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
              <li><Link to="/community" className="hover:text-[#E85D04] transition-colors">Community Feed</Link></li>
              <li><Link to="/community/rooms" className="hover:text-[#E85D04] transition-colors">University &amp; Dept Rooms</Link></li>
              <li><Link to="/community/invites" className="hover:text-[#E85D04] transition-colors">QR Invites &amp; Scanner</Link></li>
              <li><Link to="/resources" className="hover:text-[#E85D04] transition-colors">Calculators &amp; Resources</Link></li>
              <li><Link to="/events" className="hover:text-[#E85D04] transition-colors">Campus Events</Link></li>
            </ul>
          </div>

          <div className="md:col-span-2 space-y-3">
            <h3 className="text-xs font-mono uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Platform
            </h3>
            <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
              <li><Link to="/blog" className="hover:text-[#E85D04] transition-colors">Field Notes &amp; Blog</Link></li>
              <li><Link to="/about" className="hover:text-[#E85D04] transition-colors">About NIGINE</Link></li>
              <li><Link to="/contact" className="hover:text-[#E85D04] transition-colors">Contact &amp; Help Desk</Link></li>
              <li><Link to="/tickets" className="hover:text-[#E85D04] transition-colors">My Help Tickets</Link></li>
              <li><Link to="/login" className="hover:text-[#E85D04] transition-colors">Student Sign In</Link></li>
              <li><Link to="/signup" className="hover:text-[#E85D04] transition-colors">Sign Up Free</Link></li>
              {isAdmin && (
                <li><Link to="/admin" className="hover:text-[#E85D04] transition-colors">Admin Console</Link></li>
              )}
            </ul>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-slate-200 dark:border-slate-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <p>© {new Date().getFullYear()} NIGINE. Independent Nigerian Engineering Student Network.</p>
            <span aria-hidden="true">·</span>
            <p>
              Built by{' '}
              <a
                href="https://dannisflow.netlify.app"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-slate-700 dark:text-slate-200 hover:text-[#E85D04] underline underline-offset-2 transition-colors"
              >
                Dannistec
              </a>
            </p>
          </div>
          <p className="font-mono">Lagos · Akure · Ife · Zaria · Nsukka · Ilorin · Benin</p>
        </div>
      </div>
    </footer>
  );
}
