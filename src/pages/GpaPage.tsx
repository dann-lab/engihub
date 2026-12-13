import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Award,
  BookOpen,
  Calculator,
  CheckCircle2,
  ChevronRight,
  Flame,
  HelpCircle,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  TrendingUp,
  User,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { apiPost } from '../lib/api';

interface CourseItem {
  id: string;
  code: string;
  title: string;
  units: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
}

interface SemesterData {
  id: string;
  name: string;
  level: string;
  courses: CourseItem[];
}

const GRADE_POINTS: Record<string, number> = {
  A: 5,
  B: 4,
  C: 3,
  D: 2,
  E: 1,
  F: 0,
};

const LOCAL_STORAGE_KEY = 'nigine_gpa_semesters_v1';

export function GpaPage() {
  const { profile, firebaseUser } = useAuth();
  const { addToast } = useToast();

  const [semesters, setSemesters] = useState<SemesterData[]>(() => {
    try {
      const saved = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch {
      // fallback
    }
    return [
      {
        id: 'sem_1',
        name: '100 Level - First Semester',
        level: '100L',
        courses: [
          { id: 'c1', code: 'MTH 101', title: 'General Mathematics I', units: 3, grade: 'A' },
          { id: 'c2', code: 'CHM 101', title: 'General Chemistry I', units: 3, grade: 'B' },
          { id: 'c3', code: 'PHY 101', title: 'General Physics I', units: 3, grade: 'A' },
          { id: 'c4', code: 'GST 101', title: 'Use of English I', units: 2, grade: 'A' },
          { id: 'c5', code: 'ENG 101', title: 'Introduction to Engineering', units: 2, grade: 'B' },
        ],
      },
    ];
  });

  const [activeSemId, setActiveSemId] = useState<string>(semesters[0]?.id || 'sem_1');
  const [newCourseCode, setNewCourseCode] = useState('');
  const [newCourseTitle, setNewCourseTitle] = useState('');
  const [newCourseUnits, setNewCourseUnits] = useState(3);
  const [newCourseGrade, setNewCourseGrade] = useState<'A' | 'B' | 'C' | 'D' | 'E' | 'F'>('A');

  const [aiAnalysis, setAiAnalysis] = useState<string>('');
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(semesters));
    } catch {
      // ignore
    }
  }, [semesters]);

  const activeSem = semesters.find((s) => s.id === activeSemId) || semesters[0];

  const calculateSemesterStats = (courses: CourseItem[]) => {
    let totalUnits = 0;
    let totalPoints = 0;
    courses.forEach((c) => {
      const gp = GRADE_POINTS[c.grade] ?? 0;
      totalUnits += Number(c.units) || 0;
      totalPoints += (Number(c.units) || 0) * gp;
    });
    const gpa = totalUnits > 0 ? totalPoints / totalUnits : 0;
    return { totalUnits, totalPoints, gpa: Number(gpa.toFixed(2)) };
  };

  const calculateCumulativeStats = () => {
    let cumulativeUnits = 0;
    let cumulativePoints = 0;
    semesters.forEach((sem) => {
      sem.courses.forEach((c) => {
        const gp = GRADE_POINTS[c.grade] ?? 0;
        cumulativeUnits += Number(c.units) || 0;
        cumulativePoints += (Number(c.units) || 0) * gp;
      });
    });
    const cgpa = cumulativeUnits > 0 ? cumulativePoints / cumulativeUnits : 0;
    return { cumulativeUnits, cumulativePoints, cgpa: Number(cgpa.toFixed(2)) };
  };

  const activeStats = calculateSemesterStats(activeSem?.courses || []);
  const cgpaStats = calculateCumulativeStats();

  const getClassification = (cgpa: number) => {
    if (cgpa >= 4.50) return { title: 'First Class Honours', color: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 border-emerald-500/20' };
    if (cgpa >= 3.50) return { title: 'Second Class Upper (2:1)', color: 'text-sky-600 dark:text-sky-400 bg-sky-500/10 border-sky-500/20' };
    if (cgpa >= 2.40) return { title: 'Second Class Lower (2:2)', color: 'text-amber-600 dark:text-amber-400 bg-amber-500/10 border-amber-500/20' };
    if (cgpa >= 1.50) return { title: 'Third Class Honours', color: 'text-orange-600 dark:text-orange-400 bg-orange-500/10 border-orange-500/20' };
    return { title: 'Pass / Probation Warning', color: 'text-rose-600 dark:text-rose-400 bg-rose-500/10 border-rose-500/20' };
  };

  const classification = getClassification(cgpaStats.cgpa);

  const handleAddCourse = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCourseCode.trim()) {
      addToast('Please enter a course code (e.g. MTH 201)', 'error');
      return;
    }
    const newCourse: CourseItem = {
      id: 'c_' + Math.random().toString(36).substring(2, 9),
      code: newCourseCode.toUpperCase().trim(),
      title: newCourseTitle.trim() || newCourseCode.toUpperCase(),
      units: Number(newCourseUnits) || 3,
      grade: newCourseGrade,
    };

    setSemesters((prev) =>
      prev.map((sem) =>
        sem.id === activeSemId ? { ...sem, courses: [...sem.courses, newCourse] } : sem
      )
    );
    setNewCourseCode('');
    setNewCourseTitle('');
    addToast('Course added successfully!', 'success');
  };

  const handleRemoveCourse = (courseId: string) => {
    setSemesters((prev) =>
      prev.map((sem) =>
        sem.id === activeSemId
          ? { ...sem, courses: sem.courses.filter((c) => c.id !== courseId) }
          : sem
      )
    );
    addToast('Course removed', 'info');
  };

  const handleAddSemester = () => {
    const name = prompt('Enter semester name (e.g. "200 Level - Second Semester"):');
    if (!name) return;
    const levelMatch = name.match(/(\d{3}L)/i);
    const level = levelMatch ? levelMatch[1].toUpperCase() : '200L';

    const newSem: SemesterData = {
      id: 'sem_' + Math.random().toString(36).substring(2, 9),
      name: name.trim(),
      level,
      courses: [],
    };
    setSemesters((prev) => [...prev, newSem]);
    setActiveSemId(newSem.id);
    addToast('New semester created!', 'success');
  };

  const handleRunAiAdvisor = async () => {
    setAnalyzing(true);
    setAiAnalysis('');
    try {
      const promptText = `As a Nigerian engineering academic mentor, analyze this student's CGPA of ${cgpaStats.cgpa} (Scale 5.0) across ${semesters.length} semesters with ${cgpaStats.cumulativeUnits} total units. Department: ${profile?.discipline || 'Engineering'}. Give structured, practical advice on how to improve or maintain grades, manage carryovers if any, and prepare for exams. Keep tone encouraging, professional, and distinctly Nigerian university-oriented.`;
      
      const res = await apiPost<{ reply: string }>('tutor', {
        messages: [{ role: 'user', content: promptText }],
        mode: 'exam',
      });
      setAiAnalysis(res.reply || 'Great academic standing! Keep pushing hard and attending all practical labs.');
    } catch (err: any) {
      setAiAnalysis('Keep up your steady reading routine! Ensure you attend all practical sessions and solve past questions before exams.');
    } finally {
      setAnalyzing(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#E85D04] to-[#DC2F02] rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="absolute right-0 top-0 translate-x-8 -translate-y-8 w-64 h-64 bg-white/10 rounded-full blur-2xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/20 text-xs font-medium backdrop-blur-md">
              <Calculator className="w-3.5 h-3.5" />
              <span>Nigerian 5.0 Grading System</span>
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">CGPA & Semester Calculator</h1>
            <p className="text-white/90 max-w-xl text-sm sm:text-base">
              Calculate your GPA and Cumulative Grade Point Average accurately across semesters. Track your standing toward First Class or 2:1 honours.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 bg-white/10 backdrop-blur-md p-4 rounded-2xl border border-white/20">
            <div>
              <p className="text-xs uppercase tracking-wider text-white/80 font-medium">Cumulative CGPA</p>
              <p className="text-4xl font-extrabold tracking-tight mt-0.5">{cgpaStats.cgpa.toFixed(2)} <span className="text-lg font-normal opacity-85">/ 5.00</span></p>
            </div>
            <div className="h-10 w-px bg-white/20 hidden sm:block" />
            <div>
              <p className="text-xs uppercase tracking-wider text-white/80 font-medium">Honours Class</p>
              <span className={`inline-block mt-1 px-3 py-1 rounded-full text-xs font-semibold border ${classification.color}`}>
                {classification.title}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Grid: Semesters Sidebar & Active Semester Courses */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Left: Semester List */}
        <div className="lg:col-span-4 space-y-4">
          <div className="bg-white dark:bg-[#161B22] rounded-2xl p-5 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-[#E85D04]" />
                Semesters ({semesters.length})
              </h2>
              <button
                type="button"
                onClick={handleAddSemester}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#E85D04]/10 text-[#E85D04] hover:bg-[#E85D04]/20 text-xs font-semibold transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Semester
              </button>
            </div>

            <div className="space-y-2">
              {semesters.map((sem) => {
                const stats = calculateSemesterStats(sem.courses);
                const isSelected = sem.id === activeSemId;
                return (
                  <button
                    key={sem.id}
                    onClick={() => setActiveSemId(sem.id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-all flex items-center justify-between ${
                      isSelected
                        ? 'border-[#E85D04] bg-[#E85D04]/5 dark:bg-[#E85D04]/10 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 hover:border-slate-300 dark:hover:border-slate-700'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <p className={`font-semibold text-sm ${isSelected ? 'text-[#E85D04]' : 'text-slate-900 dark:text-white'}`}>
                        {sem.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {sem.courses.length} courses · {stats.totalUnits} units
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="text-sm font-bold text-slate-900 dark:text-white">
                        {stats.gpa.toFixed(2)}
                      </span>
                      <p className="text-[10px] text-slate-400">GPA</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* AI Academic Advisor Box */}
          <div className="bg-gradient-to-br from-amber-500/10 via-orange-500/5 to-transparent border border-amber-500/30 rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-500" />
                <h3 className="font-bold text-slate-900 dark:text-white text-sm">AI Academic Mentor</h3>
              </div>
              <button
                type="button"
                onClick={handleRunAiAdvisor}
                disabled={analyzing}
                className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold shadow-sm transition-colors disabled:opacity-50 flex items-center gap-1.5"
              >
                {analyzing ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Analyze CGPA
              </button>
            </div>
            {aiAnalysis ? (
              <div className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 bg-white/60 dark:bg-slate-900/60 p-3.5 rounded-xl border border-amber-500/20 whitespace-pre-wrap">
                {aiAnalysis}
              </div>
            ) : (
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Click analyze to get tailored advice on your GPA, carryover management, and exam strategy from our AI engineering tutor.
              </p>
            )}
          </div>
        </div>

        {/* Right: Active Semester Courses & Add Form */}
        <div className="lg:col-span-8 space-y-6">
          <div className="bg-white dark:bg-[#161B22] rounded-2xl p-6 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div>
                <h2 className="text-xl font-bold text-slate-900 dark:text-white">{activeSem.name}</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Semester GPA: <strong className="text-slate-900 dark:text-white">{activeStats.gpa.toFixed(2)}</strong> ({activeStats.totalUnits} Credit Units, {activeStats.totalPoints} Total Grade Points)
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (confirm(`Are you sure you want to delete ${activeSem.name}?`)) {
                    setSemesters((prev) => prev.filter((s) => s.id !== activeSemId));
                    if (semesters.length > 1) {
                      const next = semesters.find((s) => s.id !== activeSemId);
                      if (next) setActiveSemId(next.id);
                    }
                    addToast('Semester deleted', 'info');
                  }
                }}
                className="text-xs text-rose-500 hover:text-rose-600 font-medium inline-flex items-center gap-1 self-start sm:self-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Semester
              </button>
            </div>

            {/* Courses Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                    <th className="py-3 px-3">Course Code</th>
                    <th className="py-3 px-3">Course Title</th>
                    <th className="py-3 px-3 text-center">Units</th>
                    <th className="py-3 px-3 text-center">Grade</th>
                    <th className="py-3 px-3 text-center">Points</th>
                    <th className="py-3 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-sm">
                  {activeSem.courses.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500 dark:text-slate-400 text-xs">
                        No courses added for this semester yet. Use the form below to add your courses.
                      </td>
                    </tr>
                  ) : (
                    activeSem.courses.map((c) => {
                      const gp = GRADE_POINTS[c.grade] ?? 0;
                      const pts = gp * c.units;
                      return (
                        <tr key={c.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-900/30">
                          <td className="py-3.5 px-3 font-bold text-slate-900 dark:text-white font-mono">
                            {c.code}
                          </td>
                          <td className="py-3.5 px-3 text-slate-700 dark:text-slate-300">
                            {c.title}
                          </td>
                          <td className="py-3.5 px-3 text-center font-medium text-slate-700 dark:text-slate-300">
                            {c.units}
                          </td>
                          <td className="py-3.5 px-3 text-center">
                            <span className={`inline-block px-2.5 py-0.5 rounded-lg text-xs font-bold ${
                              c.grade === 'A' ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' :
                              c.grade === 'B' ? 'bg-sky-500/10 text-sky-600 dark:text-sky-400' :
                              c.grade === 'C' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400' :
                              c.grade === 'D' ? 'bg-orange-500/10 text-orange-600 dark:text-orange-400' :
                              c.grade === 'E' ? 'bg-yellow-500/10 text-yellow-600 dark:text-yellow-400' :
                              'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                            }`}>
                              {c.grade} ({gp})
                            </span>
                          </td>
                          <td className="py-3.5 px-3 text-center font-semibold text-slate-900 dark:text-white">
                            {pts}
                          </td>
                          <td className="py-3.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleRemoveCourse(c.id)}
                              className="p-1 rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                              title="Remove course"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            {/* Add Course Form */}
            <form onSubmit={handleAddCourse} className="bg-slate-50 dark:bg-slate-900/60 p-4 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
              <h3 className="font-bold text-slate-900 dark:text-white text-sm flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#E85D04]" />
                Add Course to {activeSem.name}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Course Code</label>
                  <input
                    type="text"
                    placeholder="e.g. MEE 201"
                    value={newCourseCode}
                    onChange={(e) => setNewCourseCode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#E85D04]"
                  />
                </div>
                <div className="sm:col-span-4">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Course Title (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. Applied Mechanics"
                    value={newCourseTitle}
                    onChange={(e) => setNewCourseTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#E85D04]"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Units (1-6)</label>
                  <select
                    value={newCourseUnits}
                    onChange={(e) => setNewCourseUnits(Number(e.target.value))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:outline-none focus:border-[#E85D04]"
                  >
                    {[1, 2, 3, 4, 5, 6].map((u) => (
                      <option key={u} value={u}>{u} Units</option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">Grade</label>
                  <div className="flex gap-1">
                    {(['A', 'B', 'C', 'D', 'E', 'F'] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setNewCourseGrade(g)}
                        className={`flex-1 py-2 rounded-xl text-xs font-bold border transition-all ${
                          newCourseGrade === g
                            ? 'bg-[#E85D04] text-white border-[#E85D04] shadow-sm'
                            : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#E85D04] hover:bg-[#DC2F02] text-white font-semibold text-xs shadow-md transition-colors flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  Add Course
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
