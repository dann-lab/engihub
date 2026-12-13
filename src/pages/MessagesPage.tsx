import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  Bookmark,
  Check,
  CheckCheck,
  Clock,
  Image as ImageIcon,
  Mail,
  RotateCcw,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Conversation, DirectMessage, StudentProfile } from '../types';
import { CommunityShell } from '../components/community/CommunityShell';
import { Avatar } from '../components/ui/Avatar';
import { SafeImage } from '../components/ui/SafeImage';
import { formatRelativeTime } from '../lib/moderation';
import { mapFirestoreStepError } from '../lib/firestoreErrors';
import {
  compressImageFile,
  uploadImageWithProgress,
  validateImageFile,
} from '../lib/imageUtils';

interface InlineErrorBanner {
  action: string;
  code: string;
  path: string;
  message: string;
}

function formatFirestoreErr(action: string, err: unknown, path: string): InlineErrorBanner {
  const mapped = mapFirestoreStepError('firestore', err, 'Operation failed.', path);
  return {
    action,
    code: mapped.code,
    path,
    message: mapped.rawMessage || mapped.friendlyMessage,
  };
}

export function MessagesPage() {
  const { firebaseUser, profile, requireVerifiedEmail } = useAuth();
  const { toast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const toUidParam = searchParams.get('to')?.trim() || '';

  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [mutuals, setMutuals] = useState<StudentProfile[]>([]);
  const [mutualsLoading, setMutualsLoading] = useState(true);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [draftConv, setDraftConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [optimisticMap, setOptimisticMap] = useState<Record<string, DirectMessage>>({});

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [inlineError, setInlineError] = useState<InlineErrorBanner | null>(null);

  // Image attachment state
  const [pendingImageUrl, setPendingImageUrl] = useState<string | null>(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [imageUploadPct, setImageUploadPct] = useState(0);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // In-page delete confirmation for saved messages
  const [confirmDeleteMsgId, setConfirmDeleteMsgId] = useState<string | null>(null);
  const [deletingMsgId, setDeletingMsgId] = useState<string | null>(null);

  // Typing & scroll refs
  const lastTypingWriteRef = useRef<number>(0);
  const typingClearTimerRef = useRef<number | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const myUid = firebaseUser?.uid || '';
  const selfConvId = myUid ? `${myUid}_${myUid}` : '';

  // Synthetic pinned "You (Saved messages)" thread always available even before first Firestore write
  const pinnedSelfConv: Conversation | null = useMemo(() => {
    if (!myUid || !profile) return null;
    const existing = conversations.find((c) => c.id === selfConvId);
    if (existing) return existing;
    return {
      id: selfConvId,
      participants: [myUid, myUid],
      participantProfiles: {
        [myUid]: {
          fullName: profile.fullName,
          username: profile.username,
          avatarUrl: profile.avatarUrl || '',
          universityShort: profile.universityShort || '',
        },
      },
      lastMessage: '',
      updatedAt: profile.joinedAt || new Date().toISOString(),
    };
  }, [myUid, profile, conversations, selfConvId]);

  const otherConversations = useMemo(
    () => conversations.filter((c) => c.id !== selfConvId),
    [conversations, selfConvId]
  );

  const activeConv: Conversation | null = useMemo(() => {
    if (!activeConvId) return null;
    if (activeConvId === selfConvId && pinnedSelfConv) return pinnedSelfConv;
    return (
      conversations.find((c) => c.id === activeConvId) ||
      (draftConv && draftConv.id === activeConvId ? draftConv : null)
    );
  }, [activeConvId, selfConvId, pinnedSelfConv, conversations, draftConv]);

  const isSelfChat = Boolean(activeConv && myUid && activeConv.id === selfConvId);

  // Refresh typing status clock every 2s while inside a 1:1 thread
  useEffect(() => {
    if (!activeConv || isSelfChat) return;
    const id = window.setInterval(() => setNowTick(Date.now()), 2000);
    return () => window.clearInterval(id);
  }, [activeConv, isSelfChat]);

  // Load mutual followers (two follows queries) with real error reporting
  useEffect(() => {
    if (!firebaseUser) return;
    let cancelled = false;
    setMutualsLoading(true);
    const loadMutuals = async () => {
      try {
        const [iFollowSnap, followMeSnap] = await Promise.all([
          getDocs(query(collection(db, 'follows'), where('followerUid', '==', firebaseUser.uid))),
          getDocs(query(collection(db, 'follows'), where('followingUid', '==', firebaseUser.uid))),
        ]);
        const iFollow = new Set(iFollowSnap.docs.map((d) => d.data().followingUid as string));
        const mutualUids = followMeSnap.docs
          .map((d) => d.data().followerUid as string)
          .filter((uid) => uid !== firebaseUser.uid && iFollow.has(uid));

        const profiles = await Promise.all(
          mutualUids.slice(0, 30).map(async (uid) => {
            const snap = await getDoc(doc(db, 'profiles', uid));
            return snap.exists() ? (snap.data() as StudentProfile) : null;
          })
        );
        if (!cancelled) {
          setMutuals(profiles.filter((p): p is StudentProfile => Boolean(p)));
        }
      } catch (err) {
        if (!cancelled) {
          const detail = formatFirestoreErr('Load mutual followers', err, 'follows');
          setInlineError(detail);
          setMutuals([]);
        }
      } finally {
        if (!cancelled) setMutualsLoading(false);
      }
    };
    void loadMutuals();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser]);

  // Live conversations list (composite index participants + updatedAt with graceful fallback)
  useEffect(() => {
    if (!firebaseUser) return;
    setConversationsLoading(true);
    let fallbackUnsub: (() => void) | null = null;
    let active = true;

    const attachOrdered = () => {
      const orderedQ = query(
        collection(db, 'conversations'),
        where('participants', 'array-contains', firebaseUser.uid),
        orderBy('updatedAt', 'desc')
      );
      return onSnapshot(
        orderedQ,
        (snap) => {
          if (!active) return;
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<Conversation, 'id'>) }))
            .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
          setConversations(list);
          setConversationsLoading(false);
        },
        (err) => {
          if (!active) return;
          const code = (err as { code?: string })?.code || '';
          if (code === 'failed-precondition' && !fallbackUnsub) {
            // Composite index still building — fall back to single-field array-contains + client sort
            const simpleQ = query(
              collection(db, 'conversations'),
              where('participants', 'array-contains', firebaseUser.uid)
            );
            fallbackUnsub = onSnapshot(
              simpleQ,
              (snap) => {
                if (!active) return;
                const list = snap.docs
                  .map((d) => ({ id: d.id, ...(d.data() as Omit<Conversation, 'id'>) }))
                  .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
                setConversations(list);
                setConversationsLoading(false);
              },
              (err2) => {
                if (!active) return;
                setInlineError(formatFirestoreErr('Load conversations', err2, 'conversations'));
                setConversationsLoading(false);
              }
            );
            return;
          }
          setInlineError(formatFirestoreErr('Load conversations', err, 'conversations'));
          setConversationsLoading(false);
        }
      );
    };

    const primaryUnsub = attachOrdered();
    return () => {
      active = false;
      primaryUnsub();
      if (fallbackUnsub) fallbackUnsub();
    };
  }, [firebaseUser]);

  // Live messages for active conversation
  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    const existsInDb = conversations.some((c) => c.id === activeConvId);
    if (!existsInDb && draftConv?.id === activeConvId) {
      setMessages([]);
      setMessagesLoading(false);
      return;
    }
    if (activeConvId === selfConvId && !existsInDb) {
      setMessages([]);
      setMessagesLoading(false);
      return;
    }

    setMessagesLoading(true);
    const messagesPath = `conversations/${activeConvId}/messages`;
    const unsub = onSnapshot(
      collection(db, 'conversations', activeConvId, 'messages'),
      (snap) => {
        const list = snap.docs
          .map((d) => ({
            id: d.id,
            ...(d.data() as Omit<DirectMessage, 'id'>),
            status: 'sent' as const,
          }))
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
        setMessages(list);
        setMessagesLoading(false);
        setOptimisticMap((prev) => {
          const next = { ...prev };
          let changed = false;
          for (const m of list) {
            if (next[m.id]) {
              delete next[m.id];
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      },
      (err) => {
        setMessagesLoading(false);
        setInlineError(formatFirestoreErr('Read messages', err, messagesPath));
      }
    );
    return unsub;
  }, [activeConvId, conversations, draftConv, selfConvId]);

  // Mark active conversation read when opened or when unread messages arrive
  useEffect(() => {
    if (!activeConv || !myUid) return;
    const existsInDb = conversations.some((c) => c.id === activeConv.id);
    if (!existsInDb) return;

    const myUnread = activeConv.unreadCounts?.[myUid] ?? 0;
    const latestMsg = messages[messages.length - 1];
    const hasUnreadIncoming =
      latestMsg &&
      latestMsg.senderUid !== myUid &&
      (!activeConv.lastReadAt?.[myUid] || latestMsg.createdAt > activeConv.lastReadAt[myUid]);

    if (myUnread > 0 || hasUnreadIncoming) {
      const now = new Date().toISOString();
      const nextUnread = { ...(activeConv.unreadCounts || {}), [myUid]: 0 };
      const nextRead = { ...(activeConv.lastReadAt || {}), [myUid]: now };
      void updateDoc(doc(db, 'conversations', activeConv.id), {
        unreadCounts: nextUnread,
        lastReadAt: nextRead,
        updatedAt: activeConv.updatedAt || now,
      }).catch(() => {
        // Non-blocking receipt update
      });
    }
  }, [activeConv, conversations, messages, myUid]);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, Object.keys(optimisticMap).length, activeConvId]);

  const startConversation = useCallback(
    async (peer: StudentProfile) => {
      if (!firebaseUser || !profile) return;
      setInlineError(null);
      const isPeerSelf = peer.uid === firebaseUser.uid;
      if (!isPeerSelf && !requireVerifiedEmail('message classmates')) return;

      const sorted = [firebaseUser.uid, peer.uid].sort();
      const convId = `${sorted[0]}_${sorted[1]}`;
      const convPath = `conversations/${convId}`;
      const now = new Date().toISOString();

      const convData: Conversation = {
        id: convId,
        participants: sorted,
        participantProfiles: {
          [firebaseUser.uid]: {
            fullName: profile.fullName,
            username: profile.username,
            avatarUrl: profile.avatarUrl || '',
            universityShort: profile.universityShort || '',
          },
          ...(isPeerSelf
            ? {}
            : {
                [peer.uid]: {
                  fullName: peer.fullName,
                  username: peer.username,
                  avatarUrl: peer.avatarUrl || '',
                  universityShort: peer.universityShort || '',
                },
              }),
        },
        lastMessage: '',
        unreadCounts: { [firebaseUser.uid]: 0, ...(isPeerSelf ? {} : { [peer.uid]: 0 }) },
        lastReadAt: { [firebaseUser.uid]: now },
        updatedAt: now,
      };

      try {
        const existing = await getDoc(doc(db, 'conversations', convId));
        if (!existing.exists()) {
          await setDoc(doc(db, 'conversations', convId), {
            participants: convData.participants,
            participantProfiles: convData.participantProfiles,
            lastMessage: '',
            unreadCounts: convData.unreadCounts,
            lastReadAt: convData.lastReadAt,
            updatedAt: now,
          });
        }
        setDraftConv(convData);
        setActiveConvId(convId);
      } catch (err) {
        const detail = formatFirestoreErr('Open conversation', err, convPath);
        setInlineError(detail);
        toast(`${detail.code} on ${detail.path}: ${detail.message}`, 'error');
      }
    },
    [firebaseUser, profile, requireVerifiedEmail, toast]
  );

  // Support deep link /community/messages?to={uid}
  useEffect(() => {
    if (!toUidParam || !firebaseUser || !profile) return;
    if (toUidParam === firebaseUser.uid) {
      setActiveConvId(selfConvId);
      setSearchParams({}, { replace: true });
      return;
    }
    const matchedPeer = mutuals.find((m) => m.uid === toUidParam);
    if (matchedPeer) {
      void startConversation(matchedPeer);
      setSearchParams({}, { replace: true });
    }
  }, [toUidParam, firebaseUser, profile, mutuals, selfConvId, startConversation, setSearchParams]);

  const openSelfConversation = async () => {
    if (!firebaseUser || !profile || !pinnedSelfConv) return;
    setInlineError(null);
    const convPath = `conversations/${selfConvId}`;
    const existsInDb = conversations.some((c) => c.id === selfConvId);
    setActiveConvId(selfConvId);
    if (!existsInDb) {
      const now = new Date().toISOString();
      try {
        const snap = await getDoc(doc(db, 'conversations', selfConvId));
        if (!snap.exists()) {
          await setDoc(doc(db, 'conversations', selfConvId), {
            participants: [firebaseUser.uid, firebaseUser.uid],
            participantProfiles: pinnedSelfConv.participantProfiles || {},
            lastMessage: '',
            lastReadAt: { [firebaseUser.uid]: now },
            updatedAt: now,
          });
        }
      } catch (err) {
        const detail = formatFirestoreErr('Open Saved messages', err, convPath);
        setInlineError(detail);
        toast(`${detail.code} on ${detail.path}`, 'error');
      }
    }
  };

  // Throttled typing indicator update
  const updateTypingState = useCallback(
    async (isTyping: boolean) => {
      if (!activeConv || !myUid || isSelfChat) return;
      const existsInDb = conversations.some((c) => c.id === activeConv.id);
      if (!existsInDb) return;

      const nowMs = Date.now();
      if (isTyping && nowMs - lastTypingWriteRef.current < 2400) return;
      lastTypingWriteRef.current = isTyping ? nowMs : 0;

      const nextTyping = {
        ...(activeConv.typing || {}),
        [myUid]: isTyping ? new Date().toISOString() : '',
      };
      try {
        await updateDoc(doc(db, 'conversations', activeConv.id), {
          typing: nextTyping,
          updatedAt: activeConv.updatedAt || new Date().toISOString(),
        });
      } catch {
        // Non-blocking typing hint
      }
    },
    [activeConv, conversations, isSelfChat, myUid]
  );

  const handleComposerChange = (val: string) => {
    setText(val);
    if (!activeConv || isSelfChat) return;
    if (typingClearTimerRef.current) {
      window.clearTimeout(typingClearTimerRef.current);
    }
    if (val.trim()) {
      void updateTypingState(true);
      typingClearTimerRef.current = window.setTimeout(() => {
        void updateTypingState(false);
      }, 3800);
    } else {
      void updateTypingState(false);
    }
  };

  const handleSelectImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeConv || !firebaseUser) return;

    const validationErr = validateImageFile(file);
    if (validationErr) {
      toast(validationErr, 'error');
      return;
    }

    setImageUploading(true);
    setImageUploadPct(15);
    try {
      const compressed = await compressImageFile(file, 1080, 0.72);
      setImageUploadPct(45);
      const uploaded = await uploadImageWithProgress(
        `messages/${activeConv.id}/${Date.now()}.jpg`,
        compressed,
        (pct) => setImageUploadPct(pct)
      );
      setPendingImageUrl(uploaded.url);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not attach image.';
      toast(msg, 'error');
    } finally {
      setImageUploading(false);
      setImageUploadPct(0);
    }
  };

  const deliverMessage = async (msgObj: DirectMessage, targetConv: Conversation) => {
    if (!firebaseUser || !profile) return;
    const convId = targetConv.id;
    const selfChat = convId === selfConvId;
    const msgPath = `conversations/${convId}/messages/${msgObj.id}`;
    const convPath = `conversations/${convId}`;

    // Ensure conversation document exists before writing subcollection message
    let currentStepPath = convPath;
    try {
      const existingSnap = await getDoc(doc(db, 'conversations', convId));
      if (!existingSnap.exists()) {
        await setDoc(doc(db, 'conversations', convId), {
          participants: targetConv.participants,
          participantProfiles: targetConv.participantProfiles || {
            [firebaseUser.uid]: {
              fullName: profile.fullName,
              username: profile.username,
              avatarUrl: profile.avatarUrl || '',
              universityShort: profile.universityShort || '',
            },
          },
          lastMessage: '',
          unreadCounts: { [firebaseUser.uid]: 0 },
          lastReadAt: { [firebaseUser.uid]: msgObj.createdAt },
          updatedAt: msgObj.createdAt,
        });
      }

      currentStepPath = msgPath;
      const writePayload: Record<string, unknown> = {
        senderUid: firebaseUser.uid,
        text: msgObj.text,
        createdAt: msgObj.createdAt,
      };
      if (msgObj.imageUrl) {
        writePayload.imageUrl = msgObj.imageUrl;
      }
      await setDoc(doc(db, 'conversations', convId, 'messages', msgObj.id), writePayload);

      currentStepPath = convPath;
      const otherUid = targetConv.participants.find((u) => u !== firebaseUser.uid) || '';
      const latestConv = conversations.find((c) => c.id === convId) || targetConv;
      const prevUnread = latestConv.unreadCounts || {};
      const nextUnread: Record<string, number> = {
        ...prevUnread,
        [firebaseUser.uid]: 0,
      };
      if (!selfChat && otherUid) {
        nextUnread[otherUid] = (prevUnread[otherUid] || 0) + 1;
      }
      const nextTyping = { ...(latestConv.typing || {}), [firebaseUser.uid]: '' };
      const preview = msgObj.imageUrl
        ? msgObj.text === '📷 Photo'
          ? '📷 Photo'
          : `📷 ${msgObj.text}`
        : msgObj.text;

      await setDoc(
        doc(db, 'conversations', convId),
        {
          participants: targetConv.participants,
          participantProfiles: {
            ...(latestConv.participantProfiles || {}),
            [firebaseUser.uid]: {
              fullName: profile.fullName,
              username: profile.username,
              avatarUrl: profile.avatarUrl || '',
              universityShort: profile.universityShort || '',
            },
          },
          lastMessage: preview.slice(0, 180),
          lastSenderUid: firebaseUser.uid,
          unreadCounts: nextUnread,
          lastReadAt: {
            ...(latestConv.lastReadAt || {}),
            [firebaseUser.uid]: msgObj.createdAt,
          },
          typing: nextTyping,
          updatedAt: msgObj.createdAt,
        },
        { merge: true }
      );

      setOptimisticMap((prev) => {
        if (!prev[msgObj.id]) return prev;
        const copy = { ...prev };
        copy[msgObj.id] = { ...msgObj, status: 'sent', errorDetail: undefined };
        return copy;
      });
    } catch (err) {
      const detail = formatFirestoreErr('Send message', err, currentStepPath);
      setInlineError(detail);
      setOptimisticMap((prev) => ({
        ...prev,
        [msgObj.id]: {
          ...msgObj,
          status: 'failed',
          errorDetail: `${detail.code} (${detail.path}): ${detail.message}`,
        },
      }));
      toast(`Failed (${detail.code}) on ${detail.path}`, 'error');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !activeConv) return;
    const trimmed = text.trim();
    if (!trimmed && !pendingImageUrl) return;
    if (!isSelfChat && !requireVerifiedEmail('send direct messages')) return;

    setInlineError(null);
    if (typingClearTimerRef.current) {
      window.clearTimeout(typingClearTimerRef.current);
    }

    const now = new Date().toISOString();
    const msgId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const newMsg: DirectMessage = {
      id: msgId,
      senderUid: firebaseUser.uid,
      text: (trimmed || '📷 Photo').slice(0, 1000),
      ...(pendingImageUrl ? { imageUrl: pendingImageUrl } : {}),
      createdAt: now,
      status: 'sending',
    };

    const targetConv = activeConv;
    setText('');
    setPendingImageUrl(null);
    setSending(true);
    setOptimisticMap((prev) => ({ ...prev, [msgId]: newMsg }));

    try {
      await deliverMessage(newMsg, targetConv);
    } finally {
      setSending(false);
    }
  };

  const handleRetryFailed = async (msg: DirectMessage) => {
    if (!activeConv) return;
    setInlineError(null);
    const retrying: DirectMessage = { ...msg, status: 'sending', errorDetail: undefined };
    setOptimisticMap((prev) => ({ ...prev, [msg.id]: retrying }));
    await deliverMessage(retrying, activeConv);
  };

  const handleDismissFailed = (msgId: string) => {
    setOptimisticMap((prev) => {
      const next = { ...prev };
      delete next[msgId];
      return next;
    });
  };

  const handleDeleteSavedMessage = async (msgId: string) => {
    if (!firebaseUser || !isSelfChat) return;
    const msgPath = `conversations/${selfConvId}/messages/${msgId}`;
    setDeletingMsgId(msgId);
    setInlineError(null);
    try {
      await deleteDoc(doc(db, 'conversations', selfConvId, 'messages', msgId));
      setConfirmDeleteMsgId(null);
      toast('Saved note deleted.', 'info');
    } catch (err) {
      const detail = formatFirestoreErr('Delete saved note', err, msgPath);
      setInlineError(detail);
      toast(`${detail.code} on ${detail.path}`, 'error');
    } finally {
      setDeletingMsgId(null);
    }
  };

  const displayedMessages = useMemo(() => {
    const byId = new Map<string, DirectMessage>();
    for (const m of messages) {
      byId.set(m.id, m);
    }
    for (const [id, opt] of Object.entries(optimisticMap)) {
      if (!byId.has(id) || opt.status === 'failed') {
        byId.set(id, opt);
      }
    }
    return Array.from(byId.values()).sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
    );
  }, [messages, optimisticMap]);

  if (!firebaseUser || !profile) {
    return (
      <CommunityShell>
        <div className="p-12 text-center space-y-4">
          <Mail className="w-8 h-8 text-[#E85D04] mx-auto" />
          <h1 className="font-display font-bold text-xl text-slate-950 dark:text-white">
            Direct Messages
          </h1>
          <p className="text-sm text-slate-500">
            Sign in to save personal engineering notes and chat with mutual followers.
          </p>
          <Link
            to="/login"
            className="inline-block rounded-lg bg-[#E85D04] px-5 py-2.5 text-xs font-semibold text-white"
          >
            Sign In
          </Link>
        </div>
      </CommunityShell>
    );
  }

  const otherUid = activeConv && !isSelfChat
    ? activeConv.participants.find((u) => u !== myUid) || ''
    : '';
  const otherProfile = otherUid ? activeConv?.participantProfiles?.[otherUid] : undefined;
  const otherLastReadAt = otherUid ? activeConv?.lastReadAt?.[otherUid] : undefined;
  const otherTypingTs = otherUid && activeConv?.typing?.[otherUid]
    ? Date.parse(activeConv.typing[otherUid])
    : 0;
  const isOtherTyping = Boolean(otherTypingTs && nowTick - otherTypingTs < 6000);

  return (
    <CommunityShell>
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800">
        <h1 className="font-display font-extrabold text-xl text-slate-950 dark:text-white">
          Direct Messages
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Keep private engineering notes in Saved messages or chat with mutual followers.
        </p>
      </div>

      {inlineError && (
        <div
          role="alert"
          className="mx-4 mt-3 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start justify-between gap-2"
        >
          <div className="min-w-0 space-y-0.5">
            <p className="font-semibold">
              {inlineError.action} failed ({inlineError.code})
            </p>
            <p className="font-mono text-[10px] opacity-85 break-all">Path: {inlineError.path}</p>
            <p className="break-words">{inlineError.message}</p>
          </div>
          <button
            type="button"
            onClick={() => setInlineError(null)}
            aria-label="Dismiss error"
            className="shrink-0 p-0.5 hover:opacity-75"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Mutual followers quick-start strip */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#121821]">
        <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 mb-2.5 flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5" /> Mutual Followers ({mutuals.length})
        </p>
        {mutualsLoading ? (
          <div className="flex gap-2">
            <div className="h-8 w-28 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
            <div className="h-8 w-28 rounded-lg bg-slate-200 dark:bg-slate-800 animate-pulse" />
          </div>
        ) : mutuals.length === 0 ? (
          <p className="text-xs text-slate-500">
            Follow classmates who follow you back to unlock 1:1 messaging. Your private{' '}
            <button
              type="button"
              onClick={() => void openSelfConversation()}
              className="font-semibold text-[#E85D04] hover:underline"
            >
              Saved messages
            </button>{' '}
            notebook is always ready below.
          </p>
        ) : (
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {mutuals.map((peer) => (
              <button
                key={peer.uid}
                type="button"
                onClick={() => void startConversation(peer)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151B23] px-3 py-1.5 text-xs hover:border-[#E85D04] shrink-0 transition-colors"
              >
                <Avatar src={peer.avatarUrl} name={peer.fullName} size="xs" />
                <span className="font-semibold text-slate-900 dark:text-white">@{peer.username}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {activeConv ? (
        <div className="flex flex-col h-[62vh] min-h-[420px]">
          {/* Active thread header */}
          <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            {isSelfChat ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-full bg-[#E85D04]/15 text-[#E85D04] flex items-center justify-center shrink-0">
                  <Bookmark className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-950 dark:text-white truncate">
                    You
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 truncate">
                    Saved messages · Private notes
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  src={otherProfile?.avatarUrl}
                  name={otherProfile?.fullName || 'Student'}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-950 dark:text-white truncate">
                    {otherProfile?.fullName || 'Student'}
                  </p>
                  <p className="text-[11px] font-mono text-slate-500 truncate">
                    {isOtherTyping
                      ? `@${otherProfile?.username || 'peer'} is typing...`
                      : `@${otherProfile?.username || 'peer'}${
                          otherProfile?.universityShort ? ` · ${otherProfile.universityShort}` : ''
                        }`}
                  </p>
                </div>
              </div>
            )}
            <button
              type="button"
              onClick={() => {
                setActiveConvId(null);
                setConfirmDeleteMsgId(null);
                setPendingImageUrl(null);
              }}
              className="text-xs font-semibold text-[#E85D04] hover:underline shrink-0"
            >
              All threads
            </button>
          </div>

          {/* Messages scroll area */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messagesLoading ? (
              <div className="space-y-3 py-4">
                <div className="h-12 w-3/4 rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
                <div className="h-12 w-2/3 ml-auto rounded-xl bg-slate-100 dark:bg-slate-800/70 animate-pulse" />
              </div>
            ) : displayedMessages.length === 0 ? (
              isSelfChat ? (
                <div className="max-w-sm mx-auto my-8 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center space-y-2">
                  <Bookmark className="w-6 h-6 text-[#E85D04] mx-auto" />
                  <p className="font-display font-bold text-sm text-slate-950 dark:text-white">
                    Your engineering scratchpad
                  </p>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Save formulas, SIWES logbook reminders, lecture snippets, or whiteboard photos here. Only you can view or delete these notes.
                  </p>
                </div>
              ) : (
                <p className="text-center text-xs text-slate-500 py-8">
                  Say hello and share what you are working on!
                </p>
              )
            ) : (
              displayedMessages.map((m) => {
                const mine = m.senderUid === myUid;
                const isFailed = m.status === 'failed';
                const isSending = m.status === 'sending';
                const isSeen = Boolean(
                  mine && !isSelfChat && !isFailed && !isSending && otherLastReadAt && m.createdAt <= otherLastReadAt
                );
                const confirmingDelete = confirmDeleteMsgId === m.id;

                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[85%] sm:max-w-[75%] rounded-xl px-3.5 py-2.5 text-sm space-y-1.5 ${
                        isFailed
                          ? 'bg-rose-600/15 border border-rose-500/40 text-rose-900 dark:text-rose-100'
                          : mine
                            ? 'bg-[#E85D04] text-white'
                            : 'bg-slate-100 dark:bg-[#1A222D] text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      {m.imageUrl && (
                        <button
                          type="button"
                          onClick={() => setLightboxUrl(m.imageUrl || null)}
                          className="block rounded-lg overflow-hidden border border-black/10 dark:border-white/10 focus:outline-none"
                        >
                          <SafeImage
                            src={m.imageUrl}
                            alt="Shared attachment"
                            className="max-h-60 w-auto object-cover"
                          />
                        </button>
                      )}
                      {(!m.imageUrl || m.text !== '📷 Photo') && (
                        <p className="whitespace-pre-wrap break-words">{m.text}</p>
                      )}

                      <div
                        className={`flex items-center justify-between gap-2 text-[10px] ${
                          isFailed
                            ? 'text-rose-700 dark:text-rose-300'
                            : mine
                              ? 'text-white/80'
                              : 'text-slate-400'
                        }`}
                      >
                        <span className="inline-flex items-center gap-1">
                          {formatRelativeTime(m.createdAt)}
                          {mine && !isSelfChat && (
                            <>
                              {isSending ? (
                                <Clock className="w-3 h-3 opacity-80" aria-label="Sending" />
                              ) : isFailed ? (
                                <AlertCircle className="w-3 h-3 text-rose-500" aria-label="Failed" />
                              ) : isSeen ? (
                                <CheckCheck
                                  className="w-3.5 h-3.5 text-emerald-200"
                                  aria-label="Seen"
                                />
                              ) : (
                                <Check className="w-3 h-3 opacity-85" aria-label="Sent" />
                              )}
                            </>
                          )}
                        </span>

                        {isSelfChat && !isSending && !isFailed && (
                          confirmingDelete ? (
                            <span className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={deletingMsgId === m.id}
                                onClick={() => void handleDeleteSavedMessage(m.id)}
                                className="rounded bg-white/95 text-rose-700 px-1.5 py-0.5 font-semibold hover:bg-white disabled:opacity-50"
                              >
                                {deletingMsgId === m.id ? 'Deleting...' : 'Delete'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMsgId(null)}
                                className="underline hover:no-underline"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteMsgId(m.id)}
                              aria-label="Delete saved message"
                              className="opacity-75 hover:opacity-100 p-0.5"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )
                        )}
                      </div>

                      {isFailed && (
                        <div className="pt-1 border-t border-rose-500/30 space-y-1">
                          {m.errorDetail && (
                            <p className="text-[10px] font-mono break-all opacity-90">
                              {m.errorDetail}
                            </p>
                          )}
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleRetryFailed(m)}
                              className="inline-flex items-center gap-1 rounded bg-rose-600 text-white px-2 py-0.5 text-[10px] font-semibold hover:bg-rose-700"
                            >
                              <RotateCcw className="w-2.5 h-2.5" /> Retry
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDismissFailed(m.id)}
                              className="text-[10px] underline hover:no-underline"
                            >
                              Dismiss
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {isOtherTyping && (
              <div className="flex justify-start">
                <div className="rounded-xl bg-slate-100 dark:bg-[#1A222D] px-3 py-1.5 text-xs text-slate-500 dark:text-slate-400 italic">
                  @{otherProfile?.username || 'peer'} is typing...
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Pending image attachment preview */}
          {(pendingImageUrl || imageUploading) && (
            <div className="px-3 pt-2 border-t border-slate-200 dark:border-slate-800 flex items-center gap-3 bg-slate-50/70 dark:bg-[#121821]">
              {imageUploading ? (
                <p className="text-xs text-slate-500 py-1.5">
                  Compressing &amp; attaching photo ({imageUploadPct}%)...
                </p>
              ) : pendingImageUrl ? (
                <div className="relative inline-block pb-2">
                  <SafeImage
                    src={pendingImageUrl}
                    alt="Attachment preview"
                    className="h-16 w-16 rounded-lg object-cover border border-slate-300 dark:border-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => setPendingImageUrl(null)}
                    aria-label="Remove attachment"
                    className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-slate-900 text-white flex items-center justify-center shadow"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ) : null}
            </div>
          )}

          {/* Composer */}
          <form
            onSubmit={handleSend}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2"
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => void handleSelectImage(e)}
              className="hidden"
            />
            <button
              type="button"
              disabled={imageUploading || sending}
              onClick={() => fileInputRef.current?.click()}
              title="Attach compressed photo"
              aria-label="Attach photo"
              className="p-2 rounded-lg border border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#E85D04] hover:text-[#E85D04] disabled:opacity-45 shrink-0"
            >
              <ImageIcon className="w-4 h-4" />
            </button>
            <input
              type="text"
              maxLength={1000}
              value={text}
              onChange={(e) => handleComposerChange(e.target.value)}
              onBlur={() => void updateTypingState(false)}
              placeholder={
                isSelfChat ? 'Save a formula, note, or reminder...' : 'Write a message...'
              }
              className="flex-1 min-w-0 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={sending || imageUploading || (!text.trim() && !pendingImageUrl)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-3.5 py-2 text-xs font-semibold text-white disabled:opacity-45 shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Send</span>
            </button>
          </form>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
          {/* Pinned "You (Saved messages)" thread always at top */}
          {pinnedSelfConv && (
            <button
              type="button"
              onClick={() => void openSelfConversation()}
              className="w-full p-4 flex items-center justify-between gap-3 text-left bg-[#E85D04]/[0.04] hover:bg-[#E85D04]/[0.08] transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-[#E85D04]/15 text-[#E85D04] flex items-center justify-center shrink-0">
                  <Bookmark className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-950 dark:text-white truncate flex items-center gap-2">
                    <span>You (Saved messages)</span>
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 rounded bg-[#E85D04]/15 text-[#E85D04]">
                      Pinned
                    </span>
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {pinnedSelfConv.lastMessage || 'Save private study notes, links, and photos'}
                  </p>
                </div>
              </div>
              <span className="text-[11px] font-mono text-slate-400 shrink-0">
                {pinnedSelfConv.lastMessage ? formatRelativeTime(pinnedSelfConv.updatedAt) : 'Notes'}
              </span>
            </button>
          )}

          {conversationsLoading ? (
            <div className="p-4 space-y-3">
              <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
              <div className="h-12 rounded-lg bg-slate-100 dark:bg-slate-800/60 animate-pulse" />
            </div>
          ) : otherConversations.length === 0 ? (
            <p className="p-8 text-center text-sm text-slate-500">
              No classmate threads yet. Pick a mutual follower above to start chatting.
            </p>
          ) : (
            otherConversations.map((conv) => {
              const peerUid = conv.participants.find((u) => u !== myUid) || '';
              const other = conv.participantProfiles?.[peerUid];
              const unread = conv.unreadCounts?.[myUid] ?? 0;
              const typingTs = conv.typing?.[peerUid] ? Date.parse(conv.typing[peerUid]) : 0;
              const peerTyping = Boolean(typingTs && Date.now() - typingTs < 6000);

              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    setInlineError(null);
                    setActiveConvId(conv.id);
                  }}
                  className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#151B23] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar src={other?.avatarUrl} name={other?.fullName || 'Peer'} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-950 dark:text-white truncate">
                        {other?.fullName || 'Student'}{' '}
                        <span className="font-mono text-xs font-normal text-slate-500">
                          @{other?.username || 'peer'}
                        </span>
                      </p>
                      <p
                        className={`text-xs truncate ${
                          peerTyping
                            ? 'text-[#E85D04] font-medium italic'
                            : unread > 0
                              ? 'text-slate-900 dark:text-white font-semibold'
                              : 'text-slate-500'
                        }`}
                      >
                        {peerTyping
                          ? 'Typing...'
                          : conv.lastMessage || 'Start conversation'}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-[11px] font-mono text-slate-400">
                      {formatRelativeTime(conv.updatedAt)}
                    </span>
                    {unread > 0 && (
                      <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1.5 rounded-full bg-[#E85D04] text-[10px] font-bold text-white">
                        {unread > 99 ? '99+' : unread}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Image lightbox */}
      {lightboxUrl && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-[120] bg-slate-950/85 flex items-center justify-center p-4"
        >
          <div className="relative max-w-2xl w-full" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxUrl(null)}
              aria-label="Close image preview"
              className="absolute -top-10 right-0 text-white hover:text-[#E85D04] p-1"
            >
              <X className="w-6 h-6" />
            </button>
            <SafeImage
              src={lightboxUrl}
              alt="Full message attachment"
              className="w-full max-h-[80vh] object-contain rounded-xl bg-black"
            />
          </div>
        </div>
      )}
    </CommunityShell>
  );
}
