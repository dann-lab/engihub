import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BadgeCheck,
  BookOpen,
  Briefcase,
  Calendar,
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
  ShieldCheck,
  Trash2,
  Users,
  UserX,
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
  ProfileDeletionRequest,
  SiwesPlacement,
  StudentProfile,
  UserPrivate,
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
  const [tab, setTab] = useState<'cms' | 'tickets' | 'siwes' | 'cbt' | 'courses' | 'moderation' | 'verifications' | 'event_requests' | 'deletion_requests' | 'analytics' | 'roles'>('cms');

  const [cmsList, setCmsList] = useState<CmsContent[]>([]);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [verifications, setVerifications] = useState<VerificationRequest[]>([]);
  const [siwesList, setSiwesList] = useState<SiwesPlacement[]>([]);
  const [cbtList, setCbtList] = useState<CbtSet[]>([]);
  const [courseList, setCourseList] = useState<EngineeringCourse[]>([]);
  const [helpTickets, setHelpTickets] = useState<HelpTicket[]>([]);
  const [contactMessages, setContactMessages] = useState<ContactInquiry[]>([]);
  const [eventRequests, setEventRequests] = useState<any[]>([]);
  const [deletionRequests, setDeletionRequests] = useState<ProfileDeletionRequest[]>([]);
  const [deletionBusyUid, setDeletionBusyUid] = useState<string | null>(null);
  const [confirmApproveUid, setConfirmApproveUid] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  const [allProfiles, setAllProfiles] = useState<StudentProfile[]>([]);
  const [allUsers, setAllUsers] = useState<UserPrivate[]>([]);

  // Roles & Admin Management state
  const [roleSearch, setRoleSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | 'admins' | 'students'>('all');
  const [roleBusyUid, setRoleBusyUid] = useState<string | null>(null);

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
    const unsubEvReq = onSnapshot(
      collection(db, 'eventRequests'),
      (snap) => {
        setEventRequests(
          snap.docs
            .map((d) => ({ id: d.id, ...d.data() }))
            .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        );
      },
      (err) => {
        console.error('Real-time eventRequests listener error:', err);
      }
    );
    const unsubProf = onSnapshot(
      collection(db, 'profiles'),
      (snap) => {
        setAllProfiles(snap.docs.map((d) => d.data() as StudentProfile));
      },
      (err) => {
        console.error('Real-time profiles listener error:', err);
      }
    );
    const unsubUsers = onSnapshot(
      collection(db, 'users'),
      (snap) => {
        setAllUsers(snap.docs.map((d) => d.data() as UserPrivate));
      },
      (err) => {
        console.error('Real-time users listener error:', err);
      }
    );
    const unsubDelReq = onSnapshot(
      collection(db, 'deletionRequests'),
      (snap) => {
        const docs = snap.docs
          .map((d) => d.data() as ProfileDeletionRequest)
          .sort((a, b) => {
            if (a.status === 'pending' && b.status !== 'pending') return -1;
            if (a.status !== 'pending' && b.status === 'pending') return 1;
            return new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime();
          });
        setDeletionRequests(docs);
      },
      (err) => {
        console.error('Real-time deletionRequests listener error:', err);
      }
    );
    return () => {
      unsubCms();
      unsubRep();
      unsubVer();
      unsubSiwes();
      unsubCbt();
      unsubCourses();
      unsubTickets();
      unsubContacts();
      unsubEvReq();
      unsubProf();
      unsubUsers();
      unsubDelReq();
    };
  }, [isAdmin]);

  // Unified real-time list of all registered students and accounts
  const unifiedStudents = useMemo(() => {
    const combinedMap = new Map<string, StudentProfile>();

    // 1. Add all explicit student profiles
    allProfiles.forEach((p) => {
      if (p.uid) combinedMap.set(p.uid, p);
    });

    // 2. Add any registered user accounts from users collection that may still be onboarding
    allUsers.forEach((u) => {
      if (!combinedMap.has(u.uid)) {
        const emailHandle = u.email ? u.email.split('@')[0] : 'student';
        combinedMap.set(u.uid, {
          uid: u.uid,
          fullName: emailHandle,
          username: emailHandle,
          university: 'Nigerian Institution',
          discipline: 'General Engineering',
          level: '100L',
          isNigerianStudent: true,
          verifiedStudent: u.verificationStatus === 'approved',
          starsReceived: 0,
          referralsCount: 0,
          followersCount: 0,
          followingCount: 0,
          role: u.role || 'student',
          joinedAt: u.createdAt || new Date().toISOString(),
        });
      }
    });

    return Array.from(combinedMap.values());
  }, [allProfiles, allUsers]);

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
        eventEndDate: form.eventEndDate || '',
        eventLocation: (form.eventLocation || '').trim(),
        venueAddress: (form.venueAddress || '').trim(),
        venuePlaceId: (form.venuePlaceId || '').trim(),
        onlineLink: (form.onlineLink || '').trim(),
        ...(typeof form.eventCapacity === 'number' && form.eventCapacity > 0
          ? { eventCapacity: form.eventCapacity }
          : {}),
        ...(typeof form.venueLat === 'number' && typeof form.venueLng === 'number'
          ? { venueLat: form.venueLat, venueLng: form.venueLng }
          : {}),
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

  const handleEventRequestDecision = async (req: any, approved: boolean) => {
    try {
      const now = new Date().toISOString();
      await updateDoc(doc(db, 'eventRequests', req.id), {
        status: approved ? 'approved' : 'rejected',
        updatedAt: now,
      });
      let publishedEventId: string | null = null;
      if (approved) {
        publishedEventId = `ev_${Date.now()}`;
        await setDoc(doc(db, 'cms_content', publishedEventId), {
          type: 'event',
          title: req.title,
          slug: slugify(req.title) || publishedEventId,
          summary: req.summary,
          category: req.category || 'Workshop',
          university: req.university || 'General',
          eventDate: req.eventDate,
          eventEndDate: req.eventEndDate || '',
          eventLocation: req.eventLocation || 'Online / Hybrid',
          venueAddress: req.venueAddress || req.eventLocation || '',
          venuePlaceId: req.venuePlaceId || '',
          onlineLink: req.onlineLink || '',
          ...(typeof req.eventCapacity === 'number' && req.eventCapacity > 0
            ? { eventCapacity: req.eventCapacity }
            : {}),
          ...(typeof req.venueLat === 'number' && typeof req.venueLng === 'number'
            ? { venueLat: req.venueLat, venueLng: req.venueLng }
            : {}),
          status: 'published',
          createdAt: now,
          updatedAt: now,
        });
      }
      if (req.submitterUid) {
        await setDoc(doc(db, 'notifications', `notif_${req.submitterUid}_${Date.now()}`), {
          recipientUid: req.submitterUid,
          actorUid: firebaseUser?.uid || 'admin',
          actorName: myProfile?.fullName || 'NIGINE Admin',
          actorUsername: myProfile?.username || 'nigine_admin',
          type: approved ? 'event_update' : 'verified',
          ...(publishedEventId ? { eventId: publishedEventId } : {}),
          preview: approved
            ? `Your event proposal "${req.title.slice(0, 50)}" has been approved and published to Campus Events!`
            : `Your event proposal "${req.title.slice(0, 50)}" was reviewed and declined.`,
          read: false,
          createdAt: now,
        });
      }
      toast(approved ? 'Event request approved and published to Campus Events!' : 'Event request rejected.', 'success');
    } catch (err: any) {
      console.error('Failed to update event request status:', err);
      toast('Could not update event request status.', 'error');
    }
  };

  const handleToggleUserAdminRole = async (targetUid: string, targetUsername: string, currentRole?: string) => {
    if (!firebaseUser || !isAdmin) return;
    if (targetUsername?.toLowerCase() === 'danielolorunlana' || targetUid === 'danielolorunlana') {
      toast('The primary Super Admin cannot be demoted.', 'error');
      return;
    }
    const isCurrentlyAdmin = currentRole === 'admin';
    const nextRole = isCurrentlyAdmin ? 'student' : 'admin';
    if (
      !confirm(
        `Are you sure you want to ${isCurrentlyAdmin ? 'revoke administrator access from' : 'grant Administrator permissions to'} @${targetUsername}?`
      )
    ) {
      return;
    }
    setRoleBusyUid(targetUid);
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'users', targetUid), {
        role: nextRole,
        updatedAt: now,
      });
      await updateDoc(doc(db, 'profiles', targetUid), {
        role: nextRole,
        updatedAt: now,
      });
      await setDoc(doc(db, 'notifications', `admin_${targetUid}_${Date.now()}`), {
        recipientUid: targetUid,
        actorUid: firebaseUser.uid,
        actorName: myProfile?.fullName || 'NIGINE Admin',
        actorUsername: myProfile?.username || 'nigine_admin',
        type: 'verified',
        preview: isCurrentlyAdmin
          ? 'Your Administrator permissions on NIGINE have been revoked.'
          : 'You have been granted Administrator permissions on NIGINE.',
        read: false,
        createdAt: now,
      });
      toast(
        isCurrentlyAdmin
          ? `@${targetUsername} has been changed to Student role.`
          : `@${targetUsername} has been promoted to Administrator!`,
        'success'
      );
    } catch (err) {
      console.error('Role update error:', err);
      toast('Could not update role. Ensure permissions are sufficient.', 'error');
    } finally {
      setRoleBusyUid(null);
    }
  };

  const handleDeletionDecision = async (req: ProfileDeletionRequest, approved: boolean) => {
    if (!firebaseUser || !isAdmin) return;
    const isProtectedSuperAdmin =
      req.username?.toLowerCase() === 'danielolorunlana' ||
      req.uid === 'danielolorunlana' ||
      req.email?.toLowerCase() === 'danielolorunlana59@gmail.com';
    if (isProtectedSuperAdmin) {
      toast('The primary Super Admin profile cannot be deleted.', 'error');
      return;
    }

    setDeletionBusyUid(req.uid);
    const now = new Date().toISOString();
    const note = (rejectNotes[req.uid] || '').trim().slice(0, 300);

    try {
      if (approved) {
        // Mark approved first so any active session signs out before profile/user doc removal
        await updateDoc(doc(db, 'deletionRequests', req.uid), {
          status: 'approved',
          reviewedBy: firebaseUser.uid,
          reviewedAt: now,
          updatedAt: now,
        });

        await Promise.allSettled([
          deleteDoc(doc(db, 'profiles', req.uid)),
          deleteDoc(doc(db, 'users', req.uid)),
          ...(req.username ? [deleteDoc(doc(db, 'usernames', req.username.toLowerCase()))] : []),
          deleteDoc(doc(db, 'verification_requests', req.uid)),
          deleteDoc(doc(db, 'users', req.uid, 'media', 'avatar')),
          deleteDoc(doc(db, 'users', req.uid, 'media', 'cover')),
          deleteDoc(doc(db, 'users', req.uid, 'media', 'student_id')),
        ]);

        setConfirmApproveUid(null);
        toast(`Approved deletion and removed @${req.username}'s profile.`, 'success');
      } else {
        await updateDoc(doc(db, 'deletionRequests', req.uid), {
          status: 'rejected',
          reviewedBy: firebaseUser.uid,
          reviewedAt: now,
          updatedAt: now,
          ...(note ? { adminNote: note } : {}),
        });

        await setDoc(doc(db, 'notifications', `delreq_${req.uid}_${Date.now()}`), {
          recipientUid: req.uid,
          actorUid: firebaseUser.uid,
          actorName: myProfile?.fullName || 'NIGINE Admin',
          actorUsername: myProfile?.username || 'nigine_admin',
          type: 'account_notice',
          preview: note
            ? `Your profile deletion request was declined: ${note.slice(0, 110)}`
            : 'Your profile deletion request was reviewed and declined.',
          read: false,
          createdAt: now,
        }).catch(() => {});

        setRejectNotes((prev) => {
          const next = { ...prev };
          delete next[req.uid];
          return next;
        });
        toast(`Declined deletion request for @${req.username}.`, 'info');
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || 'unknown';
      console.error('[AdminPage] deletion decision error:', code, err);
      toast('Could not process deletion request. Check admin permissions and try again.', 'error');
    } finally {
      setDeletionBusyUid(null);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-10 pb-24 lg:pb-10 space-y-6 sm:space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <Breadcrumbs items={[{ label: 'Admin CMS & Moderation' }]} />
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-950 dark:text-white">
            NIGINE Admin Console
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Publish blog stories, events, resources, and announcements without touching code, review community reports, and approve verified students.
          </p>
        </div>
        <Link
          to="/status"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-signal-500 hover:text-signal-600 dark:hover:text-signal-400 transition-colors shrink-0"
        >
          <Activity className="w-4 h-4 text-signal-600 dark:text-signal-400" />
          System Status
        </Link>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto sm:flex-wrap border-b border-slate-200 dark:border-slate-800 pb-3 text-xs font-semibold">
        {[
          { id: 'cms', label: `Content CMS (${cmsList.length})`, icon: FileText },
          { id: 'tickets', label: `Help Desk (${helpTickets.filter((t) => t.status === 'open').length} open)`, icon: LifeBuoy },
          { id: 'siwes', label: `SIWES Approvals (${siwesList.filter((s) => s.status === 'pending').length})`, icon: Briefcase },
          { id: 'event_requests', label: `Event Requests (${eventRequests.filter((e: any) => e.status === 'pending').length})`, icon: Calendar },
          { id: 'deletion_requests', label: `Deletion Requests (${deletionRequests.filter((r) => r.status === 'pending').length})`, icon: UserX },
          { id: 'roles', label: `Admins & Roles (${unifiedStudents.filter((p) => p.role === 'admin' || p.username?.toLowerCase() === 'danielolorunlana').length})`, icon: Shield },
          { id: 'analytics', label: `User Metrics & Locations (${unifiedStudents.length})`, icon: Users },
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
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                tab === t.id
                  ? 'bg-[#E85D04] text-white'
                  : 'bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" /> {t.label}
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
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <label className="block text-xs font-semibold">
                    Event Start Date
                    <input
                      type="datetime-local"
                      value={form.eventDate ? form.eventDate.slice(0, 16) : ''}
                      onChange={(e) => setForm((p) => ({ ...p, eventDate: e.target.value ? new Date(e.target.value).toISOString() : '' }))}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                    />
                  </label>
                  <label className="block text-xs font-semibold">
                    Event End Date
                    <input
                      type="datetime-local"
                      value={form.eventEndDate ? form.eventEndDate.slice(0, 16) : ''}
                      onChange={(e) => setForm((p) => ({ ...p, eventEndDate: e.target.value ? new Date(e.target.value).toISOString() : '' }))}
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-3">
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
                  <label className="block text-xs font-semibold">
                    Seat Capacity (Waitlist)
                    <input
                      type="number"
                      min={0}
                      max={50000}
                      value={form.eventCapacity ?? ''}
                      onChange={(e) =>
                        setForm((p) => ({
                          ...p,
                          eventCapacity: e.target.value ? Number(e.target.value) : undefined,
                        }))
                      }
                      placeholder="Optional max seats"
                      className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs font-mono"
                    />
                  </label>
                </div>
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

      {/* TAB: EVENT REQUESTS */}
      {tab === 'event_requests' && (
        <div className="space-y-4">
          <h2 className="font-display font-bold text-lg">Student Event Requests Queue ({eventRequests.length})</h2>
          {eventRequests.length === 0 ? (
            <p className="text-xs text-slate-500 p-6 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23]">
              No event requests submitted yet.
            </p>
          ) : (
            eventRequests.map((req: any) => (
              <div key={req.id} className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0 break-words">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
                    <span className="text-[#E85D04] font-bold">{req.category}</span>
                    <span>· {req.university}</span>
                    <span className={`px-2 py-0.5 rounded font-semibold text-[10px] ${
                      req.status === 'approved' ? 'bg-emerald-500/10 text-emerald-600' :
                      req.status === 'rejected' ? 'bg-rose-500/10 text-rose-600' :
                      'bg-amber-500/10 text-amber-600'
                    }`}>
                      {req.status.toUpperCase()}
                    </span>
                  </div>
                  <h3 className="font-bold text-base text-slate-950 dark:text-white">{req.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{req.summary}</p>
                  <p className="text-[11px] text-slate-400">
                    Date: {req.eventDate} · Location: {req.eventLocation}
                    {req.submitterName && (
                      <span className="text-[#E85D04] font-medium ml-2">
                        · Submitter: {req.submitterName} {req.submitterEmail ? `(${req.submitterEmail})` : ''}
                      </span>
                    )}
                  </p>
                </div>
                {req.status === 'pending' && (
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => void handleEventRequestDecision(req, true)}
                      className="flex-1 sm:flex-initial justify-center px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                    >
                      Approve & Publish
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleEventRequestDecision(req, false)}
                      className="flex-1 sm:flex-initial justify-center px-3.5 py-2 rounded-xl border border-rose-500/40 text-rose-600 hover:bg-rose-500/10 text-xs font-semibold"
                    >
                      Reject
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB: PROFILE DELETION REQUESTS */}
      {tab === 'deletion_requests' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display font-bold text-lg text-slate-950 dark:text-white">
                Profile Deletion Requests ({deletionRequests.length})
              </h2>
              <p className="text-xs text-slate-500">
                Students cannot delete their own profile without Administrator approval. Approving removes their profile, @username handle, and private settings.
              </p>
            </div>
            <span className="font-mono text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400">
              {deletionRequests.filter((r) => r.status === 'pending').length} pending
            </span>
          </div>

          {deletionRequests.length === 0 ? (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-10 text-center text-xs text-slate-500">
              No profile deletion requests submitted yet.
            </div>
          ) : (
            <div className="space-y-3">
              {deletionRequests.map((req) => {
                const isBusy = deletionBusyUid === req.uid;
                const isConfirming = confirmApproveUid === req.uid;
                return (
                  <div
                    key={req.uid}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 sm:p-5 space-y-3"
                  >
                    <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0 break-words">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-display font-bold text-base text-slate-950 dark:text-white">
                            {req.fullName}
                          </span>
                          <span className="font-mono text-xs text-slate-500">@{req.username}</span>
                          <span
                            className={`px-2 py-0.5 rounded font-mono font-semibold text-[10px] ${
                              req.status === 'approved'
                                ? 'bg-emerald-500/10 text-emerald-600'
                                : req.status === 'rejected'
                                  ? 'bg-rose-500/10 text-rose-600'
                                  : 'bg-amber-500/10 text-amber-600'
                            }`}
                          >
                            {req.status.toUpperCase()}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 break-all sm:break-normal">
                          {req.email}
                          {req.university ? ` · ${req.university}` : ''} · Requested {formatRelativeTime(req.createdAt)}
                        </p>
                        {req.reason && (
                          <p className="text-xs text-slate-700 dark:text-slate-300 bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 rounded-lg p-2.5 mt-1">
                            <span className="font-semibold">Student reason:</span> {req.reason}
                          </p>
                        )}
                        {req.adminNote && (
                          <p className="text-xs text-slate-500 italic">
                            Admin note: {req.adminNote}
                          </p>
                        )}
                      </div>

                      {req.status === 'pending' ? (
                        <div className="flex flex-col items-stretch sm:items-end gap-2 w-full md:w-auto md:min-w-[260px] shrink-0">
                          <input
                            type="text"
                            maxLength={300}
                            value={rejectNotes[req.uid] || ''}
                            onChange={(e) =>
                              setRejectNotes((prev) => ({ ...prev, [req.uid]: e.target.value }))
                            }
                            placeholder="Optional note if declining..."
                            className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-1.5 text-xs"
                          />
                          <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto sm:justify-end">
                            {isConfirming ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeletionDecision(req, true)}
                                  className="flex-1 sm:flex-initial justify-center px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
                                >
                                  {isBusy ? 'Deleting...' : 'Confirm Permanent Delete'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmApproveUid(null)}
                                  className="flex-1 sm:flex-initial justify-center px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300"
                                >
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmApproveUid(req.uid)}
                                  className="flex-1 sm:flex-initial justify-center px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
                                >
                                  Approve & Delete Profile
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDeletionDecision(req, false)}
                                  className="flex-1 sm:flex-initial justify-center px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      ) : (
                        <div className="text-xs font-mono text-slate-400 shrink-0">
                          Reviewed {req.reviewedAt ? formatRelativeTime(req.reviewedAt) : formatRelativeTime(req.updatedAt)}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB: USER METRICS & LOCATIONS */}
      {tab === 'analytics' && (() => {
        const uniCounts: Record<string, number> = {};
        const discCounts: Record<string, number> = {};
        const levelCounts: Record<string, number> = {};

        unifiedStudents.forEach((p) => {
          const u = p.university || 'Nigerian University';
          uniCounts[u] = (uniCounts[u] || 0) + 1;
          const d = p.discipline || 'General Engineering';
          discCounts[d] = (discCounts[d] || 0) + 1;
          const lvl = p.level || '100L';
          levelCounts[lvl] = (levelCounts[lvl] || 0) + 1;
        });

        const sortedUnis = Object.entries(uniCounts).sort((a, b) => b[1] - a[1]);
        const sortedDiscs = Object.entries(discCounts).sort((a, b) => b[1] - a[1]);
        const sortedLevels = ['100L', '200L', '300L', '400L', '500L', 'Graduate'].map((lvl) => [
          lvl,
          levelCounts[lvl] || 0,
        ] as [string, number]);

        const verifiedCount = unifiedStudents.filter((p) => p.verifiedStudent).length;
        const totalCount = unifiedStudents.length;

        // Recent registrations sorted by joinedAt descending
        const recentRegistrations = [...unifiedStudents].sort(
          (a, b) => new Date(b.joinedAt || 0).getTime() - new Date(a.joinedAt || 0).getTime()
        );

        return (
          <div className="space-y-6">
            {/* Real-time status banner */}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-emerald-500/20 bg-emerald-500/5 dark:bg-emerald-950/20 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                <span className="font-semibold text-emerald-800 dark:text-emerald-300">
                  Real-Time Firestore Sync Active
                </span>
                <span className="text-slate-500 dark:text-slate-400 font-mono">
                  (Listening live to registered users and student profiles)
                </span>
              </div>
              <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                Live document count: {totalCount} registered · {allProfiles.length} profiles · {allUsers.length} user accounts
              </span>
            </div>

            {/* KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-1">
                <p className="text-xs font-mono text-slate-400">Total Registered Students</p>
                <p className="text-3xl font-extrabold text-[#E85D04]">{totalCount}</p>
                <p className="text-[11px] text-slate-500">Live community roster</p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-1">
                <p className="text-xs font-mono text-slate-400">Verified Badge Students</p>
                <p className="text-3xl font-extrabold text-emerald-600">{verifiedCount}</p>
                <p className="text-[11px] text-slate-500">
                  {totalCount > 0 ? `${Math.round((verifiedCount / totalCount) * 100)}% of total` : '0%'}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-1">
                <p className="text-xs font-mono text-slate-400">Institutions & Locations</p>
                <p className="text-3xl font-extrabold text-sky-600">{sortedUnis.length}</p>
                <p className="text-[11px] text-slate-500">Universities & Polytechnics</p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-1">
                <p className="text-xs font-mono text-slate-400">Active Engineering Profiles</p>
                <p className="text-3xl font-extrabold text-slate-950 dark:text-white">{allProfiles.length}</p>
                <p className="text-[11px] text-slate-500">Complete profiles in directory</p>
              </div>
            </div>

            {/* Breakdown Charts / Bars */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* By Institution */}
              <div className="lg:col-span-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-sm">Users by Institution</h3>
                  <span className="font-mono text-xs text-slate-400">{sortedUnis.length} locations</span>
                </div>
                <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                  {sortedUnis.map(([uni, count]) => {
                    const pct = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
                    return (
                      <div key={uni} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800 dark:text-white truncate max-w-[200px]" title={uni}>
                            {uni}
                          </span>
                          <span className="font-mono text-[#E85D04] font-bold">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#E85D04]"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* By Discipline */}
              <div className="lg:col-span-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-sm">Engineering Disciplines</h3>
                  <span className="font-mono text-xs text-slate-400">{sortedDiscs.length} fields</span>
                </div>
                <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                  {sortedDiscs.map(([disc, count]) => {
                    const pct = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
                    return (
                      <div key={disc} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800 dark:text-white truncate max-w-[200px]" title={disc}>
                            {disc}
                          </span>
                          <span className="font-mono text-sky-600 font-bold">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-sky-500"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* By Academic Level */}
              <div className="lg:col-span-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-display font-bold text-sm">Academic Levels</h3>
                  <span className="font-mono text-xs text-slate-400">Undergraduate & Beyond</span>
                </div>
                <div className="space-y-3 max-h-96 overflow-y-auto pr-1">
                  {sortedLevels.map(([lvl, count]) => {
                    const pct = totalCount > 0 ? Math.round((count / totalCount) * 100) : 0;
                    return (
                      <div key={lvl} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-slate-800 dark:text-white font-mono">{lvl}</span>
                          <span className="font-mono text-emerald-600 font-bold">
                            {count} ({pct}%)
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full rounded-full bg-emerald-500"
                            style={{ width: `${Math.max(4, pct)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Real-time Registered Students Live Feed / Roster */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <div>
                  <h3 className="font-display font-bold text-sm text-slate-950 dark:text-white">
                    Live Registered Students Feed ({totalCount})
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Updates automatically via Firestore onSnapshot whenever a new student registers or edits profile
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-[#E85D04]/10 text-[#E85D04]">
                  LIVE FEED
                </span>
              </div>

              {recentRegistrations.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  No registered students recorded yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/60 max-h-80 overflow-y-auto">
                  {recentRegistrations.map((s) => (
                    <div
                      key={s.uid}
                      className="p-3.5 flex items-center justify-between gap-3 text-xs hover:bg-slate-50 dark:hover:bg-slate-900/40"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <img
                          src={s.avatarUrl || `https://api.dicebear.com/7.x/shapes/svg?seed=${encodeURIComponent(s.username)}`}
                          alt={s.fullName}
                          className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-semibold text-slate-900 dark:text-white truncate">
                              {s.fullName}
                            </span>
                            <Link to={`/u/${s.username}`} className="font-mono text-slate-400 hover:text-[#E85D04]">
                              @{s.username}
                            </Link>
                            {s.verifiedStudent && (
                              <span title="Verified Nigerian Student" className="inline-flex">
                                <BadgeCheck className="w-3.5 h-3.5 text-emerald-500" />
                              </span>
                            )}
                            {s.role === 'admin' && (
                              <span className="text-[9px] font-mono font-bold px-1.5 py-0.2 rounded bg-[#E85D04]/10 text-[#E85D04]">
                                ADMIN
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">
                            {s.university} · {s.discipline} · {s.level}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="font-mono text-[10px] text-slate-400 block">
                          Joined {s.joinedAt ? formatRelativeTime(s.joinedAt) : 'Recently'}
                        </span>
                        <Link
                          to={`/u/${s.username}`}
                          className="text-[11px] font-semibold text-[#E85D04] hover:underline"
                        >
                          View Profile →
                        </Link>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* TAB: ADMINS & ROLES MANAGEMENT */}
      {tab === 'roles' && (() => {
        const adminsList = unifiedStudents.filter(
          (p) => p.role === 'admin' || p.username?.toLowerCase() === 'danielolorunlana'
        );
        const filteredProfiles = unifiedStudents.filter((p) => {
          const isUserAdmin = p.role === 'admin' || p.username?.toLowerCase() === 'danielolorunlana';
          if (roleFilter === 'admins' && !isUserAdmin) return false;
          if (roleFilter === 'students' && isUserAdmin) return false;
          const q = roleSearch.trim().toLowerCase();
          if (!q) return true;
          return `${p.fullName} ${p.username} ${p.university || ''} ${p.discipline || ''}`
            .toLowerCase()
            .includes(q);
        });

        return (
          <div className="space-y-6">
            {/* Header stats */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-1">
                <p className="text-xs font-mono text-slate-400">Total Administrators</p>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-[#E85D04]" />
                  <p className="text-3xl font-extrabold text-[#E85D04]">{adminsList.length}</p>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-1">
                <p className="text-xs font-mono text-slate-400">Primary Super Admin</p>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-bold text-amber-500">@danielolorunlana</span>
                  <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-amber-500/10 text-amber-500 border border-amber-500/30">Permanent</span>
                </div>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-1">
                <p className="text-xs font-mono text-slate-400">Registered Students</p>
                <p className="text-3xl font-extrabold text-slate-950 dark:text-white">
                  {Math.max(0, unifiedStudents.length - adminsList.length)}
                </p>
              </div>
            </div>

            {/* Filter and search */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder="Search students by name, @username, or institution..."
                  value={roleSearch}
                  onChange={(e) => setRoleSearch(e.target.value)}
                  className="w-full pl-9 pr-4 py-2 rounded-xl text-xs border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:border-[#E85D04]"
                />
              </div>
              <div className="flex items-center gap-1.5 p-1 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs">
                {(['all', 'admins', 'students'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setRoleFilter(mode)}
                    className={`px-3 py-1.5 rounded-lg capitalize font-medium transition-colors ${
                      roleFilter === mode
                        ? 'bg-[#E85D04] text-white font-semibold'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {mode === 'all'
                      ? `All (${unifiedStudents.length})`
                      : mode === 'admins'
                      ? `Admins (${adminsList.length})`
                      : `Students (${Math.max(0, unifiedStudents.length - adminsList.length)})`}
                  </button>
                ))}
              </div>
            </div>

            {/* List */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] overflow-hidden">
              <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <h3 className="font-display font-bold text-sm text-slate-950 dark:text-white">
                  User Role Directory ({filteredProfiles.length})
                </h3>
                <span className="text-xs text-slate-400 font-mono">
                  Promoted users gain full access to review events, verifications, and site content
                </span>
              </div>

              {filteredProfiles.length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  No users found matching "{roleSearch}".
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800/60 max-h-[600px] overflow-y-auto">
                  {filteredProfiles.map((p) => {
                    const isSuperAdmin = p.username?.toLowerCase() === 'danielolorunlana' || p.uid === 'danielolorunlana';
                    const isUserAdmin = p.role === 'admin' || isSuperAdmin;
                    const isBusy = roleBusyUid === p.uid;

                    return (
                      <div
                        key={p.uid}
                        className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50 dark:hover:bg-slate-900/40 transition-colors"
                      >
                        <div className="flex items-center gap-3">
                          <img
                            src={p.avatarUrl || `https://api.dicebear.com/7.x/shapes/svg?seed=${encodeURIComponent(p.username)}`}
                            alt={p.fullName}
                            className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                          />
                          <div>
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-semibold text-xs text-slate-900 dark:text-white">
                                {p.fullName}
                              </span>
                              <Link
                                to={`/u/${p.username}`}
                                className="font-mono text-xs text-slate-400 hover:text-[#E85D04]"
                              >
                                @{p.username}
                              </Link>
                              {isSuperAdmin ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30">
                                  <ShieldCheck className="w-3 h-3" /> SUPER ADMIN
                                </span>
                              ) : isUserAdmin ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#E85D04]/15 text-[#E85D04] border border-[#E85D04]/30">
                                  <Shield className="w-3 h-3" /> ADMIN
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-medium bg-slate-100 dark:bg-slate-800 text-slate-500 border border-slate-200 dark:border-slate-700">
                                  STUDENT
                                </span>
                              )}
                              {p.verifiedStudent && (
                                <span title="Verified Nigerian Engineering Student" className="inline-flex">
                                  <BadgeCheck className="w-3.5 h-3.5 text-emerald-500" />
                                </span>
                              )}
                            </div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                              {p.university || 'Nigerian University'} · {p.discipline || 'Engineering'} · {p.level || '100L'}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 self-end sm:self-center">
                          <Link
                            to={`/u/${p.username}`}
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 hover:border-[#E85D04] hover:text-[#E85D04] transition-colors"
                          >
                            View Profile
                          </Link>

                          {isSuperAdmin ? (
                            <span className="px-3 py-1.5 text-xs font-mono text-slate-400 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
                              Protected
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleUserAdminRole(p.uid, p.username, p.role)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer ${
                                isUserAdmin
                                  ? 'border border-rose-500/30 bg-rose-500/10 text-rose-500 hover:bg-rose-500/20'
                                  : 'bg-[#E85D04] text-white hover:bg-[#d15203]'
                              }`}
                            >
                              <Shield className="w-3.5 h-3.5" />
                              {isBusy
                                ? 'Updating...'
                                : isUserAdmin
                                ? 'Revoke Admin'
                                : 'Make Admin'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </div>
  );
}
