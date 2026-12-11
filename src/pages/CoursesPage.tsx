import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { collection, onSnapshot } from 'firebase/firestore';
import {
  ArrowUpRight,
  BookMarked,
  Bot,
  Filter,
  GraduationCap,
  Search,
  Zap,
} from 'lucide-react';
import { db } from '../lib/firebase';
import { STARTER_COURSES } from '../data/learningSeedData';
import { ENGINEERING_DISCIPLINES, ENGINEERING_LEVELS } from '../data/universities';
import { EngineeringCourse } from '../types';

export default function CoursesPage() {
  const [liveCourses, setLiveCourses] = useState<EngineeringCourse[]>([]);
  const [search, setSearch] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, 'courses'),
      (snap) => {
        const docs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<EngineeringCourse, 'id'>) }));
        setLiveCourses(docs);
      },
      () => {
        // Fallback silently to starter catalog
      }
    );
    return unsub;
  }, []);

  const allCourses = useMemo(() => {
    const map = new Map<string, EngineeringCourse>();
    STARTER_COURSES.forEach((c) => map.set(c.code.toUpperCase(), c));
    liveCourses.forEach((c) => map.set(c.code.toUpperCase(), c));
    return Array.from(map.values()).sort((a, b) => a.code.localeCompare(b.code));
  }, [liveCourses]);

  const filtered = useMemo(() => {
    return allCourses.filter((c) => {
      if (disciplineFilter !== 'ALL' && c.discipline !== disciplineFilter) return false;
      if (levelFilter !== 'ALL' && c.level !== levelFilter) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        return (
          c.code.toLowerCase().includes(q) ||
          c.title.toLowerCase().includes(q) ||
          c.topics.some((t) => t.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [allCourses, disciplineFilter, levelFilter, search]);

  return (
    <div className="min-h-screen pt-20 pb-24 lg:pb-12 bg-paper-50 dark:bg-ink-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-ink-900/10 dark:border-paper-100/10">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-signal-600 dark:text-signal-400">
              <GraduationCap className="w-4 h-4" />
              <span>Nigerian Engineering Curriculum · 100L to 500L</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink-900 dark:text-paper-50 mt-1">
              Courses & Syllabus Topics
            </h1>
            <p className="text-sm text-ink-600 dark:text-paper-300 mt-1">
              Jump directly from any Nigerian university course code into Engi Tutor or a timed CBT drill.
            </p>
          </div>

          <Link
            to="/cbt"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-signal-500 text-white text-xs font-semibold hover:bg-signal-600 self-start md:self-auto"
          >
            <Zap className="w-4 h-4" />
            Open CBT Simulator
          </Link>
        </div>

        {/* Filter Bar */}
        <div className="mt-5 grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-6 relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search course code, title, or topic (e.g. GET 201, Thermodynamics, Mohr)..."
              className="w-full pl-9 pr-4 py-2.5 text-sm rounded-xl border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900 text-ink-900 dark:text-paper-100"
            />
          </div>
          <div className="md:col-span-4 relative">
            <Filter className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-400 pointer-events-none" />
            <select
              value={disciplineFilter}
              onChange={(e) => setDisciplineFilter(e.target.value)}
              className="w-full pl-9 pr-3 py-2.5 text-sm rounded-xl border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900 text-ink-900 dark:text-paper-100"
            >
              <option value="ALL">All Departments</option>
              <option value="General Engineering">General Engineering (GET)</option>
              {ENGINEERING_DISCIPLINES.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              value={levelFilter}
              onChange={(e) => setLevelFilter(e.target.value)}
              className="w-full px-3 py-2.5 text-sm rounded-xl border border-ink-900/15 dark:border-paper-100/15 bg-white dark:bg-ink-900 text-ink-900 dark:text-paper-100"
            >
              <option value="ALL">All Levels</option>
              {ENGINEERING_LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Courses Grid */}
        <div className="mt-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((course) => (
            <article
              key={course.id}
              className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5 flex flex-col justify-between hover:border-signal-500/40 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 text-xs font-mono">
                  <span className="font-bold text-signal-600 dark:text-signal-400">
                    {course.code}
                  </span>
                  <span className="text-ink-500 dark:text-paper-400">
                    {course.level} · {course.units} Units
                  </span>
                </div>

                <h2 className="text-base font-display font-bold text-ink-900 dark:text-paper-50 mt-1.5">
                  {course.title}
                </h2>
                <p className="text-xs text-ink-500 dark:text-paper-400 mt-0.5">
                  {course.discipline}
                </p>
                <p className="text-xs text-ink-700 dark:text-paper-300 mt-2.5 leading-relaxed">
                  {course.summary}
                </p>

                <div className="mt-4 pt-3 border-t border-ink-900/10 dark:border-paper-100/10">
                  <div className="text-[10px] font-mono uppercase tracking-wider text-ink-400 mb-2">
                    Core Topics (Tap to study)
                  </div>
                  <div className="space-y-1.5">
                    {course.topics.map((topic) => (
                      <Link
                        key={topic}
                        to={`/tutor?course=${encodeURIComponent(course.code)}&topic=${encodeURIComponent(topic)}`}
                        className="flex items-center justify-between gap-2 text-xs text-ink-700 dark:text-paper-200 hover:text-signal-600 dark:hover:text-signal-400 group"
                      >
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <BookMarked className="w-3 h-3 text-ink-400 group-hover:text-signal-500 shrink-0" />
                          <span className="truncate">{topic}</span>
                        </span>
                        <ArrowUpRight className="w-3 h-3 opacity-0 group-hover:opacity-100 shrink-0" />
                      </Link>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-5 pt-3 border-t border-ink-900/10 dark:border-paper-100/10 grid grid-cols-2 gap-2">
                <Link
                  to={`/tutor?course=${encodeURIComponent(course.code)}&topic=${encodeURIComponent(course.title)}`}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-xs font-semibold text-ink-800 dark:text-paper-100 hover:border-signal-500 transition-colors"
                >
                  <Bot className="w-3.5 h-3.5 text-signal-500" />
                  Study
                </Link>
                <Link
                  to={`/cbt?course=${encodeURIComponent(course.code)}&topic=${encodeURIComponent(course.title)}&autogen=1`}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold hover:bg-signal-600 dark:hover:bg-signal-500 dark:hover:text-white transition-colors"
                >
                  <Zap className="w-3.5 h-3.5" />
                  Take CBT
                </Link>
              </div>
            </article>
          ))}
        </div>

        {filtered.length === 0 && (
          <div className="text-center py-14 text-sm text-ink-500 dark:text-paper-400">
            No courses matched your filter. Try searching a different code or ask Engi directly on{' '}
            <Link to="/tutor" className="text-signal-600 font-semibold hover:underline">
              Engi Tutor
            </Link>
            .
          </div>
        )}
      </div>
    </div>
  );
}
