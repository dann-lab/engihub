import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Send, Users } from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  setDoc,
  where,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Conversation, DirectMessage, StudentProfile } from '../types';
import { CommunityShell } from '../components/community/CommunityShell';
import { Avatar } from '../components/ui/Avatar';
import { formatRelativeTime } from '../lib/moderation';

export function MessagesPage() {
  const { firebaseUser, profile, requireVerifiedEmail } = useAuth();
  const { toast } = useToast();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [mutuals, setMutuals] = useState<StudentProfile[]>([]);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);

  // Load mutual followers (people I follow who also follow me)
  useEffect(() => {
    if (!firebaseUser) return;
    const loadMutuals = async () => {
      try {
        const [iFollowSnap, followMeSnap] = await Promise.all([
          getDocs(query(collection(db, 'follows'), where('followerUid', '==', firebaseUser.uid))),
          getDocs(query(collection(db, 'follows'), where('followingUid', '==', firebaseUser.uid))),
        ]);
        const iFollow = new Set(iFollowSnap.docs.map((d) => d.data().followingUid as string));
        const mutualUids = followMeSnap.docs
          .map((d) => d.data().followerUid as string)
          .filter((uid) => iFollow.has(uid));

        const profiles = await Promise.all(
          mutualUids.slice(0, 20).map(async (uid) => {
            const snap = await getDoc(doc(db, 'profiles', uid));
            return snap.exists() ? (snap.data() as StudentProfile) : null;
          })
        );
        setMutuals(profiles.filter((p): p is StudentProfile => Boolean(p)));
      } catch {
        setMutuals([]);
      }
    };
    void loadMutuals();
  }, [firebaseUser]);

  // Live conversations list
  useEffect(() => {
    if (!firebaseUser) return;
    const q = query(
      collection(db, 'conversations'),
      where('participants', 'array-contains', firebaseUser.uid)
    );
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Conversation, 'id'>) }))
        .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
      setConversations(list);
    });
    return unsub;
  }, [firebaseUser]);

  // Live messages for active conversation
  useEffect(() => {
    if (!activeConv) {
      setMessages([]);
      return;
    }
    const unsub = onSnapshot(collection(db, 'conversations', activeConv.id, 'messages'), (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<DirectMessage, 'id'>) }))
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      setMessages(list);
    });
    return unsub;
  }, [activeConv]);

  const startConversation = async (peer: StudentProfile) => {
    if (!firebaseUser || !profile) return;
    if (!requireVerifiedEmail('message classmates')) return;
    const sorted = [firebaseUser.uid, peer.uid].sort();
    const convId = `${sorted[0]}_${sorted[1]}`;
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
        [peer.uid]: {
          fullName: peer.fullName,
          username: peer.username,
          avatarUrl: peer.avatarUrl || '',
          universityShort: peer.universityShort || '',
        },
      },
      lastMessage: '',
      updatedAt: now,
    };
    try {
      const existing = await getDoc(doc(db, 'conversations', convId));
      if (!existing.exists()) {
        await setDoc(doc(db, 'conversations', convId), {
          participants: convData.participants,
          participantProfiles: convData.participantProfiles,
          lastMessage: '',
          updatedAt: now,
        });
      }
      setActiveConv(convData);
    } catch {
      toast('Could not open conversation.', 'error');
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !activeConv || !text.trim()) return;
    if (!requireVerifiedEmail('send direct messages')) return;
    setSending(true);
    try {
      const now = new Date().toISOString();
      const msgId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await setDoc(doc(db, 'conversations', activeConv.id, 'messages', msgId), {
        senderUid: firebaseUser.uid,
        text: text.trim().slice(0, 1000),
        createdAt: now,
      });
      await setDoc(
        doc(db, 'conversations', activeConv.id),
        {
          participants: activeConv.participants,
          participantProfiles: activeConv.participantProfiles || {},
          lastMessage: text.trim().slice(0, 180),
          lastSenderUid: firebaseUser.uid,
          updatedAt: now,
        },
        { merge: true }
      );
      setText('');
    } catch {
      toast('Message failed to send.', 'error');
    } finally {
      setSending(false);
    }
  };

  if (!firebaseUser || !profile) {
    return (
      <CommunityShell>
        <div className="p-12 text-center space-y-4">
          <Mail className="w-8 h-8 text-[#E85D04] mx-auto" />
          <h1 className="font-display font-bold text-xl text-slate-950 dark:text-white">
            Direct Messages
          </h1>
          <p className="text-sm text-slate-500">
            Sign in to chat in real time with mutual engineering connections.
          </p>
          <Link to="/login" className="inline-block rounded-lg bg-[#E85D04] px-5 py-2.5 text-xs font-semibold text-white">
            Sign In
          </Link>
        </div>
      </CommunityShell>
    );
  }

  return (
    <CommunityShell>
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800">
        <h1 className="font-display font-extrabold text-xl text-slate-950 dark:text-white">
          Direct Messages
        </h1>
        <p className="text-xs text-slate-500 mt-0.5">
          Real-time chat is unlocked between mutual followers to prevent spam.
        </p>
      </div>

      {/* Mutual followers quick-start strip */}
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#121821]">
        <p className="text-[11px] font-mono uppercase tracking-wider text-slate-500 mb-2.5 flex items-center gap-1.5">
          <Users className="w-3.5 h-3.5" /> Mutual Followers ({mutuals.length})
        </p>
        {mutuals.length === 0 ? (
          <p className="text-xs text-slate-500">
            When you and another student follow each other, they appear here so you can start chatting.
          </p>
        ) : (
          <div className="flex gap-2.5 overflow-x-auto pb-1">
            {mutuals.map((peer) => (
              <button
                key={peer.uid}
                type="button"
                onClick={() => void startConversation(peer)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#151B23] px-3 py-1.5 text-xs hover:border-[#E85D04] shrink-0"
              >
                <Avatar src={peer.avatarUrl} name={peer.fullName} size="xs" />
                <span className="font-semibold text-slate-900 dark:text-white">@{peer.username}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {activeConv ? (
        <div className="flex flex-col h-[58vh]">
          <div className="flex items-center justify-between px-4 py-3 border-b border-slate-200 dark:border-slate-800">
            {(() => {
              const otherUid = activeConv.participants.find((u) => u !== firebaseUser.uid) || '';
              const other = activeConv.participantProfiles?.[otherUid];
              return (
                <div className="flex items-center gap-2.5">
                  <Avatar src={other?.avatarUrl} name={other?.fullName || 'Student'} size="sm" />
                  <div>
                    <p className="text-sm font-bold text-slate-950 dark:text-white">
                      {other?.fullName || 'Student'}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500">
                      @{other?.username || 'peer'}
                    </p>
                  </div>
                </div>
              );
            })()}
            <button
              type="button"
              onClick={() => setActiveConv(null)}
              className="text-xs font-semibold text-[#E85D04] hover:underline"
            >
              All threads
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <p className="text-center text-xs text-slate-500 py-8">
                Say hello and share what you are building!
              </p>
            ) : (
              messages.map((m) => {
                const mine = m.senderUid === firebaseUser.uid;
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`max-w-[80%] rounded-xl px-3.5 py-2.5 text-sm ${
                        mine
                          ? 'bg-[#E85D04] text-white'
                          : 'bg-slate-100 dark:bg-[#1A222D] text-slate-900 dark:text-slate-100'
                      }`}
                    >
                      <p className="whitespace-pre-wrap break-words">{m.text}</p>
                      <p className={`text-[10px] mt-1 ${mine ? 'text-white/75' : 'text-slate-400'}`}>
                        {formatRelativeTime(m.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <form
            onSubmit={handleSend}
            className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2"
          >
            <input
              type="text"
              maxLength={1000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Write a message..."
              className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2 text-sm"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white disabled:opacity-45"
            >
              <Send className="w-3.5 h-3.5" /> Send
            </button>
          </form>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
          {conversations.length === 0 ? (
            <p className="p-10 text-center text-sm text-slate-500">
              No direct message threads yet. Pick a mutual follower above to start chatting.
            </p>
          ) : (
            conversations.map((conv) => {
              const otherUid = conv.participants.find((u) => u !== firebaseUser.uid) || '';
              const other = conv.participantProfiles?.[otherUid];
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => setActiveConv(conv)}
                  className="w-full p-4 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#151B23]"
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
                      <p className="text-xs text-slate-500 truncate">
                        {conv.lastMessage || 'Start conversation'}
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-slate-400 shrink-0">
                    {formatRelativeTime(conv.updatedAt)}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </CommunityShell>
  );
}
