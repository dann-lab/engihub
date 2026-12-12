import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { doc, setDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  LifeBuoy,
  Mail,
  MapPin,
  Send,
  Ticket,
} from 'lucide-react';
import { Breadcrumbs } from '../components/ui/Breadcrumbs';
import { db } from '../lib/firebase';
import { apiPost } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { HelpTicketCategory } from '../types';

const TICKET_CATEGORIES: { value: HelpTicketCategory; label: string }[] = [
  { value: 'account', label: 'Account & Login Help' },
  { value: 'bug', label: 'Bug or Error Report' },
  { value: 'tutor_notes', label: 'Engi AI Tutor & Notes' },
  { value: 'cbt', label: 'CBT Exam Practice' },
  { value: 'siwes', label: 'SIWES & Logbook' },
  { value: 'verification', label: 'Student ID Verification' },
  { value: 'other', label: 'Other / General Feedback' },
];

export function ContactPage() {
  const { authStatus, firebaseUser, profile } = useAuth();
  const { toast } = useToast();
  const isSignedIn = authStatus === 'signedIn' && Boolean(firebaseUser);

  const [mode, setMode] = useState<'ticket' | 'inquiry'>(() =>
    isSignedIn ? 'ticket' : 'inquiry'
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [university, setUniversity] = useState('');
  const [category, setCategory] = useState<HelpTicketCategory>('account');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedTicket, setSubmittedTicket] = useState<{
    id: string;
    ticketNumber: string;
  } | null>(null);
  const [submittedInquiry, setSubmittedInquiry] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isSignedIn) {
      setMode('ticket');
    }
  }, [isSignedIn]);

  useEffect(() => {
    if (profile?.fullName && !name) setName(profile.fullName);
    else if (firebaseUser?.displayName && !name) setName(firebaseUser.displayName);
    if (firebaseUser?.email && !email) setEmail(firebaseUser.email);
    if (profile?.university && !university) setUniversity(profile.university);
  }, [profile, firebaseUser, name, email, university]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) return setError('Please enter your full name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email address.');
    if (subject.trim().length < 2) return setError('Add a short subject line.');
    if (message.trim().length < 10) return setError('Message should be at least 10 characters.');

    if (mode === 'ticket' && !firebaseUser) {
      setError('Please sign in first to open a tracked Help Desk ticket, or switch to General Inquiry.');
      return;
    }

    setSubmitting(true);
    try {
      const now = new Date().toISOString();

      if (mode === 'ticket' && firebaseUser) {
        const id = `tkt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const ticketNumber = `NGN-${Math.floor(1000 + Math.random() * 9000)}`;

        await setDoc(doc(db, 'helpTickets', id), {
          ticketNumber,
          senderUid: firebaseUser.uid,
          senderName: name.trim(),
          senderEmail: email.trim(),
          senderUsername: profile?.username || '',
          university: university.trim(),
          category,
          subject: subject.trim(),
          message: message.trim(),
          status: 'open',
          replyCount: 0,
          createdAt: now,
          updatedAt: now,
        });

        // Optional server email relay when RESEND_API_KEY is configured
        apiPost('help-notify', {
          ticketNumber,
          category,
          subject: subject.trim(),
          message: message.trim(),
          senderName: name.trim(),
          senderEmail: email.trim(),
          university: university.trim(),
        }).catch(() => {});

        setSubmittedTicket({ id, ticketNumber });
        toast(`Message sent. Ticket #${ticketNumber}`, 'success');
      } else {
        const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        await setDoc(doc(db, 'contact_messages', id), {
          name: name.trim(),
          email: email.trim(),
          university: university.trim(),
          subject: subject.trim(),
          message: message.trim(),
          status: 'new',
          createdAt: now,
        });
        setSubmittedInquiry(true);
        toast('Message delivered to the NIGINE desk.', 'success');
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      console.error('[ContactPage] submission error:', code, err);
      if (code === 'permission-denied') {
        setError('Permission denied when saving your ticket. Please sign in again and retry.');
      } else {
        setError('Could not send your message right now. Check your connection and try again.');
      }
      toast('Submission failed. Please retry.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setSubmittedTicket(null);
    setSubmittedInquiry(false);
    setSubject('');
    setMessage('');
    if (!isSignedIn) {
      setName('');
      setEmail('');
      setUniversity('');
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      <Breadcrumbs items={[{ label: 'Contact & Help Desk' }]} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5 space-y-6">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04] mb-2">
              Student Help Desk
            </p>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight text-slate-950 dark:text-white">
              Talk to the NIGINE team
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Submit a Help Desk ticket for instant admin tracking and replies, suggest a missing campus, report a bug, or partner on a buildathon.
            </p>
          </div>

          <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-sm">
            <div className="flex items-start gap-3">
              <LifeBuoy className="w-5 h-5 text-[#E85D04] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">Student Help Desk</p>
                {isSignedIn ? (
                  <p className="text-slate-500 text-xs leading-relaxed">
                    Every Help Desk message is saved to the Admin Inbox with a ticket number. Track replies in{' '}
                    <Link to="/tickets" className="text-[#E85D04] font-semibold hover:underline">
                      My Help Tickets
                    </Link>
                    .
                  </p>
                ) : (
                  <p className="text-slate-500 text-xs leading-relaxed">
                    <Link to="/login?from=/contact" className="text-[#E85D04] font-semibold hover:underline">
                      Sign in
                    </Link>{' '}
                    to open a tracked ticket and get live replies inside your account.
                  </p>
                )}
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Mail className="w-5 h-5 text-[#E85D04] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">Editorial &amp; Campus Desk</p>
                <p className="text-slate-500">desk@nigine.org</p>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <MapPin className="w-5 h-5 text-[#E85D04] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-white">Campus Chapters</p>
                <p className="text-slate-500">Lagos · Akure · Ife · Zaria · Ilorin · Nsukka</p>
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7">
          {submittedTicket ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-8 text-center space-y-4">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <h2 className="font-display font-bold text-2xl text-slate-950 dark:text-white">
                Message sent. Ticket #{submittedTicket.ticketNumber}
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Your ticket is now in the NIGINE Admin Inbox. When the admin replies, you&apos;ll receive a notification and see the full thread on your tickets page.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <Link
                  to={`/tickets?ticket=${encodeURIComponent(submittedTicket.id)}`}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#E85D04] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#d15203]"
                >
                  <Ticket className="w-4 h-4" />
                  View Ticket &amp; Replies
                </Link>
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold"
                >
                  Send another message
                </button>
              </div>
            </div>
          ) : submittedInquiry ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-8 text-center space-y-4">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <h2 className="font-display font-bold text-2xl text-slate-950 dark:text-white">
                Message received
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Thanks for reaching out, {name}. Our campus desk reviews messages daily and will follow up at {email}.
              </p>
              <button
                type="button"
                onClick={resetForm}
                className="rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold"
              >
                Send another message
              </button>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              noValidate
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 sm:p-8 space-y-5"
            >
              {/* Mode Toggle */}
              <div className="grid grid-cols-2 rounded-lg bg-slate-100 dark:bg-[#0D1117] p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => {
                    setMode('ticket');
                    setError('');
                  }}
                  className={`py-2 rounded-md transition-colors ${
                    mode === 'ticket'
                      ? 'bg-white dark:bg-[#151B23] text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  Help Desk Ticket
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('inquiry');
                    setError('');
                  }}
                  className={`py-2 rounded-md transition-colors ${
                    mode === 'inquiry'
                      ? 'bg-white dark:bg-[#151B23] text-slate-950 dark:text-white shadow-xs'
                      : 'text-slate-500'
                  }`}
                >
                  General Inquiry
                </button>
              </div>

              {mode === 'ticket' && !isSignedIn && (
                <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2">
                  <span>Sign in to submit a tracked Help Desk ticket and receive replies.</span>
                  <Link
                    to="/login?from=/contact"
                    className="rounded-md bg-[#E85D04] px-3 py-1.5 text-[11px] font-semibold text-white"
                  >
                    Sign in
                  </Link>
                </div>
              )}

              {error && (
                <p role="alert" className="rounded-lg bg-rose-500/10 border border-rose-500/30 px-4 py-2.5 text-xs text-rose-600 dark:text-rose-400">
                  {error}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Full Name *
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Chinedu Eze"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                  />
                </label>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Email Address *
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@unilag.edu.ng"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  University / Polytechnic
                  <input
                    type="text"
                    value={university}
                    onChange={(e) => setUniversity(e.target.value)}
                    placeholder="e.g. FUTA, OAU, YABATECH"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                  />
                </label>

                {mode === 'ticket' ? (
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Category *
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as HelpTicketCategory)}
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-3 py-2.5 text-sm"
                    >
                      {TICKET_CATEGORIES.map((c) => (
                        <option key={c.value} value={c.value}>
                          {c.label}
                        </option>
                      ))}
                    </select>
                  </label>
                ) : (
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Subject *
                    <input
                      type="text"
                      required
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="Campus buildathon / Partnership"
                      className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                    />
                  </label>
                )}
              </div>

              {mode === 'ticket' && (
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Subject *
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Short summary of your issue or request"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                  />
                </label>
              )}

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Message *
                <textarea
                  rows={5}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Describe what happened or how our team can help..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                />
              </label>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="submit"
                  disabled={submitting || (mode === 'ticket' && !isSignedIn)}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#E85D04] px-6 py-3 text-sm font-semibold text-white hover:bg-[#d15203] disabled:opacity-50 transition-colors"
                >
                  <Send className="w-4 h-4" />
                  {submitting
                    ? 'Sending...'
                    : mode === 'ticket'
                      ? 'Submit Help Ticket'
                      : 'Send Inquiry'}
                </button>

                {isSignedIn && (
                  <Link
                    to="/tickets"
                    className="text-xs font-semibold text-[#E85D04] hover:underline"
                  >
                    View my existing tickets →
                  </Link>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
