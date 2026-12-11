import React, { useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { CheckCircle2, Mail, MapPin, Send } from 'lucide-react';
import { Breadcrumbs } from '../components/ui/Breadcrumbs';
import { db } from '../lib/firebase';
import { useToast } from '../context/ToastContext';

export function ContactPage() {
  const { toast } = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [university, setUniversity] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (name.trim().length < 2) return setError('Please enter your full name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError('Enter a valid email address.');
    if (subject.trim().length < 2) return setError('Add a short subject line.');
    if (message.trim().length < 10) return setError('Message should be at least 10 characters.');

    setSubmitting(true);
    try {
      const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      await setDoc(doc(db, 'contact_messages', id), {
        name: name.trim(),
        email: email.trim(),
        university: university.trim(),
        subject: subject.trim(),
        message: message.trim(),
        status: 'new',
        createdAt: new Date().toISOString(),
      });
      setSubmitted(true);
      toast('Message delivered to the NIGINE desk.', 'success');
    } catch {
      setError('Could not send your message right now. Check your connection and try again.');
      toast('Submission failed. Please retry.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
      <Breadcrumbs items={[{ label: 'Contact' }]} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-5 space-y-6">
          <div>
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04] mb-2">
              Get in Touch
            </p>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight text-slate-950 dark:text-white">
              Talk to the NIGINE team
            </h1>
            <p className="mt-3 text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
              Partner on a campus buildathon, submit a missing polytechnic or university, share past questions, or report an issue.
            </p>
          </div>

          <div className="space-y-4 pt-4 border-t border-slate-200 dark:border-slate-800 text-sm">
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
          {submitted ? (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-8 text-center space-y-4">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto" />
              <h2 className="font-display font-bold text-2xl text-slate-950 dark:text-white">
                Message received
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Thanks for reaching out, {name}. Our campus desk reviews messages daily and will reply to {email}.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSubmitted(false);
                  setName('');
                  setEmail('');
                  setUniversity('');
                  setSubject('');
                  setMessage('');
                }}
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
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Subject *
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Campus buildathon / Resource submission"
                    className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                  />
                </label>
              </div>

              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Message *
                <textarea
                  rows={5}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us what you are working on or how we can help..."
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3.5 py-2.5 text-sm"
                />
              </label>

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 rounded-lg bg-[#E85D04] px-6 py-3 text-sm font-semibold text-white hover:bg-[#d15203] disabled:opacity-50 transition-colors"
              >
                <Send className="w-4 h-4" />
                {submitting ? 'Sending...' : 'Send Message'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
