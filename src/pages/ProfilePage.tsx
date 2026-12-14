import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  Award,
  BadgeCheck,
  Calendar,
  Camera,
  Clock,
  Download,
  Edit3,
  Globe,
  LogOut,
  Mail,
  QrCode,
  Settings,
  Shield,
  ShieldCheck,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  CommunityPost,
  EngineeringLevel,
  getConnectorTier,
  getReputationTier,
  ProfileDeletionRequest,
  StudentProfile,
} from '../types';
import { SEED_POSTS, SEED_PROFILES } from '../data/seedData';
import { CommunityShell } from '../components/community/CommunityShell';
import { Avatar } from '../components/ui/Avatar';
import { PostCard } from '../components/community/PostCard';
import { ImageCropModal, CropMode } from '../components/community/ImageCropModal';
import { compressImageFile, uploadProfileOrCoverImage, useResolvedMediaUrl } from '../lib/imageUtils';
import { downloadDataUrl, generateBrandedQR } from '../lib/qrUtils';
import { ENGINEERING_DISCIPLINES, LEVELS, isNigerianAcademicEmail } from '../data/universities';

export function ProfilePage() {
  const { username } = useParams<{ username: string }>();
  const {
    firebaseUser,
    userPrivate,
    profile: myProfile,
    isAdmin,
    isEmailVerified,
    requireVerifiedEmail,
    updateMyProfile,
    logout,
  } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [viewedProfile, setViewedProfile] = useState<StudentProfile | null>(null);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<'posts' | 'media' | 'settings'>('posts');
  const [isFollowing, setIsFollowing] = useState(false);
  const [followsMe, setFollowsMe] = useState(false);
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());

  // Modals
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [profileQrUrl, setProfileQrUrl] = useState('');
  const [editOpen, setEditOpen] = useState(false);
  const [cropModalMode, setCropModalMode] = useState<CropMode | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);
  const [followListType, setFollowListType] = useState<'followers' | 'following' | null>(null);
  const [followProfiles, setFollowProfiles] = useState<StudentProfile[]>([]);

  // Edit form
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editWebsite, setEditWebsite] = useState('');
  const [editDiscipline, setEditDiscipline] = useState('');
  const [editLevel, setEditLevel] = useState<EngineeringLevel>('300L');

  // Green verified badge application modal
  const [verifyBadgeOpen, setVerifyBadgeOpen] = useState(false);
  const [verifyMethod, setVerifyMethod] = useState<'school_email' | 'student_id'>('school_email');
  const [verifySchoolEmail, setVerifySchoolEmail] = useState('');
  const [verifyIdFile, setVerifyIdFile] = useState<File | null>(null);
  const [verifySubmitting, setVerifySubmitting] = useState(false);

  // Admin-approved profile deletion request state
  const [deletionRequest, setDeletionRequest] = useState<ProfileDeletionRequest | null>(null);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteReason, setDeleteReason] = useState('');
  const [deleteConfirmChecked, setDeleteConfirmChecked] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const resolvedBannerUrl = useResolvedMediaUrl(viewedProfile?.bannerUrl);
  const isOwn = Boolean(firebaseUser && viewedProfile && firebaseUser.uid === viewedProfile.uid);
  const isViewedSuperAdmin = Boolean(
    viewedProfile &&
      (viewedProfile.username?.toLowerCase() === 'danielolorunlana' ||
        viewedProfile.uid === 'danielolorunlana')
  );

  useEffect(() => {
    if (!firebaseUser || !isOwn) {
      setDeletionRequest(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'deletionRequests', firebaseUser.uid),
      (snap) => {
        if (snap.exists()) {
          setDeletionRequest(snap.data() as ProfileDeletionRequest);
        } else {
          setDeletionRequest(null);
        }
      },
      (err) => {
        console.error('[ProfilePage] deletionRequests listener error:', err);
      }
    );
    return unsub;
  }, [firebaseUser, isOwn]);

  useEffect(() => {
    const clean = username?.toLowerCase() || '';
    if (!clean) return;
    setLoading(true);

    const load = async () => {
      try {
        const claimSnap = await getDoc(doc(db, 'usernames', clean));
        if (claimSnap.exists()) {
          const uid = claimSnap.data().uid as string;
          const profSnap = await getDoc(doc(db, 'profiles', uid));
          if (profSnap.exists()) {
            const p = profSnap.data() as StudentProfile;
            setViewedProfile(p);
            const postSnap = await getDocs(
              query(
                collection(db, 'posts'),
                where('visibility', '==', 'public'),
                where('authorId', '==', uid),
                limit(40)
              )
            );
            setPosts(
              postSnap.docs
                .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityPost, 'id'>) }))
                .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
            );
            setLoading(false);
            return;
          }
        }
      } catch {
        // fallback to seed profiles
      }

      const seed = SEED_PROFILES.find((s) => s.username.toLowerCase() === clean) || null;
      setViewedProfile(seed);
      setPosts(seed ? SEED_POSTS.filter((p) => p.authorUsername === seed.username) : []);
      setLoading(false);
    };

    void load();
  }, [username]);

  useEffect(() => {
    setBannerFailed(false);
  }, [viewedProfile?.bannerUrl]);

  useEffect(() => {
    if (!firebaseUser || !viewedProfile || viewedProfile.uid.startsWith('seed_')) {
      setIsFollowing(false);
      setFollowsMe(false);
      return;
    }
    Promise.all([
      getDoc(doc(db, 'follows', `${firebaseUser.uid}_${viewedProfile.uid}`)),
      getDoc(doc(db, 'follows', `${viewedProfile.uid}_${firebaseUser.uid}`)),
    ])
      .then(([s1, s2]) => {
        setIsFollowing(s1.exists());
        setFollowsMe(s2.exists());
      })
      .catch(() => {});
  }, [firebaseUser, viewedProfile]);

  useEffect(() => {
    if (!viewedProfile) return;
    setEditName(viewedProfile.fullName);
    setEditBio(viewedProfile.bio || '');
    setEditWebsite(viewedProfile.website || '');
    setEditDiscipline(viewedProfile.discipline);
    setEditLevel(viewedProfile.level);
  }, [viewedProfile]);

  useEffect(() => {
    const requestedTab = searchParams.get('tab');
    if (requestedTab === 'settings' && isOwn) {
      setTab('settings');
    } else if (requestedTab === 'media') {
      setTab('media');
    } else if (!requestedTab) {
      setTab('posts');
    }
  }, [searchParams, isOwn]);

  const selectTab = (nextTab: 'posts' | 'media' | 'settings') => {
    setTab(nextTab);
    if (nextTab === 'posts') {
      searchParams.delete('tab');
      setSearchParams(searchParams, { replace: true });
    } else {
      setSearchParams({ tab: nextTab }, { replace: true });
    }
  };

  const openQrModal = async () => {
    if (!viewedProfile) return;
    setQrModalOpen(true);
    const link = `${window.location.origin}/u/${viewedProfile.username}`;
    const url = await generateBrandedQR(link, {
      size: 360,
      label: `@${viewedProfile.username.toUpperCase()} · ${viewedProfile.universityShort || 'NIGINE'}`,
    });
    setProfileQrUrl(url);
  };

  const openEditModal = () => {
    if (!viewedProfile) return;
    setEditName(viewedProfile.fullName);
    setEditBio(viewedProfile.bio || '');
    setEditWebsite(viewedProfile.website || '');
    setEditDiscipline(viewedProfile.discipline);
    setEditLevel(viewedProfile.level);
    setEditOpen(true);
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await updateMyProfile({
        fullName: editName.trim(),
        bio: editBio.trim(),
        website: editWebsite.trim(),
        discipline: editDiscipline,
        level: editLevel,
      });
      setViewedProfile((prev) =>
        prev
          ? {
              ...prev,
              fullName: editName.trim(),
              bio: editBio.trim(),
              website: editWebsite.trim(),
              discipline: editDiscipline,
              level: editLevel,
            }
          : prev
      );
      setEditOpen(false);
      toast('Profile updated.', 'success');
    } catch {
      toast('Could not update profile.', 'error');
    }
  };

  const handleImageCropSave = async (blob: Blob, onProgress: (pct: number) => void) => {
    if (!firebaseUser || !cropModalMode) {
      throw new Error('Please sign in to upload photos.');
    }
    const isCover = cropModalMode === 'cover';
    const { url } = await uploadProfileOrCoverImage(
      firebaseUser.uid,
      isCover ? 'cover' : 'avatar',
      blob,
      onProgress
    );

    if (isCover) {
      await updateMyProfile({ bannerUrl: url });
      setBannerFailed(false);
      setViewedProfile((prev) => (prev ? { ...prev, bannerUrl: url } : prev));
      toast('Cover picture updated!', 'success');
    } else {
      await updateMyProfile({ avatarUrl: url });
      setViewedProfile((prev) => (prev ? { ...prev, avatarUrl: url } : prev));
      toast('Profile picture updated!', 'success');
    }
  };

  const handleSubmitDeletionRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !viewedProfile || !deleteConfirmChecked) return;
    if (isViewedSuperAdmin) {
      toast('Primary Super Admin profile cannot be deleted.', 'error');
      return;
    }
    setDeleteBusy(true);
    const now = new Date().toISOString();
    const cleanReason = deleteReason.trim().slice(0, 600);
    const payload: Record<string, unknown> = {
      uid: firebaseUser.uid,
      username: viewedProfile.username.slice(0, 40),
      fullName: viewedProfile.fullName.slice(0, 80),
      email: (firebaseUser.email || `${viewedProfile.username}@student.nigine.ng`).slice(0, 200),
      university: (viewedProfile.university || '').slice(0, 140),
      status: 'pending',
      createdAt: deletionRequest?.createdAt || now,
      updatedAt: now,
    };
    if (cleanReason) {
      payload.reason = cleanReason;
    }
    try {
      await setDoc(doc(db, 'deletionRequests', firebaseUser.uid), payload);
      setDeleteModalOpen(false);
      setDeleteReason('');
      setDeleteConfirmChecked(false);
      toast('Deletion request submitted for administrator review.', 'success');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || 'unknown';
      console.error('[ProfilePage] Failed to submit deletion request:', code, err);
      toast('Could not submit deletion request. Please try again.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleCancelDeletionRequest = async () => {
    if (!firebaseUser || deletionRequest?.status !== 'pending') return;
    setDeleteBusy(true);
    try {
      await deleteDoc(doc(db, 'deletionRequests', firebaseUser.uid));
      toast('Profile deletion request cancelled.', 'info');
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || 'unknown';
      console.error('[ProfilePage] Failed to cancel deletion request:', code, err);
      toast('Could not cancel deletion request right now.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleAdminSelfVerify = async () => {
    if (!firebaseUser || !viewedProfile || !isAdmin) return;
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'profiles', viewedProfile.uid), {
        verifiedStudent: true,
        updatedAt: now,
      });
      await setDoc(
        doc(db, 'users', viewedProfile.uid),
        { verificationStatus: 'approved', updatedAt: now },
        { merge: true }
      );
      setViewedProfile((prev) => (prev ? { ...prev, verifiedStudent: true } : prev));
      toast('Green verification badge activated on your profile!', 'success');
    } catch {
      toast('Could not activate verification badge right now.', 'error');
    }
  };

  const handleToggleAdminRole = async () => {
    if (!firebaseUser || !viewedProfile || !isAdmin) return;
    if (viewedProfile.username?.toLowerCase() === 'danielolorunlana' || viewedProfile.uid === 'danielolorunlana') {
      toast('The primary Super Admin cannot be demoted.', 'error');
      return;
    }
    const isCurrentlyAdmin = viewedProfile.role === 'admin';
    const nextRole = isCurrentlyAdmin ? 'student' : 'admin';
    if (
      !confirm(
        `Are you sure you want to ${isCurrentlyAdmin ? 'revoke admin permissions from' : 'grant Administrator permissions to'} @${viewedProfile.username}?`
      )
    ) {
      return;
    }
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(db, 'users', viewedProfile.uid), {
        role: nextRole,
        updatedAt: now,
      });
      await updateDoc(doc(db, 'profiles', viewedProfile.uid), {
        role: nextRole,
        updatedAt: now,
      });
      await setDoc(doc(db, 'notifications', `admin_${viewedProfile.uid}_${Date.now()}`), {
        recipientUid: viewedProfile.uid,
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
      setViewedProfile((prev) => (prev ? { ...prev, role: nextRole } : prev));
      toast(
        isCurrentlyAdmin
          ? `@${viewedProfile.username} is now a Student.`
          : `@${viewedProfile.username} has been promoted to Administrator!`,
        'success'
      );
    } catch {
      toast('Could not update admin role status.', 'error');
    }
  };

  const handleSubmitBadgeApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !viewedProfile) return;
    if (verifyMethod === 'school_email' && !isNigerianAcademicEmail(verifySchoolEmail)) {
      toast('Enter a valid Nigerian academic email ending in .edu.ng (or .uniben.edu).', 'error');
      return;
    }
    if (verifyMethod === 'student_id' && !verifyIdFile) {
      toast('Attach a clear photo of your student ID card.', 'error');
      return;
    }

    setVerifySubmitting(true);
    try {
      const now = new Date().toISOString();
      let idPhotoUrl = '';
      if (verifyMethod === 'student_id' && verifyIdFile) {
        const compressed = await compressImageFile(verifyIdFile, 960, 0.72);
        const uploaded = await uploadProfileOrCoverImage(
          firebaseUser.uid,
          'student_id',
          compressed
        );
        idPhotoUrl = uploaded.url;
      }

      await setDoc(
        doc(db, 'verification_requests', firebaseUser.uid),
        {
          uid: firebaseUser.uid,
          fullName: viewedProfile.fullName,
          username: viewedProfile.username,
          university: viewedProfile.university,
          method: verifyMethod,
          schoolEmail: verifyMethod === 'school_email' ? verifySchoolEmail.trim() : '',
          idPhotoUrl,
          status: 'pending',
          createdAt: now,
        },
        { merge: true }
      );
      await updateDoc(doc(db, 'users', firebaseUser.uid), {
        verificationStatus: 'pending',
        updatedAt: now,
      });
      setVerifyBadgeOpen(false);
      setVerifyIdFile(null);
      toast('Verification request submitted! An admin will review it shortly.', 'success');
    } catch {
      toast('Could not submit verification request. Try again.', 'error');
    } finally {
      setVerifySubmitting(false);
    }
  };

  const handleFollowToggle = async () => {
    if (!firebaseUser || !myProfile || !viewedProfile) {
      navigate('/login');
      return;
    }
    if (!requireVerifiedEmail('follow students')) return;
    const next = !isFollowing;
    setIsFollowing(next);
    setViewedProfile((p) =>
      p ? { ...p, followersCount: Math.max(0, p.followersCount + (next ? 1 : -1)) } : p
    );

    if (viewedProfile.uid.startsWith('seed_')) return;

    const edgeId = `${firebaseUser.uid}_${viewedProfile.uid}`;
    const now = new Date().toISOString();
    try {
      if (next) {
        await setDoc(doc(db, 'follows', edgeId), {
          followerUid: firebaseUser.uid,
          followingUid: viewedProfile.uid,
          createdAt: now,
        });
        await updateDoc(doc(db, 'profiles', viewedProfile.uid), { followersCount: increment(1), updatedAt: now });
        await updateDoc(doc(db, 'profiles', firebaseUser.uid), { followingCount: increment(1), updatedAt: now });
      } else {
        await deleteDoc(doc(db, 'follows', edgeId));
        await updateDoc(doc(db, 'profiles', viewedProfile.uid), { followersCount: increment(-1), updatedAt: now });
        await updateDoc(doc(db, 'profiles', firebaseUser.uid), { followingCount: increment(-1), updatedAt: now });
      }
    } catch {
      setIsFollowing(!next);
      toast('Could not update follow status.', 'error');
    }
  };

  const openFollowList = async (type: 'followers' | 'following') => {
    if (!viewedProfile) return;
    setFollowListType(type);
    if (viewedProfile.uid.startsWith('seed_')) {
      setFollowProfiles(SEED_PROFILES.filter((p) => p.uid !== viewedProfile.uid).slice(0, 4));
      return;
    }
    try {
      const field = type === 'followers' ? 'followingUid' : 'followerUid';
      const targetField = type === 'followers' ? 'followerUid' : 'followingUid';
      const snap = await getDocs(query(collection(db, 'follows'), where(field, '==', viewedProfile.uid), limit(30)));
      const uids = snap.docs.map((d) => d.data()[targetField] as string);
      const list = await Promise.all(
        uids.map(async (u) => {
          const p = await getDoc(doc(db, 'profiles', u));
          return p.exists() ? (p.data() as StudentProfile) : null;
        })
      );
      setFollowProfiles(list.filter((p): p is StudentProfile => Boolean(p)));
    } catch {
      setFollowProfiles([]);
    }
  };

  if (loading) {
    return (
      <CommunityShell>
        <div className="p-10 text-center text-sm text-slate-500">Loading profile...</div>
      </CommunityShell>
    );
  }

  if (!viewedProfile) {
    return (
      <CommunityShell>
        <div className="p-12 text-center space-y-3">
          <h1 className="font-display font-bold text-xl text-slate-950 dark:text-white">
            Student not found
          </h1>
          <p className="text-sm text-slate-500">No profile exists for @{username}.</p>
          <Link to="/community" className="text-xs font-semibold text-[#E85D04] hover:underline">
            Return to feed
          </Link>
        </div>
      </CommunityShell>
    );
  }

  const rep = getReputationTier(viewedProfile.starsReceived || 0);
  const connector = getConnectorTier(viewedProfile.referralsCount || 0);
  const displayPosts = tab === 'media' ? posts.filter((p) => p.images && p.images.length > 0) : posts;

  return (
    <CommunityShell>
      {/* Cover Banner with Default Engineering Blueprint Pattern & Broken-URL Fallback */}
      <div className="relative h-36 sm:h-44 bg-[#0D1117] blueprint-grid overflow-hidden">
        {resolvedBannerUrl && !bannerFailed ? (
          <img
            src={resolvedBannerUrl}
            alt="Profile cover"
            onError={() => setBannerFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <div
            aria-hidden="true"
            className="w-full h-full flex items-center justify-between px-6 opacity-35 select-none"
          >
            <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-[#E85D04]">
              NIGINE // {viewedProfile.universityShort || 'ENG'} · {viewedProfile.level}
            </div>
            <div className="w-24 h-24 rounded-full border border-dashed border-[#E85D04]/60 -mr-8" />
          </div>
        )}
        {isOwn && (
          <button
            type="button"
            onClick={() => setCropModalMode('cover')}
            className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-slate-950/80 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer hover:bg-[#E85D04] transition-colors"
          >
            <Camera className="w-3.5 h-3.5" /> Cover
          </button>
        )}
      </div>

      {/* Profile Header */}
      <div className="px-4 sm:px-6 pb-5 border-b border-slate-200 dark:border-slate-800">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between -mt-10 sm:-mt-12 mb-4 gap-3">
          <div className="relative self-start">
            <Avatar
              src={viewedProfile.avatarUrl}
              name={viewedProfile.fullName}
              size="xl"
              className="ring-4 ring-white dark:ring-[#10151D]"
            />
            {isOwn && (
              <button
                type="button"
                aria-label="Upload and crop profile picture"
                onClick={() => setCropModalMode('avatar')}
                className="absolute bottom-0 right-0 p-1.5 rounded-full bg-[#E85D04] text-white cursor-pointer shadow-md hover:bg-[#d15203]"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => void openQrModal()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:border-[#E85D04]"
            >
              <QrCode className="w-3.5 h-3.5" /> Share QR
            </button>
            {isOwn ? (
              <>
                <button
                  type="button"
                  onClick={openEditModal}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold hover:border-[#E85D04]"
                >
                  <Edit3 className="w-3.5 h-3.5" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('settings')}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    tab === 'settings'
                      ? 'border-[#E85D04] bg-[#E85D04]/10 text-[#E85D04]'
                      : 'border-slate-300 dark:border-slate-700 hover:border-[#E85D04]'
                  }`}
                >
                  <Settings className="w-3.5 h-3.5" /> Settings
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    toast('Signed out.', 'info');
                    await logout();
                  }}
                  aria-label="Sign out"
                  className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-500 hover:text-rose-500 ml-auto sm:ml-0"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </>
            ) : (
              <>
                {isFollowing && followsMe && !viewedProfile.uid.startsWith('seed_') && (
                  <Link
                    to={`/community/messages?to=${encodeURIComponent(viewedProfile.uid)}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-[#E85D04]"
                  >
                    <Mail className="w-3.5 h-3.5" /> Message
                  </Link>
                )}
                {isAdmin && !viewedProfile.uid.startsWith('seed_') && (
                  <button
                    type="button"
                    onClick={() => void handleToggleAdminRole()}
                    title={viewedProfile.role === 'admin' ? 'Revoke Admin permissions' : 'Promote to Admin'}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                      viewedProfile.role === 'admin'
                        ? 'border border-amber-500/40 text-amber-600 dark:text-amber-400 bg-amber-500/10 hover:bg-amber-500/20'
                        : 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[#E85D04] hover:text-[#E85D04]'
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    {viewedProfile.role === 'admin' ? 'Revoke Admin' : 'Make Admin'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleFollowToggle()}
                  className={`rounded-lg px-4 py-2 text-xs font-semibold transition-colors ${
                    isFollowing
                      ? 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                      : 'bg-[#E85D04] text-white hover:bg-[#d15203]'
                  }`}
                >
                  {isFollowing ? 'Following' : 'Follow'}
                </button>
              </>
            )}
          </div>
        </div>

        <div className="space-y-2.5 min-w-0">
          <div className="min-w-0">
            <h1 className="font-display font-extrabold text-xl sm:text-2xl text-slate-950 dark:text-white flex flex-wrap items-center gap-1.5 break-words">
              <span>{viewedProfile.fullName}</span>
              {viewedProfile.verifiedStudent && (
                <BadgeCheck className="w-5 h-5 text-emerald-500 shrink-0" aria-label="Verified student" />
              )}
              {viewedProfile.username?.toLowerCase() === 'danielolorunlana' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/15 text-amber-500 border border-amber-500/30">
                  <ShieldCheck className="w-3 h-3" /> SUPER ADMIN
                </span>
              ) : viewedProfile.role === 'admin' ? (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#E85D04]/15 text-[#E85D04] border border-[#E85D04]/30">
                  <Shield className="w-3 h-3" /> ADMIN
                </span>
              ) : null}
            </h1>
            <p className="font-mono text-xs text-slate-500 break-words mt-0.5">
              @{viewedProfile.username} · {viewedProfile.university} · {viewedProfile.discipline} · {viewedProfile.level}
            </p>
          </div>

          {/* Reputation & Connector Status Line */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs font-mono">
            <span className="inline-flex items-center gap-1.5 font-semibold text-[#E85D04]">
              <Star className="w-3.5 h-3.5 fill-[#E85D04]" />
              {rep.tier} ({viewedProfile.starsReceived} stars)
            </span>
            {connector.tier !== 'None' && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-600 dark:text-emerald-400">
                <Award className="w-3.5 h-3.5" />
                {connector.tier}
              </span>
            )}
            {viewedProfile.verifiedStudent ? (
              <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                <ShieldCheck className="w-3.5 h-3.5" /> Verified student
              </span>
            ) : isOwn ? (
              isAdmin ? (
                <button
                  type="button"
                  onClick={() => void handleAdminSelfVerify()}
                  className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-semibold"
                >
                  <BadgeCheck className="w-3.5 h-3.5" /> Activate green badge
                </button>
              ) : userPrivate?.verificationStatus === 'pending' ? (
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                  <ShieldCheck className="w-3.5 h-3.5" /> Badge review pending
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (firebaseUser?.email && isNigerianAcademicEmail(firebaseUser.email)) {
                      setVerifySchoolEmail(firebaseUser.email);
                    }
                    setVerifyBadgeOpen(true);
                  }}
                  className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 hover:underline font-semibold"
                >
                  <BadgeCheck className="w-3.5 h-3.5" /> Get verified badge
                </button>
              )
            ) : null}
          </div>

          {viewedProfile.bio && (
            <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
              {viewedProfile.bio}
            </p>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
            {viewedProfile.website && (
              <a
                href={viewedProfile.website.startsWith('http') ? viewedProfile.website : `https://${viewedProfile.website}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[#E85D04] hover:underline break-all"
              >
                <Globe className="w-3.5 h-3.5 shrink-0" /> {viewedProfile.website.replace(/^https?:\/\//, '')}
              </a>
            )}
            <span className="inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5" />
              Joined {new Date(viewedProfile.joinedAt).toLocaleDateString('en-NG', { month: 'short', year: 'numeric' })}
            </span>
          </div>

          <div className="flex items-center gap-5 pt-1 text-xs">
            <button type="button" onClick={() => void openFollowList('following')} className="hover:underline">
              <strong className="font-mono text-slate-950 dark:text-white">{viewedProfile.followingCount}</strong>{' '}
              <span className="text-slate-500">Following</span>
            </button>
            <button type="button" onClick={() => void openFollowList('followers')} className="hover:underline">
              <strong className="font-mono text-slate-950 dark:text-white">{viewedProfile.followersCount}</strong>{' '}
              <span className="text-slate-500">Followers</span>
            </button>
          </div>

          {isOwn && deletionRequest?.status === 'pending' && (
            <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  Profile deletion request pending admin approval
                </p>
                {deletionRequest.reason && (
                  <p className="text-slate-600 dark:text-slate-300">
                    Reason: {deletionRequest.reason}
                  </p>
                )}
              </div>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => void handleCancelDeletionRequest()}
                className="rounded-lg border border-amber-500/50 px-3 py-1.5 font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 disabled:opacity-50 shrink-0"
              >
                {deleteBusy ? 'Cancelling...' : 'Cancel Request'}
              </button>
            </div>
          )}

          {isOwn && deletionRequest?.status === 'rejected' && (
            <div className="mt-3 rounded-xl border border-rose-500/30 bg-rose-500/5 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
              <div className="space-y-0.5">
                <p className="font-semibold text-rose-600 dark:text-rose-400">
                  Your previous profile deletion request was declined by an administrator.
                </p>
                {deletionRequest.adminNote && (
                  <p className="text-slate-600 dark:text-slate-300">
                    Admin note: {deletionRequest.adminNote}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setDeleteReason('');
                  setDeleteConfirmChecked(false);
                  setDeleteModalOpen(true);
                }}
                className="rounded-lg border border-rose-500/40 px-3 py-1.5 font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 shrink-0"
              >
                Request Again
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="flex overflow-x-auto border-b border-slate-200 dark:border-slate-800">
        {(['posts', 'media', ...(isOwn ? (['settings'] as const) : [])] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => selectTab(t)}
            className={`flex-1 min-w-[96px] px-3 py-3 text-[11px] sm:text-xs font-display font-bold uppercase tracking-wider whitespace-nowrap border-b-2 transition-colors ${
              tab === t
                ? 'border-[#E85D04] text-slate-950 dark:text-white'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            {t === 'settings' ? 'Profile Settings' : t}
          </button>
        ))}
      </div>

      {tab === 'settings' && isOwn ? (
        <div className="p-4 sm:p-6 space-y-5">
          {/* Section 1: Edit Profile Details */}
          <form
            onSubmit={handleSaveEdit}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 sm:p-5 space-y-4"
          >
            <div>
              <h2 className="font-display font-bold text-base text-slate-950 dark:text-white inline-flex items-center gap-2">
                <Settings className="w-4 h-4 text-[#E85D04]" /> Profile Settings
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Update your public engineering profile details shown across posts and peer discovery.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-semibold sm:col-span-2">
                Full Name
                <input
                  type="text"
                  required
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </label>

              <label className="block text-xs font-semibold">
                Discipline
                <select
                  value={editDiscipline}
                  onChange={(e) => setEditDiscipline(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-2 text-xs"
                >
                  {ENGINEERING_DISCIPLINES.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-semibold">
                Academic Level
                <select
                  value={editLevel}
                  onChange={(e) => setEditLevel(e.target.value as EngineeringLevel)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-2 text-xs"
                >
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </label>

              <label className="block text-xs font-semibold sm:col-span-2">
                Bio
                <textarea
                  rows={3}
                  maxLength={240}
                  value={editBio}
                  onChange={(e) => setEditBio(e.target.value)}
                  placeholder="Share your engineering focus, lab projects, or campus club..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </label>

              <label className="block text-xs font-semibold sm:col-span-2">
                Portfolio / GitHub URL
                <input
                  type="text"
                  value={editWebsite}
                  onChange={(e) => setEditWebsite(e.target.value)}
                  placeholder="https://github.com/..."
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
                />
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className="w-full sm:w-auto rounded-lg bg-[#E85D04] px-4 py-2.5 sm:py-2 text-xs font-semibold text-white hover:bg-[#d15203]"
              >
                Save Profile Settings
              </button>
            </div>
          </form>

          {/* Section 2: Verification & Badges */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 sm:p-5 space-y-3">
            <h3 className="font-display font-bold text-sm text-slate-950 dark:text-white">
              Verification &amp; Account Security
            </h3>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">Email Verification</p>
                <p className="text-[11px] text-slate-500">
                  {isEmailVerified
                    ? 'Verified — posting, messaging, and invites enabled.'
                    : 'Unverified — verify to unlock posting, messaging, and invites.'}
                </p>
              </div>
              {isEmailVerified ? (
                <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 self-start sm:self-auto">
                  Verified
                </span>
              ) : (
                <Link
                  to="/verify-email"
                  className="rounded-md bg-[#E85D04] px-3 py-1.5 text-[11px] font-semibold text-white shrink-0 self-start sm:self-auto"
                >
                  Verify Email
                </Link>
              )}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-xs">
              <div>
                <p className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1">
                  <BadgeCheck className="w-3.5 h-3.5 text-emerald-500" /> Green Verified Badge
                </p>
                <p className="text-[11px] text-slate-500">
                  {viewedProfile.verifiedStudent
                    ? 'Active on your profile and posts.'
                    : userPrivate?.verificationStatus === 'pending'
                      ? 'Submitted — waiting for admin approval.'
                      : 'Verify your .edu.ng email or campus ID card.'}
                </p>
              </div>
              {viewedProfile.verifiedStudent ? (
                <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 self-start sm:self-auto">
                  Active
                </span>
              ) : isAdmin ? (
                <button
                  type="button"
                  onClick={() => void handleAdminSelfVerify()}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white shrink-0 self-start sm:self-auto"
                >
                  Activate
                </button>
              ) : userPrivate?.verificationStatus === 'pending' ? (
                <span className="font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400 shrink-0 self-start sm:self-auto">
                  Pending
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setVerifyBadgeOpen(true)}
                  className="rounded-md bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white shrink-0 self-start sm:self-auto"
                >
                  Apply
                </button>
              )}
            </div>
          </div>

          {/* Section 3: Profile Deletion (Admin Approval Required) */}
          <div className="rounded-2xl border border-rose-500/30 bg-rose-500/5 p-4 sm:p-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display font-bold text-sm text-rose-700 dark:text-rose-300 inline-flex items-center gap-1.5">
                  <Trash2 className="w-4 h-4" /> Delete Profile
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 leading-relaxed">
                  Request permanent deletion of your profile (<strong className="font-mono">@{viewedProfile.username}</strong>), private settings, and verification record. An Administrator must approve your request before your profile is removed.
                </p>
              </div>
            </div>

            {isViewedSuperAdmin ? (
              <p className="text-xs font-mono text-slate-500">
                Primary Super Admin profile is protected and cannot be deleted.
              </p>
            ) : deletionRequest?.status === 'pending' ? (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5">
                  <p className="font-semibold text-amber-700 dark:text-amber-300 inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" /> Request submitted — awaiting administrator approval
                  </p>
                  {deletionRequest.reason && (
                    <p className="text-slate-600 dark:text-slate-300 break-words">
                      Reason: {deletionRequest.reason}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  disabled={deleteBusy}
                  onClick={() => void handleCancelDeletionRequest()}
                  className="w-full sm:w-auto rounded-lg border border-amber-500/50 px-3 py-2 sm:py-1.5 font-semibold text-amber-700 dark:text-amber-300 hover:bg-amber-500/15 disabled:opacity-50 shrink-0"
                >
                  {deleteBusy ? 'Cancelling...' : 'Cancel Request'}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {deletionRequest?.status === 'rejected' && (
                  <div className="rounded-lg border border-rose-500/30 bg-white/60 dark:bg-[#0D1117]/60 p-3 text-xs space-y-0.5">
                    <p className="font-semibold text-rose-600 dark:text-rose-400">
                      Previous request declined by an administrator.
                    </p>
                    {deletionRequest.adminNote && (
                      <p className="text-slate-600 dark:text-slate-300 break-words">
                        Admin note: {deletionRequest.adminNote}
                      </p>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setDeleteReason('');
                    setDeleteConfirmChecked(false);
                    setDeleteModalOpen(true);
                  }}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2.5 sm:py-2 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Request Profile Deletion
                </button>
              </div>
            )}
          </div>
        </div>
      ) : displayPosts.length === 0 ? (
        <div className="p-10 text-center text-sm text-slate-500">
          No {tab} shared yet.
        </div>
      ) : (
        displayPosts.map((p) => (
          <PostCard
            key={p.id}
            post={p}
            isStarred={starredIds.has(p.id)}
            onStarToggle={(postItem, next) =>
              setStarredIds((prev) => {
                const s = new Set(prev);
                if (next) s.add(postItem.id);
                else s.delete(postItem.id);
                return s;
              })
            }
          />
        ))
      )}

      {/* Share My Profile QR Modal */}
      {qrModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setQrModalOpen(false)}
          className="fixed inset-0 z-[105] bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 text-center space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
                Share Profile QR
              </h2>
              <button type="button" onClick={() => setQrModalOpen(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            {profileQrUrl && (
              <img
                src={profileQrUrl}
                alt={`Profile QR for @${viewedProfile.username}`}
                className="w-60 mx-auto rounded-xl border border-slate-200 dark:border-slate-700"
              />
            )}
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(`${window.location.origin}/u/${viewedProfile.username}`);
                  toast('Profile URL copied.', 'success');
                }}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold"
              >
                Copy Link
              </button>
              {profileQrUrl && (
                <button
                  type="button"
                  onClick={() => downloadDataUrl(profileQrUrl, `nigine-${viewedProfile.username}.png`)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-3.5 py-2 text-xs font-semibold text-white"
                >
                  <Download className="w-3.5 h-3.5" /> Download PNG
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Followers / Following Modal */}
      {followListType && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setFollowListType(null)}
          className="fixed inset-0 z-[105] bg-slate-950/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 space-y-4 max-h-[70vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base capitalize text-slate-950 dark:text-white">
                {followListType}
              </h2>
              <button type="button" onClick={() => setFollowListType(null)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            {followProfiles.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">No accounts to display yet.</p>
            ) : (
              <div className="space-y-3">
                {followProfiles.map((p) => (
                  <Link
                    key={p.uid}
                    to={`/u/${p.username}`}
                    onClick={() => setFollowListType(null)}
                    className="flex items-center gap-3 p-2 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <Avatar src={p.avatarUrl} name={p.fullName} size="sm" />
                    <div>
                      <p className="text-sm font-bold text-slate-950 dark:text-white">{p.fullName}</p>
                      <p className="text-xs font-mono text-slate-500">
                        @{p.username} · {p.universityShort}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {editOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setEditOpen(false)}
          className="fixed inset-0 z-[105] bg-slate-950/75 flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSaveEdit}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-950 dark:text-white">
                Edit Profile
              </h2>
              <button type="button" onClick={() => setEditOpen(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block text-xs font-semibold">
              Full Name
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </label>
            <label className="block text-xs font-semibold">
              Bio
              <textarea
                rows={3}
                maxLength={240}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block text-xs font-semibold">
                Discipline
                <select
                  value={editDiscipline}
                  onChange={(e) => setEditDiscipline(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2 py-2 text-xs"
                >
                  {ENGINEERING_DISCIPLINES.map((d) => (
                    <option key={d} value={d}>{d}</option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-semibold">
                Level
                <select
                  value={editLevel}
                  onChange={(e) => setEditLevel(e.target.value as EngineeringLevel)}
                  className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2 py-2 text-xs"
                >
                  {LEVELS.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block text-xs font-semibold">
              Portfolio / GitHub URL
              <input
                type="text"
                value={editWebsite}
                onChange={(e) => setEditWebsite(e.target.value)}
                placeholder="https://github.com/..."
                className="mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </label>
            <button
              type="submit"
              className="w-full rounded-lg bg-[#E85D04] py-2.5 text-xs font-semibold text-white hover:bg-[#d15203]"
            >
              Save Changes
            </button>

            <div className="pt-4 mt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">Email Verification</p>
                  <p className="text-[11px] text-slate-500">
                    {isEmailVerified
                      ? 'Verified — posting, messaging, and invites enabled.'
                      : 'Unverified — verify to unlock posting, messaging, and invites.'}
                  </p>
                </div>
                {isEmailVerified ? (
                  <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 self-start sm:self-auto">
                    Verified
                  </span>
                ) : (
                  <Link
                    to="/verify-email"
                    onClick={() => setEditOpen(false)}
                    className="rounded-md bg-[#E85D04] px-2.5 py-1 text-[11px] font-semibold text-white shrink-0 self-start sm:self-auto"
                  >
                    Verify
                  </Link>
                )}
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white inline-flex items-center gap-1">
                    <BadgeCheck className="w-3.5 h-3.5 text-emerald-500" /> Green Verified Badge
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {viewedProfile.verifiedStudent
                      ? 'Active on your profile and posts.'
                      : userPrivate?.verificationStatus === 'pending'
                        ? 'Submitted — waiting for admin approval.'
                        : 'Verify your .edu.ng email or campus ID card.'}
                  </p>
                </div>
                {viewedProfile.verifiedStudent ? (
                  <span className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0 self-start sm:self-auto">
                    Active
                  </span>
                ) : isAdmin ? (
                  <button
                    type="button"
                    onClick={() => {
                      setEditOpen(false);
                      void handleAdminSelfVerify();
                    }}
                    className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white shrink-0 self-start sm:self-auto"
                  >
                    Activate
                  </button>
                ) : userPrivate?.verificationStatus === 'pending' ? (
                  <span className="font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400 shrink-0 self-start sm:self-auto">
                    Pending
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setEditOpen(false);
                      setVerifyBadgeOpen(true);
                    }}
                    className="rounded-md bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white shrink-0 self-start sm:self-auto"
                  >
                    Apply
                  </button>
                )}
              </div>

              <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 pt-1">
                Privacy &amp; Your Data
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                Your uploaded study notes, CBT attempts, SIWES tracker, and logbook entries are private to your account only.
              </p>

              {isViewedSuperAdmin ? (
                <p className="text-xs text-slate-500 italic">
                  Primary Super Admin profile cannot be deleted.
                </p>
              ) : deletionRequest?.status === 'pending' ? (
                <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-amber-700 dark:text-amber-300">
                    Deletion requested — awaiting admin approval
                  </span>
                  <button
                    type="button"
                    disabled={deleteBusy}
                    onClick={() => void handleCancelDeletionRequest()}
                    className="font-semibold text-amber-700 dark:text-amber-300 hover:underline shrink-0 self-start sm:self-auto disabled:opacity-50"
                  >
                    Cancel request
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setEditOpen(false);
                    setDeleteReason('');
                    setDeleteConfirmChecked(false);
                    setDeleteModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Request profile deletion (requires admin approval)
                </button>
              )}
            </div>
          </form>
        </div>
      )}

      {cropModalMode && (
        <ImageCropModal
          mode={cropModalMode}
          onCancel={() => setCropModalMode(null)}
          onSave={handleImageCropSave}
        />
      )}

      {verifyBadgeOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setVerifyBadgeOpen(false)}
          className="fixed inset-0 z-[105] bg-slate-950/75 flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitBadgeApplication}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base sm:text-lg text-slate-950 dark:text-white inline-flex items-center gap-2">
                <BadgeCheck className="w-5 h-5 text-emerald-500 shrink-0" />
                Apply for Green Verified Badge
              </h2>
              <button
                type="button"
                onClick={() => setVerifyBadgeOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Submit either your Nigerian institutional email (<code className="font-mono">.edu.ng</code>) or a photo of your student ID card. Once approved, the green badge appears next to your name across NIGINE.
            </p>

            <div className="flex flex-col sm:flex-row gap-2 text-xs">
              <button
                type="button"
                onClick={() => setVerifyMethod('school_email')}
                className={`flex-1 py-2 px-3 rounded-lg border font-semibold transition-colors ${
                  verifyMethod === 'school_email'
                    ? 'border-[#E85D04] bg-[#E85D04]/10 text-[#E85D04]'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Use .edu.ng email
              </button>
              <button
                type="button"
                onClick={() => setVerifyMethod('student_id')}
                className={`flex-1 py-2 px-3 rounded-lg border font-semibold transition-colors ${
                  verifyMethod === 'student_id'
                    ? 'border-[#E85D04] bg-[#E85D04]/10 text-[#E85D04]'
                    : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                }`}
              >
                Upload Student ID
              </button>
            </div>

            {verifyMethod === 'school_email' ? (
              <label className="block text-xs font-semibold">
                Institutional Email
                <input
                  type="email"
                  required
                  value={verifySchoolEmail}
                  onChange={(e) => setVerifySchoolEmail(e.target.value)}
                  placeholder="yourname@unilag.edu.ng"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                />
              </label>
            ) : (
              <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-400 dark:border-slate-700 p-5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer hover:border-[#E85D04]">
                <Upload className="w-4 h-4 shrink-0" />
                <span className="truncate">{verifyIdFile ? verifyIdFile.name : 'Choose clear photo of your campus ID card'}</span>
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setVerifyIdFile(e.target.files?.[0] || null)}
                />
              </label>
            )}

            <button
              type="submit"
              disabled={verifySubmitting}
              className="w-full rounded-lg bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {verifySubmitting ? 'Submitting request...' : 'Submit for Green Badge Review'}
            </button>
          </form>
        </div>
      )}

      {deleteModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setDeleteModalOpen(false)}
          className="fixed inset-0 z-[105] bg-slate-950/75 flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSubmitDeletionRequest}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base sm:text-lg text-slate-950 dark:text-white inline-flex items-center gap-2">
                <AlertTriangle className="w-5 h-5 text-rose-500 shrink-0" />
                Request Profile Deletion
              </h2>
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Profile deletions require administrator review. Once approved by an admin, your public profile (<strong className="font-mono">@{viewedProfile.username}</strong>), private settings, and verification record will be permanently removed.
            </p>

            <label className="block text-xs font-semibold text-slate-800 dark:text-slate-200">
              Reason for leaving (optional)
              <textarea
                rows={3}
                maxLength={600}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Tell the admin team why you would like your profile removed..."
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm font-normal"
              />
            </label>

            <label className="flex items-start gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={deleteConfirmChecked}
                onChange={(e) => setDeleteConfirmChecked(e.target.checked)}
                className="mt-0.5 rounded border-slate-400 text-rose-600 focus:ring-rose-500 shrink-0"
              />
              <span>
                I understand that once an administrator approves this request, my profile cannot be restored and I can cancel this request anytime while it is pending.
              </span>
            </label>

            <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                className="w-full sm:w-auto rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 sm:py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!deleteConfirmChecked || deleteBusy}
                className="w-full sm:w-auto rounded-lg bg-rose-600 px-4 py-2.5 sm:py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {deleteBusy ? 'Submitting...' : 'Submit Deletion Request'}
              </button>
            </div>
          </form>
        </div>
      )}
    </CommunityShell>
  );
}
