import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LogOut,
  RefreshCw,
  Search,
  ShieldCheck,
  Upload,
  UserCheck,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { sanitizeReturnPath } from '../components/auth/RouteGuards';
import {
  ENGINEERING_DISCIPLINES,
  LEVELS,
  NIGERIAN_INSTITUTIONS,
  isNigerianAcademicEmail,
} from '../data/universities';
import { EngineeringLevel } from '../types';
import { compressImageFile, uploadProfileOrCoverImage } from '../lib/imageUtils';

interface OnboardingDraft {
  step?: 1 | 2;
  fullName?: string;
  username?: string;
  uniQuery?: string;
  university?: string;
  discipline?: string;
  level?: EngineeringLevel;
  bio?: string;
  nigerianConfirmed?: boolean;
  referredBy?: string;
  verifyMethod?: 'none' | 'school_email' | 'student_id';
  schoolEmail?: string;
}

function getDraftKey(uid: string): string {
  return `nigine_onboarding_draft_${uid}`;
}

export function OnboardingPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const safeFrom = sanitizeReturnPath(params.get('from'));
  const { toast } = useToast();
  const {
    authStatus,
    firebaseUser,
    profile,
    isEmailVerified,
    checkUsernameAvailable,
    completeOnboarding,
    logout,
  } = useAuth();

  const [step, setStep] = useState<1 | 2>(1);
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [username, setUsername] = useState('');
  const [usernameStatus, setUsernameStatus] = useState<'idle' | 'checking' | 'ok' | 'taken' | 'invalid'>('idle');
  const [uniQuery, setUniQuery] = useState('');
  const [university, setUniversity] = useState('');
  const [discipline, setDiscipline] = useState<string>(ENGINEERING_DISCIPLINES[0]);
  const [level, setLevel] = useState<EngineeringLevel>('300L');
  const [bio, setBio] = useState('');
  const [nigerianConfirmed, setNigerianConfirmed] = useState(false);
  const [referredBy, setReferredBy] = useState(
    () => window.sessionStorage.getItem('nigine_ref') || ''
  );

  // Optional student verification
  const [verifyMethod, setVerifyMethod] = useState<'none' | 'school_email' | 'student_id'>('none');
  const [schoolEmail, setSchoolEmail] = useState(
    firebaseUser?.email && isNigerianAcademicEmail(firebaseUser.email) ? firebaseUser.email : ''
  );
  const [idFile, setIdFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const hydratedUidRef = useRef<string | null>(null);

  useEffect(() => {
    if (authStatus === 'loading') return;
    if (authStatus === 'signedOut' || !firebaseUser) navigate('/login', { replace: true });
    else if (profile) navigate(safeFrom, { replace: true });
  }, [authStatus, firebaseUser, profile, navigate, safeFrom]);

  // Restore saved onboarding draft for this uid once on mount
  useEffect(() => {
    if (!firebaseUser) return;
    if (hydratedUidRef.current === firebaseUser.uid) return;
    hydratedUidRef.current = firebaseUser.uid;

    try {
      const raw = window.localStorage.getItem(getDraftKey(firebaseUser.uid));
      if (!raw) return;
      const draft = JSON.parse(raw) as OnboardingDraft;
      if (draft.step === 1 || draft.step === 2) setStep(draft.step);
      if (typeof draft.fullName === 'string' && draft.fullName) setFullName(draft.fullName);
      if (typeof draft.username === 'string') setUsername(draft.username);
      if (typeof draft.uniQuery === 'string') setUniQuery(draft.uniQuery);
      if (typeof draft.university === 'string') setUniversity(draft.university);
      if (typeof draft.discipline === 'string' && draft.discipline) setDiscipline(draft.discipline);
      if (draft.level) setLevel(draft.level);
      if (typeof draft.bio === 'string') setBio(draft.bio);
      if (typeof draft.nigerianConfirmed === 'boolean') setNigerianConfirmed(draft.nigerianConfirmed);
      if (typeof draft.referredBy === 'string' && draft.referredBy) setReferredBy(draft.referredBy);
      if (draft.verifyMethod) setVerifyMethod(draft.verifyMethod);
      if (typeof draft.schoolEmail === 'string' && draft.schoolEmail) setSchoolEmail(draft.schoolEmail);
    } catch {
      // ignore malformed draft
    }
  }, [firebaseUser]);

  // Keep typed onboarding values persisted so Back / Continue / retry / refresh never lose state
  useEffect(() => {
    if (!firebaseUser || hydratedUidRef.current !== firebaseUser.uid) return;
    try {
      const draft: OnboardingDraft = {
        step,
        fullName,
        username,
        uniQuery,
        university,
        discipline,
        level,
        bio,
        nigerianConfirmed,
        referredBy,
        verifyMethod,
        schoolEmail,
      };
      window.localStorage.setItem(getDraftKey(firebaseUser.uid), JSON.stringify(draft));
    } catch {
      // ignore storage quota errors
    }
  }, [
    firebaseUser,
    step,
    fullName,
    username,
    uniQuery,
    university,
    discipline,
    level,
    bio,
    nigerianConfirmed,
    referredBy,
    verifyMethod,
    schoolEmail,
  ]);

  const filteredInstitutions = useMemo(() => {
    const q = uniQuery.trim().toLowerCase();
    if (!q) return NIGERIAN_INSTITUTIONS;
    return NIGERIAN_INSTITUTIONS.filter((i) =>
      `${i.name} ${i.short} ${i.state}`.toLowerCase().includes(q)
    );
  }, [uniQuery]);

  useEffect(() => {
    const clean = username.trim().toLowerCase();
    if (!clean) {
      setUsernameStatus('idle');
      return;
    }
    if (!/^[a-z0-9_]{3,30}$/.test(clean)) {
      setUsernameStatus('invalid');
      return;
    }
    setUsernameStatus('checking');
    const timer = window.setTimeout(async () => {
      const ok = await checkUsernameAvailable(clean);
      setUsernameStatus(ok ? 'ok' : 'taken');
    }, 320);
    return () => window.clearTimeout(timer);
  }, [username, checkUsernameAvailable]);

  const validateStep1 = useCallback(async (): Promise<boolean> => {
    setError('');
    if (fullName.trim().length < 2) {
      setError('Enter your full name.');
      return false;
    }
    const clean = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,30}$/.test(clean)) {
      setError('Pick a valid @username (3–30 lowercase letters, numbers, or underscores).');
      return false;
    }
    if (usernameStatus === 'taken') {
      setError('That @username is already taken. Try another.');
      return false;
    }
    if (usernameStatus !== 'ok') {
      const ok = await checkUsernameAvailable(clean);
      setUsernameStatus(ok ? 'ok' : 'taken');
      if (!ok) {
        setError('That @username is unavailable. Pick another handle.');
        return false;
      }
    }
    if (!university) {
      setError('Select your Nigerian university or polytechnic.');
      return false;
    }
    return true;
  }, [fullName, username, usernameStatus, university, checkUsernameAvailable]);

  const handleContinueStep = async () => {
    const ok = await validateStep1();
    if (ok) {
      setStep(2);
    }
  };

  const executeOnboardingSave = async () => {
    setError('');
    const step1Ok = await validateStep1();
    if (!step1Ok) {
      setStep(1);
      return;
    }
    if (!nigerianConfirmed) {
      return setError('Confirm that you are a Nigerian engineering student or graduate.');
    }

    if (verifyMethod === 'school_email' && !isNigerianAcademicEmail(schoolEmail)) {
      return setError('Enter a valid Nigerian institutional email ending in .edu.ng (or .uniben.edu).');
    }
    if (verifyMethod === 'student_id' && !idFile) {
      return setError('Attach a clear photo of your student ID card or skip verification for now.');
    }

    setSubmitting(true);
    try {
      let idPhotoUrl = '';
      if (verifyMethod === 'student_id' && idFile && firebaseUser) {
        const compressed = await compressImageFile(idFile, 960, 0.72);
        const uploaded = await uploadProfileOrCoverImage(
          firebaseUser.uid,
          'student_id',
          compressed
        );
        idPhotoUrl = uploaded.url;
      }

      await completeOnboarding({
        fullName,
        username,
        university,
        discipline,
        level,
        bio,
        referredBy,
        verificationMethod: verifyMethod,
        schoolEmail,
        idPhotoUrl,
      });

      window.sessionStorage.removeItem('nigine_ref');
      if (firebaseUser) {
        try {
          window.localStorage.removeItem(getDraftKey(firebaseUser.uid));
        } catch {
          // ignore
        }
      }
      toast('Profile created! Welcome to NIGINE.', 'success');
      navigate(safeFrom, { replace: true });
    } catch (err: unknown) {
      // Keep every typed field in state/draft so the user can retry or switch account cleanly
      setError(err instanceof Error ? err.message : 'Could not finish onboarding. Try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (step === 1) {
      await handleContinueStep();
      return;
    }
    await executeOnboardingSave();
  };

  return (
    <div className="max-w-2xl mx-auto px-4 py-10 sm:py-14">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 sm:p-8 space-y-6">
        {/* Visible Account & Escape Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-200 dark:border-slate-800 text-xs">
          <div className="min-w-0">
            <span className="text-slate-500">Signed in as </span>
            <strong className="font-mono text-slate-900 dark:text-white break-all">
              {firebaseUser?.email || 'Student account'}
            </strong>
            {!isEmailVerified && (
              <Link
                to="/verify-email"
                className="ml-2 font-semibold text-[#E85D04] hover:underline"
              >
                Verify email
              </Link>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void logout({ redirectTo: '/login' })}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:border-[#E85D04]"
            >
              <UserCheck className="w-3.5 h-3.5" /> Use a different account
            </button>
            <button
              type="button"
              onClick={() => void logout({ redirectTo: '/login' })}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-slate-700 px-2.5 py-1.5 font-semibold text-rose-600 dark:text-rose-400 hover:border-rose-500"
            >
              <LogOut className="w-3.5 h-3.5" /> Log out
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04]">
              Student Onboarding · Step {step} of 2
            </p>
            <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-950 dark:text-white mt-1">
              Set up your Nigerian engineering profile
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Tell classmates which faculty and level you are in so we can match your department rooms.
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setStep(1)}
              className={`h-2 rounded-full transition-all ${
                step === 1 ? 'w-7 bg-[#E85D04]' : 'w-2.5 bg-slate-300 dark:bg-slate-700'
              }`}
              aria-label="Step 1"
            />
            <button
              type="button"
              onClick={() => void handleContinueStep()}
              className={`h-2 rounded-full transition-all ${
                step === 2 ? 'w-7 bg-[#E85D04]' : 'w-2.5 bg-slate-300 dark:bg-slate-700'
              }`}
              aria-label="Step 2"
            />
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {error && (
            <div
              role="alert"
              className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-600 dark:text-rose-400 space-y-2.5"
            >
              <p className="font-medium leading-relaxed">{error}</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void (step === 2 ? executeOnboardingSave() : handleContinueStep())}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#E85D04] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#d15203] disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${submitting ? 'animate-spin' : ''}`} />
                  Try again
                </button>
                <button
                  type="button"
                  onClick={() => void logout({ redirectTo: '/login' })}
                  className="inline-flex items-center gap-1.5 rounded-md border border-rose-500/40 px-3 py-1.5 text-[11px] font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-500/10"
                >
                  <LogOut className="w-3 h-3" /> Log out
                </button>
              </div>
            </div>
          )}

          {step === 1 ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Full Name *
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Sadiq Abdullahi"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                  />
                </label>

                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Unique @username *
                  <div className="relative mt-1.5">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-mono text-sm">@</span>
                    <input
                      type="text"
                      required
                      value={username}
                      onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                      placeholder="sadiq_mech"
                      className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent pl-7 pr-8 py-2.5 text-sm font-mono"
                    />
                    {usernameStatus === 'ok' && (
                      <Check className="w-4 h-4 text-emerald-500 absolute right-2.5 top-1/2 -translate-y-1/2" />
                    )}
                    {(usernameStatus === 'taken' || usernameStatus === 'invalid') && (
                      <X className="w-4 h-4 text-rose-500 absolute right-2.5 top-1/2 -translate-y-1/2" />
                    )}
                  </div>
                  <span className="block text-[11px] mt-1 text-slate-500">
                    {usernameStatus === 'ok' && 'Username is available.'}
                    {usernameStatus === 'taken' && 'Already taken — try another.'}
                    {usernameStatus === 'invalid' && '3–30 lowercase letters, numbers, or _.'}
                    {usernameStatus === 'checking' && 'Checking availability...'}
                  </span>
                </label>
              </div>

              {/* Searchable Nigerian Institution Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Nigerian University or Polytechnic *
                  {university && (
                    <span className="ml-2 font-mono text-[#E85D04]">({university})</span>
                  )}
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    value={uniQuery}
                    onChange={(e) => setUniQuery(e.target.value)}
                    placeholder="Search UNILAG, FUTA, OAU, ABU, YABATECH, UNILORIN..."
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent pl-9 pr-3 py-2 text-sm"
                  />
                </div>
                <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800/70">
                  {filteredInstitutions.map((inst) => {
                    const selected = university === inst.name;
                    return (
                      <button
                        key={inst.name}
                        type="button"
                        onClick={() => setUniversity(inst.name)}
                        className={`w-full flex items-center justify-between px-3.5 py-2 text-left text-xs transition-colors ${
                          selected
                            ? 'bg-[#E85D04]/10 text-[#E85D04] font-semibold'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <span>{inst.name}</span>
                        <span className="font-mono text-[11px] opacity-75">
                          {inst.short} · {inst.state}
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="pt-1 flex items-center justify-between text-xs">
                  <span className="text-slate-500">School not listed?</span>
                  <button
                    type="button"
                    onClick={() => {
                      const custom = prompt('Enter your unlisted university or polytechnic name:');
                      if (custom && custom.trim()) {
                        setUniversity(custom.trim());
                        setUniQuery(custom.trim());
                        toast('Custom institution added.', 'success');
                      }
                    }}
                    className="font-semibold text-[#E85D04] hover:underline"
                  >
                    + Add unlisted school
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Engineering Discipline *
                  <select
                    value={discipline}
                    onChange={(e) => setDiscipline(e.target.value)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-3 py-2.5 text-sm"
                  >
                    {ENGINEERING_DISCIPLINES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Current Level *
                  <select
                    value={level}
                    onChange={(e) => setLevel(e.target.value as EngineeringLevel)}
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-3 py-2.5 text-sm"
                  >
                    {LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <button
                type="button"
                onClick={() => void handleContinueStep()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#E85D04] px-5 py-3 text-sm font-semibold text-white hover:bg-[#d15203] transition-colors"
              >
                Continue <ArrowRight className="w-4 h-4" />
              </button>
            </>
          ) : (
            <>
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] px-3.5 py-2.5 text-xs flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-600 dark:text-slate-400">
                  <strong className="text-slate-900 dark:text-white">{fullName}</strong> (@{username}) ·{' '}
                  {university} · {discipline} · {level}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setStep(1);
                  }}
                  className="font-semibold text-[#E85D04] hover:underline"
                >
                  Edit
                </button>
              </div>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Short Bio (max 240 chars)
                <textarea
                  rows={2}
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="What are you building, studying, or working on this semester?"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
                />
              </label>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Invited by @username (optional)
                <input
                  type="text"
                  value={referredBy}
                  onChange={(e) => setReferredBy(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                  placeholder="Leave blank if nobody invited you"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm font-mono"
                />
              </label>

              {/* Optional Student Verification */}
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] p-4 space-y-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-emerald-500" />
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    Optional: Apply for a Verified Student badge
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 text-xs">
                  {[
                    { id: 'none', label: 'Skip for now' },
                    { id: 'school_email', label: 'Use .edu.ng email' },
                    { id: 'student_id', label: 'Upload Student ID photo' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setVerifyMethod(opt.id as typeof verifyMethod)}
                      className={`px-3 py-1.5 rounded-lg border transition-colors ${
                        verifyMethod === opt.id
                          ? 'border-[#E85D04] bg-[#E85D04]/10 text-[#E85D04] font-semibold'
                          : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {verifyMethod === 'school_email' && (
                  <input
                    type="email"
                    value={schoolEmail}
                    onChange={(e) => setSchoolEmail(e.target.value)}
                    placeholder="yourname@futa.edu.ng"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#151B23] px-3.5 py-2 text-sm"
                  />
                )}

                {verifyMethod === 'student_id' && (
                  <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-400 dark:border-slate-700 p-4 text-xs text-slate-600 dark:text-slate-400 cursor-pointer hover:border-[#E85D04]">
                    <Upload className="w-4 h-4" />
                    <span>{idFile ? idFile.name : 'Choose clear photo of your campus ID card (reviewed by admins)'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => setIdFile(e.target.files?.[0] || null)}
                    />
                  </label>
                )}
              </div>

              {/* Nigerian Student Eligibility Checkbox */}
              <label className="flex items-start gap-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={nigerianConfirmed}
                  onChange={(e) => setNigerianConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-slate-400 accent-[#E85D04]"
                />
                <span>
                  I confirm that I am a Nigerian engineering undergraduate or graduate studying at (or graduated from) a Nigerian university or polytechnic.
                </span>
              </label>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setError('');
                    setStep(1);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-3 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:border-[#E85D04] disabled:opacity-50"
                >
                  <ArrowLeft className="w-4 h-4" /> Back
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="flex-1 rounded-lg bg-[#E85D04] px-5 py-3 text-sm font-semibold text-white hover:bg-[#d15203] disabled:opacity-50 transition-colors"
                >
                  {submitting ? 'Setting up profile...' : 'Finish & Enter NIGINE Community'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
}
