import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BadgeCheck,
  BookOpen,
  Briefcase,
  Check,
  Clock,
  Edit3,
  FileText,
  Flag,
  ImagePlus,
  LifeBuoy,
  Mail,
  Plus,
  Search,
  Send,
  Shield,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  increment,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  CbtSet,
  CmsContent,
  CmsContentType,
  EngineeringCourse,
  HelpTicket,
  HelpTicketReply,
  HelpTicketStatus,
  ModerationReport,
  SiwesPlacement,
  StudentProfile,
  VerificationRequest,
} from '../types';
import { compressImageFile, uploadImageToStorage, useResolvedMediaUrl } from '../lib/imageUtils';
import { formatFullDate, formatRelativeTime, slugify } from '../lib/moderation';
import { Breadcrumbs } from '../components/ui/Breadcrumbs';
import { ENGINEERING_DISCIPLINES, ENGINEERING_LEVELS } from '../data/universities';

interface ContactInquiry {
  id: string;
  name: string;
  email: string;
  university?: string;
  subject: string;
  message: string;
  status: string;
  createdAt: string;
}

function ResolvedStudentIdLink({ url }: { url: string }) {
  const resolved = useResolvedMediaUrl(url);
  if (!resolved) {
    return <span className="text-xs text-slate-400">Loading ID photo...</span>;
  }
  return (
    <a
      href={resolved}
      target="_blank"
      rel="noreferrer"
      className="inline-block text-xs font-semibold text-[#E85D04] hover:underline"
    >
      Inspect uploaded Student ID photo →
    </a>
  );
}

const EMPTY_FORM: Partial<CmsContent> = {
  type: 'blog',
  title: '',
  slug: '',
  summary: '',
  body: '',
  coverImage: '',
  category: '',
  university: '',
  discipline: '',
  level: '',
  eventDate: '',
  eventLocation: '',
  resourceUrl: '',
  authorName: 'NIGINE Editorial',
  status: 'draft',
  publishAt: '',
};

export function AdminPage() {
  const { firebaseUser, profile: myProfile, isAdmin, loading } = useAuth();
  const { toast } = useToast();
  const [tab, setTab] = useState<'cms' | 'tickets' | 'siwes' | 'cbt' | 'courses' | 'moderation' | 'verifications'>('cms');

  const [cmsList, setCmsList] = useState<CmsContent[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [verifications, setVerifications] = useState<VerificationRequest[]>([]);
  const [siwesList, setSiwesList] = useState<SiwesPlacement[]>([]);
  const [cbtList, setCbtList] = useState<CbtSet[]>([]);
  const [courseList, setCourseList] = useState<EngineeringCourse[]>([]);
  const [helpTickets, setHelpTickets] = useState<HelpTicket[]>([]);
  const [contactMessages, setContactMessages] = useState<ContactInquiry[]>([]);

  // Help Desk inbox state
  const [ticketFilter, setTicketFilter] = useState<'all' | HelpTicketStatus>('all');
  const [ticketSearch, setTicketSearch] = useState('');
  const [selectedTicketId, setSelectedTicketId] = useState<string | null>(null);
  const [ticketReplies, setTicketReplies] = useState<HelpTicketReply[]>([]);
  const [adminReplyText, setAdminReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);

  // Course quick-add state
  const [courseCode, setCourseCode] = useState('');
  const [courseTitle, setCourseTitle] = useState('');
  const [courseDisc, setCourseDisc] = useState<string>(ENGINEERING_DISCIPLINES[0]);
  const [courseLevel, setCourseLevel] = useState<EngineeringCourse['level']>('200L');
  const [courseTopics, setCourseTopics] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<CmsContent>>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  // Direct Green Badge Grant/Revoke by @username
  const [badgeLookupHandle, setBadgeLookupHandle] = useState('');
  const [badgeLookupResult, setBadgeLookupResult] = useState<StudentProfile | null>(null);
  const [badgeLookupStatus, setBadgeLookupStatus] = useState('');
  const [badgeBusy, setBadgeBusy] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    const unsubCms = onSnapshot(collection(db, 'cms_content'), (snap) => {
      const docs = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<CmsContent, 'id'>) }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setCmsList(docs);
    });
    const unsubRep = onSnapshot(collection(db, 'reports'), (snap) => {
      const docs = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<ModerationReport, 'id'>) }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setReports(docs);
    });
    const unsubVer = onSnapshot(collection(db, 'verification_requests'), (snap) => {
      const docs = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<VerificationRequest, 'id'>) }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setVerifications(docs);
    });
    const unsubSiwes = onSnapshot(collection(db, 'siwesPlacements'), (snap) => {
      setSiwesList(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<SiwesPlacement, 'id'>) }))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      );
    });
    const unsubCbt = onSnapshot(collection(db, 'cbtSets'), (snap) => {
      setCbtList(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CbtSet, 'id'>) }))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      );
    });
    const unsubCourses = onSnapshot(collection(db, 'courses'), (snap) => {
      setCourseList(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<EngineeringCourse, 'id'>) }))
          .sort((a, b) => a.code.localeCompare(b.code))
      );
    });
    const unsubTickets = onSnapshot(collection(db, 'helpTickets'), (snap) => {
      const docs = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<HelpTicket, 'id'>) }))
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      setHelpTickets(docs);
      setSelectedTicketId((prev) => (prev && docs.some((t) => t.id === prev) ? prev : docs[0]?.id || null));
    });
    const unsubContacts = onSnapshot(collection(db, 'contact_messages'), (snap) => {
      setContactMessages(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<ContactInquiry, 'id'>) }))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      );
    });
    return () => {
      unsubCms();
      unsubRep();
      unsubVer();
      unsubSiwes();
      unsubCbt();
      unsubCourses();
      unsubTickets();
      unsubContacts();
    };
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin || !selectedTicketId) {
      setTicketReplies([]);
      return;
    }
    const unsub = onSnapshot(collection(db, 'helpTickets', selectedTicketId, 'replies'), (snap) => {
      setTicketReplies(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<HelpTicketReply, 'id'>) }))
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      );
    });
    return unsub;
  }, [isAdmin, selectedTicketId]);

  if (loading) {
    return <div className="max-w-5xl mx-auto p-12 text-center text-sm text-slate-500">Checking permissions...</div>;
  }

  if (!firebaseUser || !isAdmin) {
    return (
      <div className="max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <Shield className="w-10 h-10 text-[#E85D04] mx-auto" />
        <h1 className="font-display font-bold text-2xl text-slate-950 dark:text-white">
          Admin Access Required
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          This area is restricted to accounts with the <code className="font-mono">role: "admin"</code> permission in Firestore.
        </p>
        <Link to="/" className="inline-block rounded-lg bg-[#E85D04] px-5 py-2.5 text-xs font-semibold text-white">
          Return Home
        </Link>
      </div>
    );
  }

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const compressed = await compressImageFile(file, 1400, 0.82);
      const url = await uploadImageToStorage(`cms/cover_${Date.now()}.jpg`, compressed);
      setForm((prev) => ({ ...prev, coverImage: url }));
      toast('Cover image uploaded.', 'success');
    } catch {
      toast('Image upload failed.', 'error');
    } finally {
      setUploadingCover(false);
    }
  };

  const insertFormat = (snippet: string) => {
    setForm((prev) => ({ ...prev, body: `${prev.body || ''}${prev.body ? '\n\n' : ''}${snippet}` }));
  };

  const handleSaveCms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title?.trim() || !form.summary?.trim()) {
      toast('Title and summary are required.', 'error');
      return;
    }
    setSaving(true);
    try {
      const now = new Date().toISOString();
      const id = editingId || `cms_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const computedSlug = slugify(form.slug || form.title) || id;

      const payload: Record<string, unknown> = {
        type: form.type || 'blog',
        title: form.title.trim(),
        slug: computedSlug,
        summary: form.summary.trim(),
        body: (form.body || '').trim(),
        coverImage: form.coverImage || '',
        category: (form.category || '').trim(),
        university: (form.university || '').trim(),
        discipline: (form.discipline || '').trim(),
        level: (form.level || '').trim(),
        eventDate: form.eventDate || '',
        eventLocation: (form.eventLocation || '').trim(),
        resourceUrl: (form.resourceUrl || '').trim(),
        authorName: (form.authorName || 'NIGINE Editorial').trim(),
        status: form.status || 'draft',
        publishAt: form.publishAt || '',
        createdAt: editingId
          ? cmsList.find((c) => c.id === editingId)?.createdAt || now
          : now,
        updatedAt: now,
      };

      await setDoc(doc(db, 'cms_content', id), payload);
      setEditingId(null);
      setForm(EMPTY_FORM);
      toast(editingId ? 'Content updated.' : 'Content saved to CMS.', 'success');
    } catch {
      toast('Failed to save CMS entry.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleResolveReport = async (rep: ModerationReport, hidePost: boolean) => {
    try {
      if (hidePost && rep.targetType === 'post') {
        await updateDoc(doc(db, 'posts', rep.targetId), {
          visibility: 'hidden',
          updatedAt: new Date().toISOString(),
        }).catch(() => {});
      }
      await updateDoc(doc(db, 'reports', rep.id), {
        status: hidePost ? 'resolved' : 'dismissed',
      });
      toast(hidePost ? 'Post hidden and report resolved.' : 'Report dismissed.', 'success');
    } catch {
      toast('Could not update report.', 'error');
    }
  };

  const handleVerificationDecision = async (req: VerificationRequest, approved: boolean) => {
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'verification_requests', req.id), {
        status: approved ? 'approved' : 'rejected',
      });
      await updateDoc(doc(db, 'users', req.uid), {
        verificationStatus: approved ? 'approved' : 'rejected',
        updatedAt: now,
      });
      if (approved) {
        await updateDoc(doc(db, 'profiles', req.uid), {
          verifiedStudent: true,
          updatedAt: now,
        });
        await setDoc(doc(db, 'notifications', `ver_${req.uid}_${Date.now()}`), {
          recipientUid: req.uid,
          actorUid: firebaseUser.uid,
          actorName: 'NIGINE Admin',
          actorUsername: 'nigine_admin',
          type: 'verified',
          preview: 'Your Verified Student badge is now live on your profile.',
          read: false,
          createdAt: now,
        });
      }
      toast(approved ? `@${req.username} verified!` : 'Verification request rejected.', 'success');
    } catch {
      toast('Could not update verification status.', 'error');
    }
  };

  const handleDirectBadgeToggle = async (target: StudentProfile, nextVerified: boolean) => {
    if (!firebaseUser) return;
    setBadgeBusy(true);
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'profiles', target.uid), {
        verifiedStudent: nextVerified,
        updatedAt: now,
      });
      await setDoc(
        doc(db, 'users', target.uid),
        {
          verificationStatus: nextVerified ? 'approved' : 'none',
          updatedAt: now,
        },
        { merge: true }
      );
      if (nextVerified) {
        await setDoc(doc(db, 'notifications', `ver_${target.uid}_${Date.now()}`), {
          recipientUid: target.uid,
          actorUid: firebaseUser.uid,
          actorName: 'NIGINE Admin',
          actorUsername: 'nigine_admin',
          type: 'verified',
          preview: 'Your Verified Student badge is now live on your profile.',
          read: false,
          createdAt: now,
        });
      }
      setBadgeLookupResult((prev) =>
        prev && prev.uid === target.uid ? { ...prev, verifiedStudent: nextVerified } : prev
      );
      toast(
        nextVerified
          ? `Green badge granted to @${target.username}!`
          : `Green badge removed from @${target.username}.`,
        'success'
      );
    } catch {
      toast('Could not update green badge status.', 'error');
    } finally {
      setBadgeBusy(false);
    }
  };

  const handleLookupBadgeUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = badgeLookupHandle.trim().toLowerCase().replace(/^@/, '');
    setBadgeLookupStatus('');
    setBadgeLookupResult(null);
    if (!/^[a-z0-9_]{3,30}$/.test(clean)) {
      setBadgeLookupStatus('Enter a valid @username (3-30 letters, numbers, or underscores).');
      return;
    }
    setBadgeBusy(true);
    try {
      const claimSnap = await getDoc(doc(db, 'usernames', clean));
      if (!claimSnap.exists()) {
        setBadgeLookupStatus(`No student found with @${clean}.`);
        return;
      }
      const targetUid = claimSnap.data().uid as string;
      const profSnap = await getDoc(doc(db, 'profiles', targetUid));
      if (!profSnap.exists()) {
        setBadgeLookupStatus(`@${clean} has not finished profile onboarding yet.`);
        return;
      }
      setBadgeLookupResult(profSnap.data() as StudentProfile);
    } catch {
      setBadgeLookupStatus('Could not look up that username right now.');
    } finally {
      setBadgeBusy(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Breadcrumbs items={[{ label: 'Admin CMS & Moderation' }]} />
          <h1 className="font-display font-extrabold text-3xl text-slate-950 dark:text-white">
            NIGINE Admin Console
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Publish blog stories, events, resources, and announcements without touching code, review community reports, and approve verified students.
          </p>
        </div>
        <Link
          to="/status"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-signal-500 hover:text-signal-600 dark:hover:text-signal-400 transition-colors"
        >
          <Activity className="w-4 h-4 text-signal-600 dark:text-signal-400" />
          System Status
        </Link>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3 text-xs font-semibold">
        {[
          { id: 'cms', label: `Content CMS (${cmsList.length})`, icon: FileText },
          { id: 'tickets', label: `Help Desk (${helpTickets.filter((t) => t.status === 'open').length} open)`, icon: LifeBuoy },
          { id: 'siwes', label: `SIWES Approvals (${siwesList.filter((s) => s.status === 'pending').length})`, icon: Briefcase },
          { id: 'cbt', label: `CBT Bank (${cbtList.length})`, icon: Zap },
          { id: 'courses', label: `Courses (${courseList.length})`, icon: BookOpen },
          { id: 'moderation', label: `Reports (${reports.filter((r) => r.status === 'open').length})`, icon: Flag },
          { id: 'verifications', label: `Verifications (${verifications.filter((v) => v.status === 'pending').length})`, icon: BadgeCheck },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg transition-colors ${
                tab === t.id
                  ? 'bg-[#E85D04] text-white'
                  : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Icon className="w-4 h-4" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* TAB: HELP DESK ADMIN INBOX */}
      {tab === 'tickets' && (() => {
        const filteredTickets = helpTickets.filter((t) => {
          if (ticketFilter !== 'all' && t.status !== ticketFilter) return false;
          const q = ticketSearch.trim().toLowerCase();
          if (!q) return true;
          return `${t.ticketNumber} ${t.senderName} ${t.senderEmail} ${t.senderUsername || ''} ${t.subject} ${t.message} ${t.category}`
            .toLowerCase()
            .includes(q);
        });
        const activeTicket = helpTickets.find((t) => t.id === selectedTicketId) || null;

        const handleStatusChange = async (ticket: HelpTicket, nextStatus: HelpTicketStatus) => {
          try {
            await updateDoc(doc(db, 'helpTickets', ticket.id), {
              status: nextStatus,
              updatedAt: new Date().toISOString(),
            });
            toast(`Ticket #${ticket.ticketNumber} marked ${nextStatus.replace('_', ' ')}.`, 'success');
          } catch {
            toast('Could not update ticket status.', 'error');
          }
        };

        const handleAdminReply = async (e: React.FormEvent) => {
          e.preventDefault();
          if (!activeTicket || !firebaseUser) return;
          const clean = adminReplyText.trim();
          if (!clean) return;
          setSendingReply(true);
          const now = new Date().toISOString();
          const replyId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          try {
            await setDoc(doc(db, 'helpTickets', activeTicket.id, 'replies', replyId), {
              ticketId: activeTicket.id,
              authorUid: firebaseUser.uid,
              authorName: 'NIGINE Admin',
              authorRole: 'admin',
              message: clean,
              createdAt: now,
            });
            await updateDoc(doc(db, 'helpTickets', activeTicket.id), {
              status: activeTicket.status === 'open' ? 'in_progress' : activeTicket.status,
              lastReplyBy: 'admin',
              lastReplyAt: now,
              replyCount: increment(1),
              updatedAt: now,
            });
            await setDoc(doc(db, 'notifications', `tkt_${activeTicket.id}_${Date.now()}`), {
              recipientUid: activeTicket.senderUid,
              actorUid: firebaseUser.uid,
              actorName: 'NIGINE Admin',
              actorUsername: 'nigine_admin',
              type: 'ticket_reply',
              ticketId: activeTicket.id,
              preview: `#${activeTicket.ticketNumber}: ${clean.slice(0, 140)}`,
              read: false,
              createdAt: now,
            });
            setAdminReplyText('');
            toast('Reply sent and student notified.', 'success');
          } catch (err) {
            console.error('[AdminPage] ticket reply error:', err);
            toast('Could not send reply right now.', 'error');
          } finally {
            setSendingReply(false);
          }
        };

        return (
          <div className="space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2 text-xs font-semibold">
                {(['all', 'open', 'in_progress', 'resolved'] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setTicketFilter(st)}
                    className={`px-3 py-1.5 rounded-lg border transition-colors ${
                      ticketFilter === st
                        ? 'border-[#E85D04] bg-[#E85D04]/10 text-[#E85D04]'
                        : 'border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {st === 'all' ? 'All' : st === 'in_progress' ? 'In Progress' : st[0].toUpperCase() + st.slice(1)}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={ticketSearch}
                  onChange={(e) => setTicketSearch(e.target.value)}
                  placeholder="Search ticket #, student, email..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent pl-9 pr-3 py-2 text-xs"
                />
              </div>
            </div>

            {filteredTickets.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-10 text-center text-sm text-slate-500">
                No Help Desk tickets match the selected filter.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-5 space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
                  {filteredTickets.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setSelectedTicketId(t.id)}
                      className={`w-full text-left rounded-xl border p-4 space-y-1.5 transition-colors ${
                        activeTicket?.id === t.id
                          ? 'border-[#E85D04] bg-[#E85D04]/5 dark:bg-[#E85D04]/10'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono">
                        <span className="font-bold text-[#E85D04]">#{t.ticketNumber}</span>
                        <span
                          className={
                            t.status === 'resolved'
                              ? 'text-emerald-500 font-semibold'
                              : t.status === 'in_progress'
                                ? 'text-amber-500 font-semibold'
                                : 'text-rose-500 font-semibold'
                          }
                        >
                          {t.status.replace('_', ' ').toUpperCase()}
                        </span>
                      </div>
                      <p className="font-display font-bold text-sm text-slate-950 dark:text-white line-clamp-1">
                        {t.subject}
                      </p>
                      <p className="text-xs text-slate-500 truncate">
                        {t.senderName} ({t.senderEmail})
                      </p>
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-400">
                        <span>{t.category}</span>
                        <span>{formatRelativeTime(t.updatedAt)}</span>
                      </div>
                    </button>
                  ))}
                </div>

                {activeTicket && (
                  <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 sm:p-6 space-y-5 h-fit">
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                      <div className="space-y-1">
                        <p className="font-mono text-xs text-[#E85D04] font-bold">
                          #{activeTicket.ticketNumber} · {activeTicket.category}
                        </p>
                        <h2 className="font-display font-extrabold text-xl text-slate-950 dark:text-white">
                          {activeTicket.subject}
                        </h2>
                        <p className="text-xs text-slate-500">
                          From <strong>{activeTicket.senderName}</strong>
                          {activeTicket.senderUsername ? ` (@${activeTicket.senderUsername})` : ''} · {activeTicket.senderEmail}
                          {activeTicket.university ? ` · ${activeTicket.university}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2">
                        {(['open', 'in_progress', 'resolved'] as HelpTicketStatus[]).map((st) => (
                          <button
                            key={st}
                            type="button"
                            onClick={() => void handleStatusChange(activeTicket, st)}
                            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-semibold border transition-colors ${
                              activeTicket.status === st
                                ? 'bg-[#E85D04] border-[#E85D04] text-white'
                                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                            }`}
                          >
                            {st === 'in_progress' ? 'In Progress' : st[0].toUpperCase() + st.slice(1)}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="rounded-xl bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
                      <div className="flex items-center justify-between text-xs font-mono text-slate-500">
                        <span className="font-semibold text-slate-800 dark:text-slate-200">
                          Student Message
                        </span>
                        <span>{formatFullDate(activeTicket.createdAt)}</span>
                      </div>
                      <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                        {activeTicket.message}
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                        Replies ({ticketReplies.length})
                      </p>
                      {ticketReplies.map((rep) => (
                        <div
                          key={rep.id}
                          className={`rounded-xl p-3.5 border space-y-1 ${
                            rep.authorRole === 'admin'
                              ? 'border-emerald-500/30 bg-emerald-500/5'
                              : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117]'
                          }`}
                        >
                          <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                            <span className="font-semibold text-slate-900 dark:text-white">
                              {rep.authorName} ({rep.authorRole})
                            </span>
                            <span>{formatRelativeTime(rep.createdAt)}</span>
                          </div>
                          <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap">
                            {rep.message}
                          </p>
                        </div>
                      ))}
                    </div>

                    <form onSubmit={handleAdminReply} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <textarea
                        rows={3}
                        required
                        maxLength={4000}
                        value={adminReplyText}
                        onChange={(e) => setAdminReplyText(e.target.value)}
                        placeholder="Reply to student (automatically notifies them in-app and shows in /tickets)..."
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={sendingReply || !adminReplyText.trim()}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d15203] disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {sendingReply ? 'Sending...' : 'Send Admin Reply'}
                        </button>
                      </div>
                    </form>
                  </div>
                )}
              </div>
            )}

            {/* General Public Contact Inquiries */}
            <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
              <h3 className="font-display font-bold text-base text-slate-950 dark:text-white inline-flex items-center gap-2">
                <Mail className="w-4 h-4 text-[#E85D04]" /> Public Contact Form Inquiries ({contactMessages.length})
              </h3>
              {contactMessages.length === 0 ? (
                <p className="text-xs text-slate-500">No public contact inquiries yet.</p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {contactMessages.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                        <span>{m.email}</span>
                        <span>{formatRelativeTime(m.createdAt)}</span>
                      </div>
                      <p className="font-display font-bold text-sm text-slate-950 dark:text-white">
                        {m.subject}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        {m.name}{m.university ? ` · ${m.university}` : ''}
                      </p>
                      <p className="text-xs text-slate-500 whitespace-pre-wrap">{m.message}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB 1: CMS EDITOR & LIST */}
      {tab === 'cms' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <form
            onSubmit={handleSaveCms}
            className="lg:col-span-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 space-y-4 h-fit"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-950 dark:text-white">
                {editingId ? 'Edit Content Entry' : 'Create Content Entry'}
              </h2>
              {editingId && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setForm(EMPTY_FORM);
                  }}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white inline-flex items-center gap-1"
                >
                  <X className="w-3.5 h-3.5" /> Cancel edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold">
                Content Type
                <select
                  value={form.type}
                  onChange={(e) => setForm((p) => ({ ...p, type: e.target.value as CmsContentType }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-3 py-2 text-xs"
                >
                  <option value="blog">Blog / News</option>
                  <option value="event">Event</option>
                  <option value="resource">Resource / Past Question</option>
                  <option value="announcement">Announcement Banner</option>
                  <option value="featured">Homepage Featured</option>
                </select>
              </label>

              <label className="block text-xs font-semibold">
                Publishing Status
                <select
                  value={form.status}
                  onChange={(e) => setForm((p) => ({ ...p, status: e.target.value as CmsContent['status'] }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-3 py-2 text-xs"
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="scheduled">Scheduled</option>
                </select>
              </label>
            </div>

            <label className="block text-xs font-semibold">
              Title *
              <input
                type="text"
                required
                value={form.title || ''}
                onChange={(e) =>
                  setForm((p) => ({
                    ...p,
                    title: e.target.value,
                    slug: editingId ? p.slug : slugify(e.target.value),
                  }))
                }
                placeholder="Headline or course resource title"
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold">
                URL Slug
                <input
                  type="text"
                  value={form.slug || ''}
                  onChange={(e) => setForm((p) => ({ ...p, slug: slugify(e.target.value) }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs font-mono"
                />
              </label>
              <label className="block text-xs font-semibold">
                Category
                <input
                  type="text"
                  value={form.category || ''}
                  onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                  placeholder="Field Report, Past Questions, Buildathon..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                />
              </label>
            </div>

            <label className="block text-xs font-semibold">
              Summary *
              <textarea
                rows={2}
                required
                maxLength={400}
                value={form.summary || ''}
                onChange={(e) => setForm((p) => ({ ...p, summary: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </label>

            {/* Rich-Text Body with Formatting Toolbar */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold">Body Content</span>
                <div className="flex gap-1.5 text-[11px] font-mono">
                  <button
                    type="button"
                    onClick={() => insertFormat('## Section Heading')}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:border-[#E85D04]"
                  >
                    H2
                  </button>
                  <button
                    type="button"
                    onClick={() => insertFormat('- Bullet point')}
                    className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 hover:border-[#E85D04]"
                  >
                    List
                  </button>
                </div>
              </div>
              <textarea
                rows={6}
                value={form.body || ''}
                onChange={(e) => setForm((p) => ({ ...p, body: e.target.value }))}
                placeholder="Write full article, event instructions, or study sheet notes..."
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold">
                University / Campus
                <input
                  type="text"
                  value={form.university || ''}
                  onChange={(e) => setForm((p) => ({ ...p, university: e.target.value }))}
                  placeholder="UNILAG, FUTA, All..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                />
              </label>
              <label className="block text-xs font-semibold">
                Level / Discipline
                <input
                  type="text"
                  value={form.level || ''}
                  onChange={(e) => setForm((p) => ({ ...p, level: e.target.value }))}
                  placeholder="300L"
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                />
              </label>
            </div>

            {form.type === 'event' && (
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-semibold">
                  Event Date
                  <input
                    type="datetime-local"
                    value={form.eventDate ? form.eventDate.slice(0, 16) : ''}
                    onChange={(e) => setForm((p) => ({ ...p, eventDate: e.target.value ? new Date(e.target.value).toISOString() : '' }))}
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                  />
                </label>
                <label className="block text-xs font-semibold">
                  Event Location
                  <input
                    type="text"
                    value={form.eventLocation || ''}
                    onChange={(e) => setForm((p) => ({ ...p, eventLocation: e.target.value }))}
                    placeholder="Faculty Auditorium, FUTA"
                    className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                  />
                </label>
              </div>
            )}

            {form.status === 'scheduled' && (
              <label className="block text-xs font-semibold">
                Scheduled Publish Date/Time
                <input
                  type="datetime-local"
                  value={form.publishAt ? form.publishAt.slice(0, 16) : ''}
                  onChange={(e) => setForm((p) => ({ ...p, publishAt: e.target.value ? new Date(e.target.value).toISOString() : '' }))}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                />
              </label>
            )}

            <div className="flex items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold cursor-pointer hover:border-[#E85D04]">
                <ImagePlus className="w-4 h-4" />
                {uploadingCover ? 'Uploading...' : form.coverImage ? 'Change Cover Image' : 'Upload Cover Image'}
                <input type="file" accept="image/*" onChange={handleCoverUpload} className="hidden" />
              </label>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#d15203] disabled:opacity-50"
              >
                <Plus className="w-4 h-4" />
                {saving ? 'Saving...' : editingId ? 'Update Entry' : 'Save Entry'}
              </button>
            </div>
          </form>

          {/* Existing Entries */}
          <div className="lg:col-span-6 space-y-3">
            <h2 className="font-display font-bold text-lg text-slate-950 dark:text-white">
              Published &amp; Draft Entries
            </h2>
            {cmsList.length === 0 ? (
              <p className="rounded-xl border border-slate-200 dark:border-slate-800 p-8 text-center text-sm text-slate-500">
                No custom CMS entries yet. Create your first blog article, event, or past question pack on the left.
              </p>
            ) : (
              cmsList.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 flex items-start justify-between gap-4"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-[11px] font-mono">
                      <span className="uppercase text-[#E85D04] font-semibold">{item.type}</span>
                      <span>·</span>
                      <span
                        className={
                          item.status === 'published'
                            ? 'text-emerald-500 font-semibold'
                            : 'text-amber-500 font-semibold'
                        }
                      >
                        {item.status}
                      </span>
                      <span>·</span>
                      <span className="text-slate-400">{formatFullDate(item.createdAt)}</span>
                    </div>
                    <h3 className="font-display font-bold text-sm text-slate-950 dark:text-white truncate">
                      {item.title}
                    </h3>
                    <p className="text-xs text-slate-500 line-clamp-2">{item.summary}</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.id);
                        setForm(item);
                      }}
                      aria-label="Edit entry"
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#E85D04]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteDoc(doc(db, 'cms_content', item.id));
                        toast('Entry deleted.', 'info');
                      }}
                      aria-label="Delete entry"
                      className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MODERATION QUEUE */}
      {tab === 'moderation' && (
        <div className="space-y-3">
          {reports.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-10 text-center text-sm text-slate-500">
              Moderation queue is clear.
            </div>
          ) : (
            reports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <p className="text-xs font-mono text-slate-500">
                    {rep.targetType.toUpperCase()} · {rep.targetId} · Status:{' '}
                    <strong className="text-[#E85D04]">{rep.status}</strong>
                  </p>
                  <p className="text-sm text-slate-900 dark:text-slate-100">{rep.reason}</p>
                </div>
                {rep.status === 'open' && (
                  <div className="flex gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleResolveReport(rep, true)}
                      className="rounded-lg bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white"
                    >
                      Hide Post &amp; Resolve
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleResolveReport(rep, false)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: STUDENT VERIFICATIONS */}
      {tab === 'verifications' && (
        <div className="space-y-6">
          {/* Admin Direct Self-Verify & Direct Grant by @username */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 flex flex-col justify-between gap-4">
              <div className="space-y-1">
                <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5 font-semibold">
                  <BadgeCheck className="w-4 h-4" /> Your Admin Profile Badge
                </p>
                <p className="text-sm font-bold text-slate-950 dark:text-white">
                  {myProfile ? `${myProfile.fullName} (@${myProfile.username})` : firebaseUser.email}
                </p>
                <p className="text-xs text-slate-500">
                  {!myProfile
                    ? 'Complete profile onboarding first, then activate your green badge here with one click.'
                    : myProfile.verifiedStudent
                      ? 'Your green verified badge is active across your profile, posts, and replies.'
                      : 'Activate the green Verified Student badge on your own profile immediately.'}
                </p>
              </div>
              {myProfile && !myProfile.verifiedStudent && (
                <button
                  type="button"
                  disabled={badgeBusy}
                  onClick={() => void handleDirectBadgeToggle(myProfile, true)}
                  className="self-start inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <BadgeCheck className="w-4 h-4" /> Activate Green Badge on My Profile
                </button>
              )}
              {myProfile?.verifiedStudent && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <Check className="w-4 h-4" /> Green Badge Active
                </span>
              )}
            </div>

            <form
              onSubmit={handleLookupBadgeUser}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-3"
            >
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-[#E85D04] font-semibold">
                  Direct Grant / Revoke by @username
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Look up any onboarded student by username to grant or remove their green badge directly.
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={badgeLookupHandle}
                  onChange={(e) => setBadgeLookupHandle(e.target.value)}
                  placeholder="@username (e.g. daniel)"
                  className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs font-mono"
                />
                <button
                  type="submit"
                  disabled={badgeBusy}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d15203] disabled:opacity-50"
                >
                  <Search className="w-3.5 h-3.5" /> Find
                </button>
              </div>

              {badgeLookupStatus && (
                <p className="text-xs text-rose-500">{badgeLookupStatus}</p>
              )}

              {badgeLookupResult && (
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117] p-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-950 dark:text-white inline-flex items-center gap-1.5">
                      {badgeLookupResult.fullName}
                      {badgeLookupResult.verifiedStudent && (
                        <BadgeCheck className="w-4 h-4 text-emerald-500" />
                      )}
                    </p>
                    <p className="text-xs font-mono text-slate-500">
                      @{badgeLookupResult.username} · {badgeLookupResult.universityShort || badgeLookupResult.university}
                    </p>
                  </div>
                  {badgeLookupResult.verifiedStudent ? (
                    <button
                      type="button"
                      disabled={badgeBusy}
                      onClick={() => void handleDirectBadgeToggle(badgeLookupResult, false)}
                      className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-rose-500 hover:bg-rose-500/10 disabled:opacity-50"
                    >
                      Revoke Badge
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={badgeBusy}
                      onClick={() => void handleDirectBadgeToggle(badgeLookupResult, true)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      <BadgeCheck className="w-3.5 h-3.5" /> Grant Green Badge
                    </button>
                  )}
                </div>
              )}
            </form>
          </div>

          <div className="space-y-3">
            <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
              Submitted Verification Requests ({verifications.length})
            </h2>
            {verifications.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-10 text-center text-sm text-slate-500">
                No verification submissions waiting for review.
              </div>
            ) : (
              verifications.map((req) => (
                <div
                  key={req.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <p className="font-display font-bold text-base text-slate-950 dark:text-white">
                      {req.fullName}{' '}
                      <span className="font-mono text-xs font-normal text-slate-500">@{req.username}</span>
                    </p>
                    <p className="text-xs text-slate-500">
                      {req.university} · Method: <strong className="font-mono">{req.method}</strong> · Status:{' '}
                      <strong className="text-[#E85D04]">{req.status}</strong>
                    </p>
                    {req.schoolEmail && (
                      <p className="text-xs font-mono text-emerald-600 dark:text-emerald-400">
                        School Email: {req.schoolEmail}
                      </p>
                    )}
                    {req.idPhotoUrl && <ResolvedStudentIdLink url={req.idPhotoUrl} />}
                  </div>

                  {req.status === 'pending' && (
                    <div className="flex gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleVerificationDecision(req, true)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white"
                      >
                        <Check className="w-3.5 h-3.5" /> Approve Verified Badge
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleVerificationDecision(req, false)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-rose-500"
                      >
                        Reject
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}
      {/* TAB: SIWES DIRECTORY & STUDENT APPROVALS */}
      {tab === 'siwes' && (
        <div className="space-y-3">
          {siwesList.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-10 text-center text-sm text-slate-500">
              No student-submitted SIWES placements yet. Curated starter companies are live on /siwes.
            </div>
          ) : (
            siwesList.map((p) => (
              <div
                key={p.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <p className="text-xs font-mono text-slate-500">
                    {p.state} · {p.industry} · Status:{' '}
                    <strong className={p.status === 'approved' ? 'text-emerald-500' : 'text-amber-500'}>
                      {p.status}
                    </strong>
                  </p>
                  <p className="font-display font-bold text-base text-slate-950 dark:text-white">
                    {p.companyName}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{p.summary}</p>
                </div>
                <div className="flex gap-2 shrink-0">
                  {p.status !== 'approved' && (
                    <button
                      type="button"
                      onClick={async () => {
                        await updateDoc(doc(db, 'siwesPlacements', p.id), { status: 'approved' });
                        toast(`${p.companyName} approved and published!`, 'success');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white"
                    >
                      <Check className="w-3.5 h-3.5" /> Approve
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteDoc(doc(db, 'siwesPlacements', p.id));
                      toast('Placement removed.', 'info');
                    }}
                    className="rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-rose-500"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: CBT QUESTION SETS */}
      {tab === 'cbt' && (
        <div className="space-y-3">
          {cbtList.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-10 text-center text-sm text-slate-500">
              No custom CBT sets saved in Firestore yet. Students and admins can publish sets from /cbt.
            </div>
          ) : (
            cbtList.map((set) => (
              <div
                key={set.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 flex items-center justify-between gap-4"
              >
                <div>
                  <p className="text-xs font-mono text-[#E85D04]">
                    {set.courseCode} · {set.questions.length} Qs · {set.timeLimitMinutes} min · {set.source}
                  </p>
                  <p className="font-display font-bold text-sm text-slate-950 dark:text-white mt-0.5">
                    {set.title}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteDoc(doc(db, 'cbtSets', set.id));
                    toast('CBT set deleted.', 'info');
                  }}
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: COURSES CATALOG */}
      {tab === 'courses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!courseCode.trim() || !courseTitle.trim()) return;
              const id = `course_${slugify(courseCode)}_${Date.now()}`;
              await setDoc(doc(db, 'courses', id), {
                code: courseCode.trim().toUpperCase(),
                title: courseTitle.trim(),
                discipline: courseDisc,
                level: courseLevel,
                semester: 'First',
                units: 3,
                summary: `${courseCode.toUpperCase()} — ${courseTitle.trim()}`,
                topics: courseTopics
                  .split(',')
                  .map((t) => t.trim())
                  .filter(Boolean),
              });
              setCourseCode('');
              setCourseTitle('');
              setCourseTopics('');
              toast('Course added to catalog.', 'success');
            }}
            className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-3 h-fit"
          >
            <h2 className="font-display font-bold text-base">Add Engineering Course</h2>
            <input
              required
              type="text"
              value={courseCode}
              onChange={(e) => setCourseCode(e.target.value)}
              placeholder="Course Code (e.g. MEE 304)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs font-mono"
            />
            <input
              required
              type="text"
              value={courseTitle}
              onChange={(e) => setCourseTitle(e.target.value)}
              placeholder="Course Title (e.g. Heat & Mass Transfer)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={courseDisc}
                onChange={(e) => setCourseDisc(e.target.value)}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2 py-2 text-xs"
              >
                {ENGINEERING_DISCIPLINES.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <select
                value={courseLevel}
                onChange={(e) => setCourseLevel(e.target.value as EngineeringCourse['level'])}
                className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2 py-2 text-xs"
              >
                {ENGINEERING_LEVELS.map((l) => (
                  <option key={l} value={l}>{l}</option>
                ))}
              </select>
            </div>
            <textarea
              rows={2}
              value={courseTopics}
              onChange={(e) => setCourseTopics(e.target.value)}
              placeholder="Topics comma-separated (e.g. Conduction, Convection, Radiation)"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
            />
            <button
              type="submit"
              className="w-full rounded-lg bg-[#E85D04] py-2 text-xs font-semibold text-white"
            >
              Add Course
            </button>
          </form>

          <div className="lg:col-span-7 space-y-2.5">
            {courseList.length === 0 ? (
              <p className="text-xs text-slate-500 p-6 rounded-xl border border-slate-200 dark:border-slate-800">
                No custom Firestore courses yet (starter courses appear automatically on /courses).
              </p>
            ) : (
              courseList.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 flex items-center justify-between gap-3"
                >
                  <div>
                    <span className="text-xs font-mono font-bold text-[#E85D04]">{c.code}</span>{' '}
                    <span className="text-xs text-slate-500">· {c.level}</span>
                    <p className="text-sm font-bold">{c.title}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteDoc(doc(db, 'courses', c.id));
                      toast('Course deleted.', 'info');
                    }}
                    className="p-2 text-rose-500"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
