import React from 'react';
import { NavLink } from 'react-router-dom';
import { Bot, Briefcase, Home, Users, Zap } from 'lucide-react';

const MOBILE_TABS = [
  { label: 'Home', to: '/', icon: Home, end: true },
  { label: 'Tutor', to: '/tutor', icon: Bot, end: false },
  { label: 'CBT', to: '/cbt', icon: Zap, end: false },
  { label: 'SIWES', to: '/siwes', icon: Briefcase, end: false },
  { label: 'Community', to: '/community', icon: Users, end: false },
];

export function MobileBottomNav() {
  return (
    <nav
      aria-label="Mobile quick tabs"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-slate-200 dark:border-slate-800 bg-[#F7F6F2]/95 dark:bg-[#0D1117]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-16 max-w-lg mx-auto px-1">
        {MOBILE_TABS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex flex-col items-center justify-center gap-1 text-[10px] font-semibold transition-colors ${
                  isActive
                    ? 'text-[#E85D04]'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`
              }
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </div>
    </nav>
  );
}
