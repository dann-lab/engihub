import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  CheckCircle2,
  Clock,
  LifeBuoy,
  MessageSquare,
  Plus,
  Send,
  ShieldCheck,
} from 'lucide-react';
import {
  collection,
  doc,
  increment,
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
  HelpTicket,
  HelpTicketCategory,
  HelpTicketReply,
  HelpTicketStatus,
} from '../types';
import { Breadcrumbs } from '../components/ui/Breadcrumbs';
import { formatFullDate, formatRelativeTime } from '../lib/moderation';
import { registerFirestoreListener } from '../lib/sessionCleanup';

const CATEGORY_LABELS: Record<HelpTicketCategory, string> = {
  account: 'Account & Sign In',
  bug: 'Bug or Error Report',
  tutor_notes: 'Engi AI Tutor & Notes',
  cbt: 'CBT Exam Practice',
  siwes: 'SIWES & Logbook',
  verification: 'Student Verification',
  other: 'Other Question',
};

function StatusBadge({ status }: { status: HelpTicketStatus }) {
  if (status === 'resolved') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 className="w-3 h-3" /> Resolved
      </span>
    );
  }
  if (status === 'in_progress') {
    return (
      <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400">
        <Clock className="w-3 h-3" /> In Progress
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-md bg-[#E85D04]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#E85D04]">
      <MessageSquare className="w-3 h-3" /> Open
    </span>
  );
}

export function MyTicketsPage() {
  const { firebaseUser, profile } = useAuth();
  const { toast } = useToast();
  const [params, setParams] = useSearchParams();
  const requestedId = params.get('ticket') || '';

  const [tickets, setTickets] = useState<HelpTicket[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string>(requestedId);
  const [replies, setReplies] = useState<HelpTicketReply[]>([]);
  const [replyText, setReplyText] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!firebaseUser) return;
    setLoading(true);
    const q = query(
      collection(db, 'helpTickets'),
      where('senderUid', '==', firebaseUser.uid)
    );
    const unsub = registerFirestoreListener(
      onSnapshot(
        q,
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<HelpTicket, 'id'>) }))
            .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
          setTickets(list);
          setLoading(false);
          if (requestedId && list.some((t) => t.id === requestedId)) {
            setSelectedId(requestedId);
          } else if (list.length > 0 && (!selectedId || !list.some((t) => t.id === selectedId))) {
            setSelectedId(list[0].id);
          }
        },
        (err) => {
          console.error('[MyTicketsPage] helpTickets listener error:', err);
          setLoading(false);
        }
      )
    );
    return unsub;
  }, [firebaseUser, requestedId, selectedId]);

  const activeTicket = tickets.find((t) => t.id === selectedId) || null;

  useEffect(() => {
    if (!activeTicket) {
      setReplies([]);
      return;
    }
    const unsub = registerFirestoreListener(
      onSnapshot(
        collection(db, 'helpTickets', activeTicket.id, 'replies'),
        (snap) => {
          const list = snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<HelpTicketReply, 'id'>) }))
            .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
          setReplies(list);
        },
        (err) => {
          console.error('[MyTicketsPage] replies listener error:', err);
        }
      )
    );
    return unsub;
  }, [activeTicket?.id]);

  const handleReplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !activeTicket) return;
    const clean = replyText.trim();
    if (!clean) return;

    setSending(true);
    const now = new Date().toISOString();
    const replyId = `rep_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'helpTickets', activeTicket.id, 'replies', replyId), {
        ticketId: activeTicket.id,
        authorUid: firebaseUser.uid,
        authorName: profile?.fullName || firebaseUser.displayName || 'Student',
        authorRole: 'student',
        message: clean,
        createdAt: now,
      });
      await updateDoc(doc(db, 'helpTickets', activeTicket.id), {
        lastReplyBy: 'student',
        lastReplyAt: now,
        replyCount: increment(1),
        updatedAt: now,
      });
      setReplyText('');
      toast('Follow-up sent to the NIGINE Help Desk.', 'success');
    } catch (err) {
      console.error('[MyTicketsPage] reply failed:', err);
      toast('Could not send follow-up right now. Please try again.', 'error');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
        <div>
          <Breadcrumbs items={[{ label: 'Contact', to: '/contact' }, { label: 'My Help Tickets' }]} />
          <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04] inline-flex items-center gap-1.5 mt-1">
            <LifeBuoy className="w-3.5 h-3.5" /> Student Help Desk
          </p>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-slate-950 dark:text-white mt-1">
            My Support Tickets
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Track live updates and replies from the NIGINE admin team.
          </p>
        </div>

        <Link
          to="/contact"
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#d15203] transition-colors"
        >
          <Plus className="w-4 h-4" />
          New Help Ticket
        </Link>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-3">
            <div className="h-24 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
            <div className="h-24 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
          </div>
          <div className="lg:col-span-7 h-72 rounded-xl bg-slate-200/70 dark:bg-slate-800/70 animate-pulse" />
        </div>
      ) : tickets.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-12 text-center space-y-4">
          <LifeBuoy className="w-10 h-10 text-[#E85D04] mx-auto" />
          <h2 className="font-display font-bold text-xl text-slate-950 dark:text-white">
            No support tickets yet
          </h2>
          <p className="text-sm text-slate-500 max-w-md mx-auto">
            Need help with your account, student verification, Engi Tutor, or SIWES? Open a ticket and we will reply straight to your inbox here.
          </p>
          <Link
            to="/contact"
            className="inline-flex items-center gap-2 rounded-lg bg-[#E85D04] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#d15203]"
          >
            Open a Help Ticket
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Ticket List */}
          <div className="lg:col-span-5 space-y-2.5">
            {tickets.map((t) => {
              const isActive = activeTicket?.id === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(t.id);
                    setParams({ ticket: t.id }, { replace: true });
                  }}
                  className={`w-full text-left rounded-xl border p-4 space-y-2 transition-colors ${
                    isActive
                      ? 'border-[#E85D04] bg-[#E85D04]/5 dark:bg-[#E85D04]/10'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] hover:border-slate-400 dark:hover:border-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-bold text-[#E85D04]">
                      #{t.ticketNumber}
                    </span>
                    <StatusBadge status={t.status} />
                  </div>
                  <p className="font-display font-bold text-sm text-slate-950 dark:text-white line-clamp-1">
                    {t.subject}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                    <span>{CATEGORY_LABELS[t.category] || t.category}</span>
                    <span>{formatRelativeTime(t.updatedAt)}</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Ticket Detail & Thread */}
          {activeTicket && (
            <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 sm:p-6 space-y-5 h-fit">
              <div className="border-b border-slate-200 dark:border-slate-800 pb-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#E85D04]">
                    Ticket #{activeTicket.ticketNumber} · {CATEGORY_LABELS[activeTicket.category] || activeTicket.category}
                  </span>
                  <StatusBadge status={activeTicket.status} />
                </div>
                <h2 className="font-display font-extrabold text-xl text-slate-950 dark:text-white">
                  {activeTicket.subject}
                </h2>
                <p className="text-xs text-slate-500 font-mono">
                  Opened {formatFullDate(activeTicket.createdAt)}
                  {activeTicket.university ? ` · ${activeTicket.university}` : ''}
                </p>
              </div>

              {/* Original Message */}
              <div className="rounded-xl bg-slate-50 dark:bg-[#0D1117] border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-mono text-slate-500">
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {activeTicket.senderName} (You)
                  </span>
                  <span>{formatRelativeTime(activeTicket.createdAt)}</span>
                </div>
                <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                  {activeTicket.message}
                </p>
              </div>

              {/* Replies Thread */}
              <div className="space-y-3">
                <p className="font-mono text-[11px] uppercase tracking-wider text-slate-500">
                  Conversation ({replies.length})
                </p>
                {replies.length === 0 ? (
                  <p className="text-xs text-slate-500 py-3">
                    No admin replies yet. When our team responds, you&apos;ll see it here and receive an in-app notification.
                  </p>
                ) : (
                  replies.map((rep) => {
                    const isAdminReply = rep.authorRole === 'admin';
                    return (
                      <div
                        key={rep.id}
                        className={`rounded-xl p-4 border space-y-1.5 ${
                          isAdminReply
                            ? 'border-emerald-500/30 bg-emerald-500/5'
                            : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0D1117]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-mono">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                            {isAdminReply && <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />}
                            {rep.authorName}
                            {isAdminReply && (
                              <span className="text-[10px] uppercase text-emerald-600 dark:text-emerald-400">
                                Admin
                              </span>
                            )}
                          </span>
                          <span className="text-slate-400">{formatRelativeTime(rep.createdAt)}</span>
                        </div>
                        <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                          {rep.message}
                        </p>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Follow-up Composer */}
              <form onSubmit={handleReplySubmit} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                <textarea
                  rows={3}
                  required
                  maxLength={4000}
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write a follow-up message or add more details..."
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={sending || !replyText.trim()}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d15203] disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sending ? 'Sending...' : 'Send Follow-Up'}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default MyTicketsPage;
