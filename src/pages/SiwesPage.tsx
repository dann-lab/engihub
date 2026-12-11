import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  AlertTriangle,
  Bell,
  BookCheck,
  Briefcase,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  FileText,
  FileUp,
  Info,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  MessageSquare,
  Navigation,
  Plus,
  Printer,
  Search,
  Send,
  Share2,
  Sparkles,
  Star,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { db, storage } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { postAi } from '../lib/aiClient';
import { getNigeriaDateKey } from '../lib/streakUtils';
import { NigeriaPlacementMap } from '../components/siwes/NigeriaPlacementMap';
import { NIGERIAN_STATES, STARTER_SIWES_PLACEMENTS } from '../data/learningSeedData';
import { ENGINEERING_DISCIPLINES, ENGINEERING_LEVELS } from '../data/universities';
import {
  LogbookEntry,
  SiwesAppStatus,
  SiwesApplication,
  SiwesPlacement,
  SiwesReview,
  SiwesStudentProfile,
} from '../types';

type SiwesTab = 'directory' | 'tracker' | 'toolkit' | 'logbook' | 'guide';

const APP_STATUSES: SiwesAppStatus[] = ['Saved', 'Applied', 'Interview', 'Offer', 'Rejected'];

const ITF_CHECKLIST = [
  'Departmental / Faculty SIWES Introduction Letter (stamped)',
  'ITF Form 8 (End-of-Programme Report Sheet)',
  'SPE 1 Form (Student Commencement of Attachment Form)',
  'Official Company Acceptance Letter (signed & stamped)',
  'Student Industrial Training Logbook',
  '2–4 Passport Photographs & Valid School ID Card',
  'Active Nigerian Bank Account & BVN (for ITF allowance form)',
];

const LOCAL_CHECKLIST_KEY = 'nigine_siwes_doc_checklist_v1';

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export default function SiwesPage() {
  const { firebaseUser, profile, userPrivate, isEmailVerified } = useAuth();
  const { addToast } = useToast();
  const navigate = useNavigate();

  const [tab, setTab] = useState<SiwesTab>('directory');
  const [viewMode, setViewMode] = useState<'list' | 'map'>('list');

  // Directory & Filters
  const [livePlacements, setLivePlacements] = useState<SiwesPlacement[]>([]);
  const [reviews, setReviews] = useState<SiwesReview[]>([]);
  const [search, setSearch] = useState('');
  const [disciplineFilter, setDisciplineFilter] = useState('ALL');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [stipendFilter, setStipendFilter] = useState('ALL');
  const [accommOnly, setAccommOnly] = useState(false);
  const [matchMode, setMatchMode] = useState(false);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locating, setLocating] = useState(false);

  // Selected placement modal & review composer
  const [selectedPlacement, setSelectedPlacement] = useState<SiwesPlacement | null>(null);
  const [revSupervision, setRevSupervision] = useState(4);
  const [revLearning, setRevLearning] = useState(4);
  const [revStipend, setRevStipend] = useState(3);
  const [revSafety, setRevSafety] = useState(5);
  const [revYear, setRevYear] = useState('2025');
  const [revComment, setRevComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);

  // Submit new placement modal
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [subCompany, setSubCompany] = useState('');
  const [subIndustry, setSubIndustry] = useState('Engineering & Manufacturing');
  const [subState, setSubState] = useState('Lagos');
  const [subCity, setSubCity] = useState('');
  const [subStipend, setSubStipend] = useState<'Paid' | 'Unpaid' | 'Varies'>('Paid');
  const [subAccomm, setSubAccomm] = useState(false);
  const [subUrl, setSubUrl] = useState('');
  const [subSummary, setSubSummary] = useState('');
  const [subDiscipline, setSubDiscipline] = useState(profile?.discipline || 'Mechanical Engineering');
  const [submittingPlacement, setSubmittingPlacement] = useState(false);

  // SIWES Profile & Application Tracker
  const [siwesProfile, setSiwesProfile] = useState<SiwesStudentProfile>({
    discipline: profile?.discipline || 'Mechanical Engineering',
    level: profile?.level || '400L',
    preferredStates: ['Lagos', 'FCT Abuja'],
    preferredCities: 'Lagos, Abuja',
    willingToRelocate: true,
    skills: ['AutoCAD', 'Safety (HSE)', 'Python / MATLAB'],
    availability: '6 Months (March – August)',
    alertsEnabled: true,
  });
  const [skillsInput, setSkillsInput] = useState('AutoCAD, Safety (HSE), Python / MATLAB');
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingCv, setUploadingCv] = useState(false);

  const [applications, setApplications] = useState<SiwesApplication[]>([]);
  const [newAppCompany, setNewAppCompany] = useState('');
  const [newAppState, setNewAppState] = useState('Lagos');
  const [newAppRole, setNewAppRole] = useState('Engineering SIWES Intern');
  const [newAppReminder, setNewAppReminder] = useState('');

  // Toolkit State
  const [letterCompany, setLetterCompany] = useState('Dangote Petroleum Refinery');
  const [generatedLetter, setGeneratedLetter] = useState('');
  const [generatingLetter, setGeneratingLetter] = useState(false);

  const [interviewCompany, setInterviewCompany] = useState('Shell Nigeria');
  const [interviewMsgs, setInterviewMsgs] = useState<{ role: 'interviewer' | 'student'; text: string }[]>([]);
  const [interviewAnswer, setInterviewAnswer] = useState('');
  const [interviewBusy, setInterviewBusy] = useState(false);

  const [docChecklist, setDocChecklist] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem(LOCAL_CHECKLIST_KEY) || '{}');
    } catch {
      return {};
    }
  });

  // Logbook State
  const [logEntries, setLogEntries] = useState<LogbookEntry[]>([]);
  const [logDate, setLogDate] = useState(() => getNigeriaDateKey());
  const [logWeek, setLogWeek] = useState(1);
  const [logDept, setLogDept] = useState('Maintenance & Instrumentation Unit');
  const [logRaw, setLogRaw] = useState('');
  const [logPolished, setLogPolished] = useState('');
  const [polishingLog, setPolishingLog] = useState(false);
  const [savingLog, setSavingLog] = useState(false);

  // Sync student SIWES profile from Firestore
  useEffect(() => {
    if (userPrivate?.siwesProfile) {
      setSiwesProfile(userPrivate.siwesProfile);
      setSkillsInput((userPrivate.siwesProfile.skills || []).join(', '));
    } else if (profile) {
      setSiwesProfile((prev) => ({
        ...prev,
        discipline: profile.discipline || prev.discipline,
        level: profile.level || prev.level,
      }));
    }
  }, [userPrivate, profile]);

  // Subscribe to approved SIWES placements & reviews
  useEffect(() => {
    const q = query(collection(db, 'siwesPlacements'), where('status', '==', 'approved'));
    const unsub1 = onSnapshot(
      q,
      (snap) => {
        setLivePlacements(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SiwesPlacement, 'id'>) }))
        );
      },
      () => {}
    );
    const unsub2 = onSnapshot(
      collection(db, 'siwesReviews'),
      (snap) => {
        setReviews(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SiwesReview, 'id'>) })));
      },
      () => {}
    );
    return () => {
      unsub1();
      unsub2();
    };
  }, []);

  // Subscribe to private applications & logbook entries
  useEffect(() => {
    if (!firebaseUser) {
      setApplications([]);
      setLogEntries([]);
      return;
    }
    const qApps = query(
      collection(db, 'siwesApplications'),
      where('uid', '==', firebaseUser.uid),
      orderBy('updatedAt', 'desc')
    );
    const unsubApps = onSnapshot(
      qApps,
      (snap) => {
        setApplications(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SiwesApplication, 'id'>) }))
        );
      },
      () => {}
    );

    const qLogs = query(
      collection(db, 'logbookEntries'),
      where('uid', '==', firebaseUser.uid),
      orderBy('entryDate', 'desc')
    );
    const unsubLogs = onSnapshot(
      qLogs,
      (snap) => {
        setLogEntries(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LogbookEntry, 'id'>) }))
        );
      },
      () => {}
    );

    return () => {
      unsubApps();
      unsubLogs();
    };
  }, [firebaseUser]);

  const allPlacements = useMemo(() => {
    const map = new Map<string, SiwesPlacement>();
    STARTER_SIWES_PLACEMENTS.forEach((p) => map.set(p.id, p));
    livePlacements.forEach((p) => map.set(p.id, p));
    return Array.from(map.values());
  }, [livePlacements]);

  // Match scoring & filtering
  const rankedPlacements = useMemo(() => {
    const list = allPlacements
      .filter((p) => {
        if (disciplineFilter !== 'ALL' && !p.disciplines.includes(disciplineFilter)) return false;
        if (stateFilter !== 'ALL' && p.state !== stateFilter) return false;
        if (stipendFilter !== 'ALL' && p.stipend !== stipendFilter) return false;
        if (accommOnly && !p.accommodation) return false;
        if (search.trim()) {
          const q = search.toLowerCase();
          return (
            p.companyName.toLowerCase().includes(q) ||
            p.industry.toLowerCase().includes(q) ||
            p.city.toLowerCase().includes(q) ||
            p.state.toLowerCase().includes(q) ||
            p.summary.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .map((p) => {
        let score = 0;
        const reasons: string[] = [];
        if (p.disciplines.includes(siwesProfile.discipline)) {
          score += 45;
          reasons.push(`Accepts ${siwesProfile.discipline}`);
        }
        if (siwesProfile.preferredStates.includes(p.state)) {
          score += 30;
          reasons.push(`Located in your preferred state (${p.state})`);
        } else if (siwesProfile.willingToRelocate) {
          score += 10;
          reasons.push('Matches your willingness to relocate');
        }
        if (p.stipend === 'Paid') {
          score += 15;
          reasons.push('Paid stipend reported');
        }
        if (p.accommodation) {
          score += 10;
          reasons.push('Accommodation support available');
        }

        const distanceKm = userCoords ? haversineKm(userCoords.lat, userCoords.lng, p.lat, p.lng) : null;
        return { placement: p, score, reasons, distanceKm };
      });

    if (userCoords && !matchMode) {
      return list.sort((a, b) => (a.distanceKm ?? 99999) - (b.distanceKm ?? 99999));
    }
    if (matchMode) {
      return list.sort((a, b) => b.score - a.score);
    }
    return list;
  }, [
    allPlacements,
    disciplineFilter,
    stateFilter,
    stipendFilter,
    accommOnly,
    search,
    siwesProfile,
    userCoords,
    matchMode,
  ]);

  const matchingAlertCount = useMemo(() => {
    return allPlacements.filter(
      (p) =>
        p.disciplines.includes(siwesProfile.discipline) &&
        siwesProfile.preferredStates.includes(p.state)
    ).length;
  }, [allPlacements, siwesProfile]);

  const todayLogged = useMemo(() => {
    const today = getNigeriaDateKey();
    return logEntries.some((e) => e.entryDate === today);
  }, [logEntries]);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      addToast('Browser geolocation is unavailable. Use the State filter instead.', 'warning');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setMatchMode(false);
        setLocating(false);
        addToast('Sorted placements by distance from your location.', 'success');
      },
      () => {
        setLocating(false);
        addToast('Location permission declined. Filter manually by State/City.', 'info');
      },
      { timeout: 8000 }
    );
  };

  const handleTrackPlacement = async (p: SiwesPlacement) => {
    if (!firebaseUser || !isEmailVerified) {
      addToast('Sign in to save placements to your Application Tracker.', 'warning');
      navigate('/auth');
      return;
    }
    const now = new Date().toISOString();
    const appId = `app_${firebaseUser.uid.slice(0, 6)}_${p.id}`;
    try {
      await setDoc(
        doc(db, 'siwesApplications', appId),
        {
          uid: firebaseUser.uid,
          placementId: p.id,
          companyName: p.companyName,
          state: p.state,
          role: p.typicalRoles[0] || `${siwesProfile.discipline} SIWES Intern`,
          status: 'Saved',
          notes: `Official site: ${p.officialUrl}`,
          createdAt: now,
          updatedAt: now,
        },
        { merge: true }
      );
      addToast(`Saved ${p.companyName} to your Application Tracker.`, 'success');
    } catch {
      addToast('Could not save application right now.', 'error');
    }
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlacement) return;
    if (!firebaseUser || !profile || !isEmailVerified) {
      addToast('Sign in with your completed profile to post a SIWES review.', 'warning');
      return;
    }
    if (revComment.trim().length < 8) {
      addToast('Write a brief honest note about your experience (at least 8 characters).', 'warning');
      return;
    }
    setSubmittingReview(true);
    try {
      await addDoc(collection(db, 'siwesReviews'), {
        placementId: selectedPlacement.id,
        authorId: firebaseUser.uid,
        authorName: profile.fullName,
        authorUniversity: profile.universityShort || profile.university,
        authorDiscipline: profile.discipline,
        year: revYear,
        supervision: revSupervision,
        learning: revLearning,
        stipend: revStipend,
        safety: revSafety,
        comment: revComment.trim().slice(0, 780),
        createdAt: new Date().toISOString(),
      });
      setRevComment('');
      addToast('Review published! Thanks for helping fellow students.', 'success');
    } catch {
      addToast('Could not submit review.', 'error');
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleSubmitPlacement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isEmailVerified) {
      addToast('Sign in with your verified account to submit a SIWES placement.', 'warning');
      return;
    }
    setSubmittingPlacement(true);
    try {
      const id = `siwes_stu_${Date.now()}`;
      await setDoc(doc(db, 'siwesPlacements', id), {
        companyName: subCompany.trim().slice(0, 130),
        industry: subIndustry.trim(),
        disciplines: [subDiscipline],
        state: subState,
        city: subCity.trim() || subState,
        lat: subState === 'Lagos' ? 6.5244 : subState === 'Rivers' ? 4.8156 : 9.0765,
        lng: subState === 'Lagos' ? 3.3792 : subState === 'Rivers' ? 7.0498 : 7.3986,
        companySize: 'Mid-size',
        stipend: subStipend,
        accommodation: subAccomm,
        officialUrl: subUrl.trim().startsWith('http') ? subUrl.trim() : 'https://www.itf.gov.ng',
        verifyBeforeApplying: true,
        summary: subSummary.trim().slice(0, 400),
        typicalRoles: [`${subDiscipline} SIWES Intern`],
        applicationWindow: 'Student-submitted — verify current window with HR',
        status: 'pending',
        submittedBy: firebaseUser.uid,
        submittedByName: profile?.fullName || 'NIGINE Student',
        createdAt: new Date().toISOString(),
      });
      addToast('Placement submitted for admin approval! Once approved it goes live for everyone.', 'success');
      setShowSubmitModal(false);
      setSubCompany('');
      setSubCity('');
      setSubSummary('');
      setSubUrl('');
    } catch {
      addToast('Could not submit placement right now.', 'error');
    } finally {
      setSubmittingPlacement(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isEmailVerified) {
      addToast('Sign in to save your SIWES profile.', 'warning');
      return;
    }
    setSavingProfile(true);
    const updated: SiwesStudentProfile = {
      ...siwesProfile,
      skills: skillsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 15),
    };
    setSiwesProfile(updated);
    try {
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        siwesProfile: updated,
        updatedAt: new Date().toISOString(),
      });
      addToast('SIWES matching profile saved!', 'success');
    } catch {
      addToast('Could not save profile.', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUploadCv = async (file: File) => {
    if (!firebaseUser || !isEmailVerified) {
      addToast('Sign in to upload your private CV.', 'warning');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      addToast('CV must be under 5 MB (PDF or DOCX).', 'warning');
      return;
    }
    setUploadingCv(true);
    try {
      const safeName = `${Date.now()}_${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      const path = `cvs/${firebaseUser.uid}/${safeName}`;
      const sRef = ref(storage, path);
      await uploadBytes(sRef, file);
      const url = await getDownloadURL(sRef);
      const updated: SiwesStudentProfile = { ...siwesProfile, cvUrl: url, cvFileName: file.name };
      setSiwesProfile(updated);
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        siwesProfile: updated,
        updatedAt: new Date().toISOString(),
      });
      addToast('Private CV uploaded to your SIWES profile.', 'success');
    } catch {
      addToast('CV upload failed. Ensure it is a PDF or DOCX under 5 MB.', 'error');
    } finally {
      setUploadingCv(false);
    }
  };

  const handleAddManualApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isEmailVerified || !newAppCompany.trim()) return;
    const now = new Date().toISOString();
    try {
      await addDoc(collection(db, 'siwesApplications'), {
        uid: firebaseUser.uid,
        companyName: newAppCompany.trim().slice(0, 130),
        state: newAppState,
        role: newAppRole.trim() || 'SIWES Intern',
        status: 'Applied',
        reminderDate: newAppReminder,
        notes: '',
        createdAt: now,
        updatedAt: now,
      });
      setNewAppCompany('');
      setNewAppReminder('');
      addToast('Application added to tracker.', 'success');
    } catch {
      addToast('Could not add application.', 'error');
    }
  };

  const handleGenerateLetter = async () => {
    if (!firebaseUser || !isEmailVerified) {
      addToast('Sign in to generate a tailored SIWES application letter.', 'warning');
      navigate('/auth');
      return;
    }
    setGeneratingLetter(true);
    try {
      const res = await postAi<{ result: string }>('siwes', {
        task: 'letter',
        payload: {
          fullName: profile?.fullName || 'Engineering Student',
          university: profile?.university || 'Nigerian University',
          discipline: siwesProfile.discipline,
          level: siwesProfile.level,
          companyName: letterCompany,
          availability: siwesProfile.availability,
          skills: skillsInput,
        },
      });
      setGeneratedLetter(res.result || '');
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Letter generation failed.', 'error');
    } finally {
      setGeneratingLetter(false);
    }
  };

  const handleInterviewTurn = async (studentReply?: string) => {
    if (!firebaseUser || !isEmailVerified) {
      addToast('Sign in to practise SIWES interviews with Engi.', 'warning');
      navigate('/auth');
      return;
    }
    setInterviewBusy(true);
    if (studentReply) {
      setInterviewMsgs((prev) => [...prev, { role: 'student', text: studentReply }]);
      setInterviewAnswer('');
    } else {
      setInterviewMsgs([]);
    }
    try {
      const res = await postAi<{ result: string }>('siwes', {
        task: 'interview',
        payload: {
          companyName: interviewCompany,
          discipline: siwesProfile.discipline,
          level: siwesProfile.level,
          studentAnswer: studentReply || '',
        },
      });
      setInterviewMsgs((prev) => [...prev, { role: 'interviewer', text: res.result || '' }]);
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Interview service unavailable.', 'error');
    } finally {
      setInterviewBusy(false);
    }
  };

  const handlePolishLogbook = async () => {
    if (!logRaw.trim() || logRaw.trim().length < 10) {
      addToast('Write a few rough notes about what you did on site or in the workshop first.', 'warning');
      return;
    }
    if (!firebaseUser || !isEmailVerified) {
      addToast('Sign in to polish logbook entries with Engi.', 'warning');
      return;
    }
    setPolishingLog(true);
    try {
      const res = await postAi<{ result: string }>('siwes', {
        task: 'logbook',
        payload: { roughNotes: logRaw },
      });
      setLogPolished(res.result || '');
    } catch (err: unknown) {
      addToast(err instanceof Error ? err.message : 'Could not polish logbook entry.', 'error');
    } finally {
      setPolishingLog(false);
    }
  };

  const handleSaveLogEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !isEmailVerified) {
      addToast('Sign in to save SIWES logbook entries.', 'warning');
      return;
    }
    if (!logRaw.trim()) return;
    setSavingLog(true);
    const now = new Date().toISOString();
    try {
      await addDoc(collection(db, 'logbookEntries'), {
        uid: firebaseUser.uid,
        entryDate: logDate,
        weekNumber: logWeek,
        department: logDept.trim() || 'Engineering Unit',
        rawActivity: logRaw.trim().slice(0, 3900),
        polishedEntry: logPolished.trim(),
        createdAt: now,
        updatedAt: now,
      });
      setLogRaw('');
      setLogPolished('');
      addToast('Logbook entry saved!', 'success');
    } catch {
      addToast('Could not save logbook entry.', 'error');
    } finally {
      setSavingLog(false);
    }
  };

  const shareSiwesToCommunity = async (companyName: string) => {
    if (!firebaseUser || !profile || !isEmailVerified) {
      addToast('Sign in with your completed profile to post to Community.', 'warning');
      return;
    }
    try {
      await addDoc(collection(db, 'posts'), {
        authorId: firebaseUser.uid,
        authorName: profile.fullName,
        authorUsername: profile.username,
        authorAvatar: profile.avatarUrl || '',
        authorUniversity: profile.universityShort || profile.university,
        authorDiscipline: profile.discipline,
        authorVerified: profile.verifiedStudent,
        content: `Looking into SIWES placement at ${companyName} (${siwesProfile.discipline}). Anyone from NIGINE who interned there recently — how was supervision and workshop exposure? #SIWES #NigerianEngineers`,
        hashtags: ['siwes', 'nigerianengineers'],
        mentions: [],
        images: [],
        starsCount: 0,
        repliesCount: 0,
        repostsCount: 0,
        visibility: 'public',
        createdAt: new Date().toISOString(),
      });
      addToast('Posted SIWES discussion to Community!', 'success');
    } catch {
      addToast('Could not post right now.', 'error');
    }
  };

  const copyText = async (txt: string, label: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      addToast(`${label} copied to clipboard.`, 'success');
    } catch {
      addToast('Select and copy manually.', 'info');
    }
  };

  const emailTemplate = `Subject: Application for 6-Month SIWES Industrial Training — ${profile?.fullName || '[Your Full Name]'} (${siwesProfile.discipline})

Dear HR / Industrial Training Coordinator,

I am ${profile?.fullName || '[Your Full Name]'}, a ${siwesProfile.level} ${siwesProfile.discipline} student at ${profile?.university || '[Your University]'}. I am writing to apply for a SIWES placement with your engineering team for ${siwesProfile.availability}.

My practical skills include ${skillsInput}. Attached are my CV and my department's official ITF SIWES Introduction Letter.

I would welcome the chance to contribute safely and learn under your engineers. Thank you for your time.

Best regards,
${profile?.fullName || '[Your Full Name]'}
[Your Phone Number]`;

  const whatsappTemplate = `Good morning Sir/Ma. My name is ${profile?.fullName || '[Name]'}, a ${siwesProfile.level} ${siwesProfile.discipline} student from ${profile?.universityShort || profile?.university || '[University]'}. I am applying for a SIWES placement (${siwesProfile.availability}). I have my school ITF introduction letter and CV ready. Please could you confirm where or when I can submit my application? Thank you.`;

  return (
    <div className="min-h-screen pt-20 pb-24 lg:pb-12 bg-paper-50 dark:bg-ink-950">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-ink-900/10 dark:border-paper-100/10">
          <div>
            <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-signal-600 dark:text-signal-400">
              <Briefcase className="w-4 h-4" />
              <span>Nigerian Engineering SIWES Hub · Directory, Tracker & Logbook</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold text-ink-900 dark:text-paper-50 mt-1">
              Land your SIWES & track every week
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setShowSubmitModal(true)}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-signal-500 text-white text-xs font-semibold hover:bg-signal-600 self-start md:self-auto"
          >
            <Plus className="w-4 h-4" />
            Add a place that took you
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="mt-4 flex overflow-x-auto gap-1.5 pb-1">
          {(
            [
              { id: 'directory', label: 'Placements & Map', icon: <Building2 className="w-3.5 h-3.5" /> },
              { id: 'tracker', label: `Profile & Tracker (${applications.length})`, icon: <UserCheck className="w-3.5 h-3.5" /> },
              { id: 'toolkit', label: 'Application Toolkit', icon: <FileText className="w-3.5 h-3.5" /> },
              { id: 'logbook', label: `Logbook Assistant (${logEntries.length})`, icon: <BookCheck className="w-3.5 h-3.5" /> },
              { id: 'guide', label: 'Official ITF Guide', icon: <Info className="w-3.5 h-3.5" /> },
            ] as { id: SiwesTab; label: string; icon: React.ReactNode }[]
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950'
                  : 'bg-white dark:bg-ink-900 border border-ink-900/10 dark:border-paper-100/10 text-ink-700 dark:text-paper-300 hover:border-signal-500'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* ==================== TAB 1: DIRECTORY & MAP ==================== */}
        {tab === 'directory' && (
          <div className="mt-5 space-y-5">
            {/* Placement Alert Banner */}
            {siwesProfile.alertsEnabled && matchingAlertCount > 0 && (
              <div className="p-3.5 rounded-xl border border-signal-500/25 bg-signal-500/5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-2 text-ink-800 dark:text-paper-200">
                  <Bell className="w-4 h-4 text-signal-500 shrink-0" />
                  <span>
                    <strong>{matchingAlertCount} engineering organizations</strong> match your discipline ({siwesProfile.discipline}) in {siwesProfile.preferredStates.join(', ')}.
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setMatchMode((m) => !m)}
                  className="font-semibold text-signal-600 dark:text-signal-400 hover:underline"
                >
                  {matchMode ? 'Reset ranking' : 'Show Match Me ranking'}
                </button>
              </div>
            )}

            {/* Honest Verification Banner */}
            <div className="p-3.5 rounded-xl border border-amber-500/30 bg-amber-500/5 text-xs text-ink-700 dark:text-paper-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <span>
                <strong>Verify before applying:</strong> NIGINE never fabricates vacancies, personal HR emails, or phone numbers. Always verify current SIWES intake windows through the organization’s official website or your school’s SIWES unit, and never pay anyone for a placement.
              </span>
            </div>

            {/* Filter Controls */}
            <div className="p-4 rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                <div className="md:col-span-4 relative">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search company, industry, or city..."
                    className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  />
                </div>
                <div className="md:col-span-3">
                  <select
                    value={disciplineFilter}
                    onChange={(e) => setDisciplineFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  >
                    <option value="ALL">All Disciplines</option>
                    {ENGINEERING_DISCIPLINES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-3">
                  <select
                    value={stateFilter}
                    onChange={(e) => setStateFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  >
                    <option value="ALL">All 36 States + FCT</option>
                    {NIGERIAN_STATES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-2">
                  <select
                    value={stipendFilter}
                    onChange={(e) => setStipendFilter(e.target.value)}
                    className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  >
                    <option value="ALL">Any Stipend</option>
                    <option value="Paid">Paid</option>
                    <option value="Unpaid">Unpaid</option>
                    <option value="Varies">Varies</option>
                  </select>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-ink-900/10 dark:border-paper-100/10">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleLocateMe}
                    disabled={locating}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      userCoords
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-ink-900/15 dark:border-paper-100/15 hover:border-signal-500'
                    }`}
                  >
                    {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Navigation className="w-3.5 h-3.5" />}
                    {userCoords ? 'Sorted Near Me' : 'Near me'}
                  </button>

                  <button
                    type="button"
                    onClick={() => setMatchMode((m) => !m)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                      matchMode
                        ? 'border-signal-500 bg-signal-500 text-white'
                        : 'border-ink-900/15 dark:border-paper-100/15 hover:border-signal-500'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Match me
                  </button>

                  <label className="inline-flex items-center gap-1.5 text-xs text-ink-700 dark:text-paper-300 cursor-pointer ml-1">
                    <input
                      type="checkbox"
                      checked={accommOnly}
                      onChange={(e) => setAccommOnly(e.target.checked)}
                      className="rounded accent-signal-500"
                    />
                    Accommodation provided
                  </label>
                </div>

                <div className="inline-flex rounded-lg border border-ink-900/15 dark:border-paper-100/15 p-0.5 bg-paper-50 dark:bg-ink-950">
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md ${
                      viewMode === 'list' ? 'bg-ink-900 text-paper-50 dark:bg-paper-100 dark:text-ink-950' : ''
                    }`}
                  >
                    <List className="w-3.5 h-3.5" />
                    List
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('map')}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-md ${
                      viewMode === 'map' ? 'bg-ink-900 text-paper-50 dark:bg-paper-100 dark:text-ink-950' : ''
                    }`}
                  >
                    <MapIcon className="w-3.5 h-3.5" />
                    Map
                  </button>
                </div>
              </div>
            </div>

            {viewMode === 'map' && (
              <NigeriaPlacementMap
                placements={rankedPlacements.map((r) => r.placement)}
                selectedState={stateFilter}
                onSelectState={setStateFilter}
                onSelectPlacement={setSelectedPlacement}
                userCoords={userCoords}
              />
            )}

            {/* Placements Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {rankedPlacements.map(({ placement: p, score, reasons, distanceKm }) => {
                const pReviews = reviews.filter((r) => r.placementId === p.id);
                const avgRating =
                  pReviews.length > 0
                    ? (
                        pReviews.reduce(
                          (acc, r) => acc + (r.supervision + r.learning + r.stipend + r.safety) / 4,
                          0
                        ) / pReviews.length
                      ).toFixed(1)
                    : null;

                return (
                  <article
                    key={p.id}
                    className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5 flex flex-col justify-between hover:border-signal-500/40 transition-colors"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="text-signal-600 dark:text-signal-400 font-semibold">
                          {p.industry}
                        </span>
                        <span className="text-ink-500">
                          {distanceKm !== null ? `~${distanceKm} km` : p.state}
                        </span>
                      </div>

                      <h3 className="text-base font-display font-bold text-ink-900 dark:text-paper-50 mt-1">
                        {p.companyName}
                      </h3>

                      <div className="flex items-center gap-1.5 text-xs text-ink-500 dark:text-paper-400 mt-1">
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">{p.city}</span>
                      </div>

                      <p className="text-xs text-ink-700 dark:text-paper-300 mt-2.5 leading-relaxed line-clamp-3">
                        {p.summary}
                      </p>

                      {matchMode && reasons.length > 0 && (
                        <div className="mt-3 p-2.5 rounded-lg bg-signal-500/10 border border-signal-500/20 text-[11px] text-ink-800 dark:text-paper-200">
                          <div className="font-mono font-bold text-signal-600 dark:text-signal-400 mb-0.5">
                            Match Score: {Math.min(100, score)}%
                          </div>
                          <div>{reasons.slice(0, 2).join(' · ')}</div>
                        </div>
                      )}

                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-ink-500 dark:text-paper-400">
                        <span>Stipend: <strong className="text-ink-800 dark:text-paper-200">{p.stipend}</strong></span>
                        <span>· {p.accommodation ? 'Accomm: Yes' : 'No Accomm'}</span>
                        {avgRating && (
                          <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400">
                            · <Star className="w-3 h-3 fill-current" /> {avgRating} ({pReviews.length})
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-ink-900/10 dark:border-paper-100/10 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedPlacement(p)}
                        className="text-xs font-semibold text-signal-600 dark:text-signal-400 hover:underline"
                      >
                        Details & Reviews
                      </button>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleTrackPlacement(p)}
                          className="px-2.5 py-1.5 rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-[11px] font-semibold hover:border-signal-500"
                        >
                          Track
                        </button>
                        <a
                          href={p.officialUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-[11px] font-semibold"
                        >
                          Official Site
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================== TAB 2: PROFILE & TRACKER ==================== */}
        {tab === 'tracker' && (
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Student SIWES Profile */}
            <form
              onSubmit={handleSaveProfile}
              className="lg:col-span-5 rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5 space-y-3.5"
            >
              <h2 className="text-base font-display font-bold text-ink-900 dark:text-paper-50">
                My SIWES Matching Profile
              </h2>
              <p className="text-xs text-ink-500">
                Used by "Match me", application alerts, and the AI letter generator.
              </p>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                    Discipline
                  </label>
                  <select
                    value={siwesProfile.discipline}
                    onChange={(e) => setSiwesProfile({ ...siwesProfile, discipline: e.target.value })}
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  >
                    {ENGINEERING_DISCIPLINES.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                    Level
                  </label>
                  <select
                    value={siwesProfile.level}
                    onChange={(e) =>
                      setSiwesProfile({
                        ...siwesProfile,
                        level: e.target.value as SiwesStudentProfile['level'],
                      })
                    }
                    className="w-full px-2.5 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  >
                    {ENGINEERING_LEVELS.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                  Preferred States (select up to 3)
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-2 rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950">
                  {['Lagos', 'FCT Abuja', 'Rivers', 'Ogun', 'Oyo', 'Kaduna', 'Kano', 'Anambra', 'Delta', 'Enugu', 'Ondo', 'Kwara'].map(
                    (st) => {
                      const active = siwesProfile.preferredStates.includes(st);
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            const next = active
                              ? siwesProfile.preferredStates.filter((x) => x !== st)
                              : [...siwesProfile.preferredStates, st].slice(-3);
                            setSiwesProfile({ ...siwesProfile, preferredStates: next });
                          }}
                          className={`px-2 py-1 rounded text-[11px] font-medium ${
                            active
                              ? 'bg-signal-500 text-white'
                              : 'bg-white dark:bg-ink-900 border border-ink-900/10 dark:border-paper-100/10'
                          }`}
                        >
                          {st}
                        </button>
                      );
                    }
                  )}
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                  Technical Skills (comma separated)
                </label>
                <input
                  type="text"
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                  Availability Window
                </label>
                <input
                  type="text"
                  value={siwesProfile.availability}
                  onChange={(e) => setSiwesProfile({ ...siwesProfile, availability: e.target.value })}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                />
              </div>

              <div className="flex flex-col gap-2 text-xs">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={siwesProfile.willingToRelocate}
                    onChange={(e) =>
                      setSiwesProfile({ ...siwesProfile, willingToRelocate: e.target.checked })
                    }
                    className="accent-signal-500"
                  />
                  Willing to relocate to another state for strong training
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={siwesProfile.alertsEnabled ?? true}
                    onChange={(e) =>
                      setSiwesProfile({ ...siwesProfile, alertsEnabled: e.target.checked })
                    }
                    className="accent-signal-500"
                  />
                  Show placement alerts for my discipline & state
                </label>
              </div>

              {/* Private CV Upload */}
              <div className="pt-2 border-t border-ink-900/10 dark:border-paper-100/10">
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1.5">
                  Private CV File (PDF / DOCX, max 5MB)
                </label>
                <label className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border border-dashed border-ink-900/20 dark:border-paper-100/20 cursor-pointer hover:border-signal-500 text-xs">
                  <span className="inline-flex items-center gap-2 truncate">
                    <FileUp className="w-4 h-4 text-signal-500 shrink-0" />
                    <span className="truncate">
                      {uploadingCv
                        ? 'Uploading CV...'
                        : siwesProfile.cvFileName || 'Upload your CV'}
                    </span>
                  </span>
                  <input
                    type="file"
                    accept=".pdf,.docx"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) handleUploadCv(f);
                    }}
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full py-2.5 rounded-xl bg-signal-500 text-white text-xs font-semibold hover:bg-signal-600 disabled:opacity-50"
              >
                {savingProfile ? 'Saving...' : 'Save SIWES Profile'}
              </button>
            </form>

            {/* Application Tracker */}
            <div className="lg:col-span-7 space-y-4">
              <form
                onSubmit={handleAddManualApplication}
                className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5"
              >
                <h2 className="text-base font-display font-bold text-ink-900 dark:text-paper-50 mb-3">
                  Application Tracker
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    required
                    type="text"
                    value={newAppCompany}
                    onChange={(e) => setNewAppCompany(e.target.value)}
                    placeholder="Company name"
                    className="sm:col-span-2 px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  />
                  <select
                    value={newAppState}
                    onChange={(e) => setNewAppState(e.target.value)}
                    className="px-2.5 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  >
                    {NIGERIAN_STATES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <input
                    type="date"
                    value={newAppReminder}
                    onChange={(e) => setNewAppReminder(e.target.value)}
                    title="Follow-up reminder date"
                    className="px-2.5 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 mt-2.5">
                  <input
                    type="text"
                    value={newAppRole}
                    onChange={(e) => setNewAppRole(e.target.value)}
                    placeholder="Role / Department"
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold"
                  >
                    Add
                  </button>
                </div>
              </form>

              <div className="space-y-2.5">
                {applications.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 text-xs text-ink-500">
                    No tracked applications yet. Tap "Track" on any company in the Directory or add one above.
                  </div>
                ) : (
                  applications.map((app) => (
                    <div
                      key={app.id}
                      className="rounded-xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <h3 className="text-sm font-bold text-ink-900 dark:text-paper-50">
                          {app.companyName}
                        </h3>
                        <p className="text-xs text-ink-500">
                          {app.role} · {app.state}
                          {app.reminderDate ? ` · Follow up: ${app.reminderDate}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        <select
                          value={app.status}
                          onChange={async (e) => {
                            const status = e.target.value as SiwesAppStatus;
                            await updateDoc(doc(db, 'siwesApplications', app.id), {
                              status,
                              updatedAt: new Date().toISOString(),
                            });
                          }}
                          className="px-2.5 py-1.5 text-xs font-semibold rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                        >
                          {APP_STATUSES.map((st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => deleteDoc(doc(db, 'siwesApplications', app.id))}
                          className="p-1.5 text-ink-400 hover:text-red-500"
                          title="Remove from tracker"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 3: APPLICATION TOOLKIT ==================== */}
        {tab === 'toolkit' && (
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* AI Letter & Templates */}
            <div className="lg:col-span-7 space-y-5">
              <div className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-base font-display font-bold text-ink-900 dark:text-paper-50">
                      AI SIWES Application Letter Generator
                    </h2>
                    <p className="text-xs text-ink-500">
                      Tailored to your department, university, and target company.
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={letterCompany}
                    onChange={(e) => setLetterCompany(e.target.value)}
                    placeholder="Target company name (e.g. Julius Berger Nigeria)"
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  />
                  <button
                    type="button"
                    disabled={generatingLetter}
                    onClick={handleGenerateLetter}
                    className="px-4 py-2 rounded-lg bg-signal-500 text-white text-xs font-semibold hover:bg-signal-600 inline-flex items-center gap-1.5"
                  >
                    {generatingLetter ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                    Draft letter
                  </button>
                </div>

                {generatedLetter && (
                  <div className="mt-4">
                    <textarea
                      rows={10}
                      value={generatedLetter}
                      onChange={(e) => setGeneratedLetter(e.target.value)}
                      className="w-full p-3.5 rounded-xl border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950 text-xs sm:text-sm leading-relaxed font-sans"
                    />
                    <div className="flex justify-end gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() => copyText(generatedLetter, 'Application letter')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-xs font-semibold"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Copy
                      </button>
                      <button
                        type="button"
                        onClick={() => window.print()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        Print / PDF
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Email & WhatsApp Templates */}
              <div className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5 space-y-4">
                <h2 className="text-base font-display font-bold text-ink-900 dark:text-paper-50">
                  Ready-to-Send Email & WhatsApp Templates
                </h2>
                <div>
                  <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                    <span>Email Outreach Template</span>
                    <button
                      type="button"
                      onClick={() => copyText(emailTemplate, 'Email template')}
                      className="text-signal-600 dark:text-signal-400 inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                  </div>
                  <pre className="p-3 rounded-xl bg-paper-50 dark:bg-ink-950 border border-ink-900/10 dark:border-paper-100/10 text-xs whitespace-pre-wrap font-sans text-ink-700 dark:text-paper-300">
                    {emailTemplate}
                  </pre>
                </div>

                <div>
                  <div className="flex items-center justify-between text-xs font-semibold mb-1.5">
                    <span>WhatsApp / Engineer Referral Message</span>
                    <button
                      type="button"
                      onClick={() => copyText(whatsappTemplate, 'WhatsApp template')}
                      className="text-signal-600 dark:text-signal-400 inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" /> Copy
                    </button>
                  </div>
                  <pre className="p-3 rounded-xl bg-paper-50 dark:bg-ink-950 border border-ink-900/10 dark:border-paper-100/10 text-xs whitespace-pre-wrap font-sans text-ink-700 dark:text-paper-300">
                    {whatsappTemplate}
                  </pre>
                </div>
              </div>
            </div>

            {/* Right Column: AI Mock Interview + Document Checklist */}
            <div className="lg:col-span-5 space-y-5">
              {/* Mock Interview Prep */}
              <div className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5">
                <h2 className="text-base font-display font-bold text-ink-900 dark:text-paper-50">
                  SIWES Mock Interview Prep
                </h2>
                <p className="text-xs text-ink-500 mt-0.5">
                  Practise technical & HSE questions with a simulated Nigerian senior engineer.
                </p>

                <div className="flex gap-2 mt-3">
                  <input
                    type="text"
                    value={interviewCompany}
                    onChange={(e) => setInterviewCompany(e.target.value)}
                    placeholder="Company name"
                    className="flex-1 px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  />
                  <button
                    type="button"
                    disabled={interviewBusy}
                    onClick={() => handleInterviewTurn()}
                    className="px-3.5 py-2 rounded-lg bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold"
                  >
                    Start mock
                  </button>
                </div>

                {interviewMsgs.length > 0 && (
                  <div className="mt-3 space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {interviewMsgs.map((m, i) => (
                      <div
                        key={i}
                        className={`p-3 rounded-xl text-xs whitespace-pre-wrap leading-relaxed ${
                          m.role === 'student'
                            ? 'bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 ml-6'
                            : 'bg-paper-50 dark:bg-ink-950 border border-ink-900/10 dark:border-paper-100/10 mr-4'
                        }`}
                      >
                        {m.text}
                      </div>
                    ))}
                  </div>
                )}

                {interviewMsgs.length > 0 && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (interviewAnswer.trim()) handleInterviewTurn(interviewAnswer.trim());
                    }}
                    className="flex gap-2 mt-3"
                  >
                    <input
                      type="text"
                      value={interviewAnswer}
                      onChange={(e) => setInterviewAnswer(e.target.value)}
                      placeholder="Type your interview answer..."
                      className="flex-1 px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                    />
                    <button
                      type="submit"
                      disabled={interviewBusy || !interviewAnswer.trim()}
                      className="px-3 py-2 rounded-lg bg-signal-500 text-white text-xs font-semibold disabled:opacity-40"
                    >
                      <Send className="w-3.5 h-3.5" />
                    </button>
                  </form>
                )}
              </div>

              {/* ITF Document Checklist */}
              <div className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5">
                <div className="flex items-center gap-2 text-sm font-display font-bold text-ink-900 dark:text-paper-50 mb-3">
                  <ClipboardCheck className="w-4 h-4 text-signal-500" />
                  <span>SIWES Document Checklist</span>
                </div>
                <div className="space-y-2">
                  {ITF_CHECKLIST.map((item) => {
                    const checked = Boolean(docChecklist[item]);
                    return (
                      <label
                        key={item}
                        className="flex items-start gap-2.5 text-xs text-ink-700 dark:text-paper-200 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = { ...docChecklist, [item]: !checked };
                            setDocChecklist(next);
                            localStorage.setItem(LOCAL_CHECKLIST_KEY, JSON.stringify(next));
                          }}
                          className="mt-0.5 accent-signal-500"
                        />
                        <span className={checked ? 'line-through text-ink-400' : ''}>{item}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 4: LOGBOOK ASSISTANT ==================== */}
        {tab === 'logbook' && (
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={handleSaveLogEntry}
              className="lg:col-span-5 rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5 space-y-3.5"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-display font-bold text-ink-900 dark:text-paper-50">
                  Daily / Weekly Logbook Writer
                </h2>
                {!todayLogged && (
                  <span className="text-[11px] font-mono text-amber-600 dark:text-amber-400">
                    Not logged today
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                    Date
                  </label>
                  <input
                    type="date"
                    value={logDate}
                    onChange={(e) => setLogDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                    SIWES Week #
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={30}
                    value={logWeek}
                    onChange={(e) => setLogWeek(Number(e.target.value))}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                  Unit / Workshop / Site Section
                </label>
                <input
                  type="text"
                  value={logDept}
                  onChange={(e) => setLogDept(e.target.value)}
                  className="w-full px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                />
              </div>

              <div>
                <label className="block text-[11px] font-mono uppercase text-ink-500 mb-1">
                  Rough Notes of What You Did Today
                </label>
                <textarea
                  required
                  rows={4}
                  value={logRaw}
                  onChange={(e) => setLogRaw(e.target.value)}
                  placeholder="e.g. Helped Engr. Tunde check 33kV breaker oil dielectric strength, recorded transformer winding temperature, wore insulated gloves..."
                  className="w-full px-3 py-2 text-xs sm:text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                />
              </div>

              <button
                type="button"
                disabled={polishingLog}
                onClick={handlePolishLogbook}
                className="w-full py-2 rounded-lg border border-signal-500 text-signal-600 dark:text-signal-400 text-xs font-semibold hover:bg-signal-500/10 inline-flex items-center justify-center gap-1.5"
              >
                {polishingLog ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                Polish into technical ITF logbook entry
              </button>

              {logPolished && (
                <div>
                  <label className="block text-[11px] font-mono uppercase text-emerald-600 dark:text-emerald-400 mb-1">
                    Polished Logbook Entry (Editable)
                  </label>
                  <textarea
                    rows={6}
                    value={logPolished}
                    onChange={(e) => setLogPolished(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-lg border border-emerald-500/30 bg-emerald-500/5"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={savingLog}
                className="w-full py-2.5 rounded-xl bg-signal-500 text-white text-xs font-semibold hover:bg-signal-600 disabled:opacity-50"
              >
                {savingLog ? 'Saving...' : 'Save to My Logbook'}
              </button>
            </form>

            {/* Saved Logbook Timeline + Print/PDF */}
            <div className="lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-mono uppercase tracking-wider text-ink-500">
                  Saved Entries ({logEntries.length})
                </h2>
                {logEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    Print / Export PDF
                  </button>
                )}
              </div>

              {logEntries.length === 0 ? (
                <div className="p-8 text-center rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 text-xs text-ink-500">
                  No logbook entries yet. Jot down your daily site work on the left and let Engi format it neatly for supervisor sign-off.
                </div>
              ) : (
                logEntries.map((entry) => (
                  <article
                    key={entry.id}
                    className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5"
                  >
                    <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-ink-900/10 dark:border-paper-100/10">
                      <div className="text-xs font-mono text-signal-600 dark:text-signal-400 font-bold">
                        Week {entry.weekNumber} · {entry.entryDate} · {entry.department}
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteDoc(doc(db, 'logbookEntries', entry.id))}
                        className="text-ink-400 hover:text-red-500"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="text-xs sm:text-sm whitespace-pre-wrap text-ink-800 dark:text-paper-200 leading-relaxed">
                      {entry.polishedEntry || entry.rawActivity}
                    </div>
                  </article>
                ))
              )}
            </div>
          </div>
        )}

        {/* ==================== TAB 5: OFFICIAL ITF GUIDE ==================== */}
        {tab === 'guide' && (
          <div className="mt-5 grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-6 space-y-5">
              <h2 className="text-xl font-display font-bold text-ink-900 dark:text-paper-50">
                Official SIWES Process in Nigerian Engineering Faculties
              </h2>
              <div className="space-y-4 text-sm text-ink-700 dark:text-paper-200 leading-relaxed">
                <div>
                  <h3 className="font-bold text-ink-900 dark:text-paper-50">1. Before Resumption (3–4 Months Ahead)</h3>
                  <p className="mt-1 text-xs sm:text-sm">
                    Collect your departmental SIWES Introduction Letter early. Apply directly via company portals or submit letters in person at HR desks in Lagos, Abuja, Port Harcourt, Ogun, or your preferred industrial hub.
                  </p>
                </div>
                <div>
                  <h3 className="font-bold text-ink-900 dark:text-paper-50">2. First Week on Site (SPE 1 & ITF Area Office)</h3>
                  <p className="mt-1 text-xs sm:text-sm">
                    Once you resume, have your industry-based supervisor stamp your Acceptance Letter and complete your SPE 1 (Commencement) form. Submit it to the nearest Industrial Training Fund (ITF) Area Office in the state where you are interning.
                  </p>
                </div>
                <div>
                  <h3 className="font-bold text-ink-900 dark:text-paper-50">3. Weekly Logbook & Supervisor Sign-Off</h3>
                  <p className="mt-1 text-xs sm:text-sm">
                    Record daily engineering activities, schematics, measurements, and safety precautions in your ITF Logbook every day — never wait until week 20. Have your industry supervisor sign weekly and keep your logbook ready for institutional and ITF visitation officers.
                  </p>
                </div>
                <div>
                  <h3 className="font-bold text-ink-900 dark:text-paper-50">4. End-of-Programme (Form 8 & Technical Report)</h3>
                  <p className="mt-1 text-xs sm:text-sm">
                    Ensure both your employer and the ITF Area Office stamp your Form 8 and Logbook before leaving your placement. Return to campus with your bound technical report for departmental defence.
                  </p>
                </div>
              </div>
            </div>

            <aside className="rounded-2xl border border-ink-900/10 dark:border-paper-100/10 bg-white dark:bg-ink-900 p-5 space-y-4">
              <h3 className="text-sm font-display font-bold text-ink-900 dark:text-paper-50">
                Official Reference Portals
              </h3>
              <div className="space-y-2.5 text-xs">
                <a
                  href="https://www.itf.gov.ng"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between p-3 rounded-xl border border-ink-900/10 dark:border-paper-100/10 hover:border-signal-500"
                >
                  <span className="font-semibold">Industrial Training Fund (ITF)</span>
                  <ExternalLink className="w-3.5 h-3.5 text-signal-500" />
                </a>
                <a
                  href="https://www.coren.gov.ng"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between p-3 rounded-xl border border-ink-900/10 dark:border-paper-100/10 hover:border-signal-500"
                >
                  <span className="font-semibold">COREN Nigeria</span>
                  <ExternalLink className="w-3.5 h-3.5 text-signal-500" />
                </a>
                <a
                  href="https://www.nse.org.ng"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between p-3 rounded-xl border border-ink-900/10 dark:border-paper-100/10 hover:border-signal-500"
                >
                  <span className="font-semibold">Nigerian Society of Engineers</span>
                  <ExternalLink className="w-3.5 h-3.5 text-signal-500" />
                </a>
              </div>
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-ink-800 dark:text-paper-200">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 mb-1" />
                Need advice from students who just finished SIWES? Ask inside the{' '}
                <Link to="/community" className="font-bold text-signal-600 dark:text-signal-400 hover:underline">
                  NIGINE Community
                </Link>
                .
              </div>
            </aside>
          </div>
        )}
      </div>

      {/* Placement Detail & Reviews Modal */}
      {selectedPlacement && (
        <div className="fixed inset-0 z-50 bg-ink-950/75 backdrop-blur-sm overflow-y-auto p-4 flex items-start justify-center">
          <div className="w-full max-w-2xl my-8 rounded-2xl bg-white dark:bg-ink-900 border border-ink-900/15 dark:border-paper-100/15 p-5 sm:p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-mono text-signal-600 dark:text-signal-400">
                  {selectedPlacement.industry} · {selectedPlacement.state}
                </div>
                <h2 className="text-xl font-display font-bold text-ink-900 dark:text-paper-50 mt-0.5">
                  {selectedPlacement.companyName}
                </h2>
                <p className="text-xs text-ink-500 mt-0.5">{selectedPlacement.city}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPlacement(null)}
                className="px-3 py-1 rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-xs font-semibold"
              >
                Close
              </button>
            </div>

            <p className="text-sm text-ink-700 dark:text-paper-200 mt-4 leading-relaxed">
              {selectedPlacement.summary}
            </p>

            <div className="mt-4 p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs text-ink-800 dark:text-paper-200">
              <strong>Verify before applying:</strong> {selectedPlacement.applicationWindow || 'Confirm current intake dates directly via official website or HR.'}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <a
                href={selectedPlacement.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-signal-500 text-white text-xs font-semibold"
              >
                Visit Official Site
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              <button
                type="button"
                onClick={() => handleTrackPlacement(selectedPlacement)}
                className="px-4 py-2 rounded-lg bg-ink-900 dark:bg-paper-100 text-paper-50 dark:text-ink-950 text-xs font-semibold"
              >
                Save to Tracker
              </button>
              <button
                type="button"
                onClick={() => shareSiwesToCommunity(selectedPlacement.companyName)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-ink-900/15 dark:border-paper-100/15 text-xs font-semibold"
              >
                <Share2 className="w-3.5 h-3.5" />
                Ask Community
              </button>
            </div>

            {/* Student Reviews */}
            <div className="mt-6 pt-5 border-t border-ink-900/10 dark:border-paper-100/10">
              <h3 className="text-sm font-display font-bold text-ink-900 dark:text-paper-50 mb-3 flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-signal-500" />
                Student SIWES Reviews ({reviews.filter((r) => r.placementId === selectedPlacement.id).length})
              </h3>

              <div className="space-y-2.5 max-h-48 overflow-y-auto mb-4">
                {reviews.filter((r) => r.placementId === selectedPlacement.id).length === 0 ? (
                  <p className="text-xs text-ink-500">
                    No student reviews here yet. Did you do SIWES at {selectedPlacement.companyName}? Share an honest rating below.
                  </p>
                ) : (
                  reviews
                    .filter((r) => r.placementId === selectedPlacement.id)
                    .map((r) => (
                      <div
                        key={r.id}
                        className="p-3 rounded-xl bg-paper-50 dark:bg-ink-950 border border-ink-900/10 dark:border-paper-100/10 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <strong>
                            {r.authorName} · {r.authorUniversity} ({r.year})
                          </strong>
                          <span className="font-mono text-amber-600 dark:text-amber-400">
                            Sup {r.supervision}/5 · Learn {r.learning}/5 · Safe {r.safety}/5
                          </span>
                        </div>
                        <p className="mt-1.5 text-ink-700 dark:text-paper-300">{r.comment}</p>
                      </div>
                    ))
                )}
              </div>

              <form onSubmit={handleSubmitReview} className="space-y-2.5 pt-3 border-t border-ink-900/10 dark:border-paper-100/10">
                <div className="text-xs font-semibold">Leave a SIWES review</div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
                  {[
                    { label: 'Supervision', val: revSupervision, set: setRevSupervision },
                    { label: 'Learning', val: revLearning, set: setRevLearning },
                    { label: 'Stipend', val: revStipend, set: setRevStipend },
                    { label: 'Safety', val: revSafety, set: setRevSafety },
                  ].map((metric) => (
                    <label key={metric.label} className="block">
                      <span className="text-ink-500 block">{metric.label}</span>
                      <select
                        value={metric.val}
                        onChange={(e) => metric.set(Number(e.target.value))}
                        className="w-full mt-0.5 px-2 py-1 rounded border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                      >
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>
                            {n} / 5
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                  <label className="block">
                    <span className="text-ink-500 block">Year</span>
                    <input
                      type="text"
                      value={revYear}
                      onChange={(e) => setRevYear(e.target.value)}
                      className="w-full mt-0.5 px-2 py-1 rounded border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                    />
                  </label>
                </div>
                <textarea
                  rows={2}
                  value={revComment}
                  onChange={(e) => setRevComment(e.target.value)}
                  placeholder="Share honest feedback on technical exposure, supervision, stipend, or safety..."
                  className="w-full px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
                />
                <button
                  type="submit"
                  disabled={submittingReview}
                  className="px-4 py-2 rounded-lg bg-signal-500 text-white text-xs font-semibold hover:bg-signal-600 disabled:opacity-50"
                >
                  {submittingReview ? 'Submitting...' : 'Post Review'}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Submit a SIWES Placement Modal */}
      {showSubmitModal && (
        <div className="fixed inset-0 z-50 bg-ink-950/75 backdrop-blur-sm overflow-y-auto p-4 flex items-start justify-center">
          <form
            onSubmit={handleSubmitPlacement}
            className="w-full max-w-lg my-8 rounded-2xl bg-white dark:bg-ink-900 border border-ink-900/15 dark:border-paper-100/15 p-6 shadow-2xl space-y-3.5"
          >
            <h3 className="text-lg font-display font-bold text-ink-900 dark:text-paper-50">
              Add a place that took you for SIWES
            </h3>
            <p className="text-xs text-ink-500">
              Submissions go through quick admin approval before showing up in the public directory.
            </p>
            <input
              required
              type="text"
              value={subCompany}
              onChange={(e) => setSubCompany(e.target.value)}
              placeholder="Organization / Company Name"
              className="w-full px-3 py-2 text-sm rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
            />
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={subState}
                onChange={(e) => setSubState(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
              >
                {NIGERIAN_STATES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
              <input
                required
                type="text"
                value={subCity}
                onChange={(e) => setSubCity(e.target.value)}
                placeholder="City / Industrial Estate"
                className="px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
              />
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <select
                value={subDiscipline}
                onChange={(e) => setSubDiscipline(e.target.value)}
                className="px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
              >
                {ENGINEERING_DISCIPLINES.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
              <select
                value={subStipend}
                onChange={(e) => setSubStipend(e.target.value as 'Paid' | 'Unpaid' | 'Varies')}
                className="px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
              >
                <option value="Paid">Paid</option>
                <option value="Unpaid">Unpaid</option>
                <option value="Varies">Varies</option>
              </select>
            </div>
            <input
              type="text"
              value={subIndustry}
              onChange={(e) => setSubIndustry(e.target.value)}
              placeholder="Industry (e.g. Power, Construction, Telecoms)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
            />
            <input
              type="url"
              value={subUrl}
              onChange={(e) => setSubUrl(e.target.value)}
              placeholder="Official website URL (https://...)"
              className="w-full px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
            />
            <textarea
              required
              rows={3}
              value={subSummary}
              onChange={(e) => setSubSummary(e.target.value)}
              placeholder="What engineering work did interns do there?"
              className="w-full px-3 py-2 text-xs rounded-lg border border-ink-900/15 dark:border-paper-100/15 bg-paper-50 dark:bg-ink-950"
            />
            <label className="inline-flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={subAccomm}
                onChange={(e) => setSubAccomm(e.target.checked)}
                className="accent-signal-500"
              />
              Accommodation was provided
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowSubmitModal(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-ink-900/15 dark:border-paper-100/15"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submittingPlacement}
                className="px-5 py-2 text-xs font-semibold rounded-lg bg-signal-500 text-white hover:bg-signal-600 disabled:opacity-50"
              >
                {submittingPlacement ? 'Submitting...' : 'Submit for approval'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
