import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Award, Copy, Download, QrCode, ScanLine, Users } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { CommunityShell } from '../components/community/CommunityShell';
import { QRScanner } from '../components/community/QRScanner';
import { downloadDataUrl, generateBrandedQR } from '../lib/qrUtils';
import { getConnectorTier, InviteReferral } from '../types';
import { formatRelativeTime } from '../lib/moderation';
import { registerFirestoreListener } from '../lib/sessionCleanup';

export function InvitesPage() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState<'invite' | 'scanner'>(
    params.get('tab') === 'scanner' ? 'scanner' : 'invite'
  );
  const { firebaseUser, profile, isEmailVerified, requireVerifiedEmail } = useAuth();
  const { toast } = useToast();
  const [qrUrl, setQrUrl] = useState('');
  const [referrals, setReferrals] = useState<InviteReferral[]>([]);

  const siteBase = import.meta.env.VITE_SITE_URL || window.location.origin;
  const inviteLink = profile ? `${siteBase}/signup?ref=${profile.username}` : '';

  useEffect(() => {
    if (!profile || !inviteLink) return;
    generateBrandedQR(inviteLink, {
      size: 360,
      label: `INVITE BY @${profile.username.toUpperCase()}`,
    })
      .then(setQrUrl)
      .catch(() => {});
  }, [profile, inviteLink]);

  useEffect(() => {
    if (!firebaseUser) return;
    const q = query(collection(db, 'invites'), where('inviterUid', '==', firebaseUser.uid));
    const unsub = registerFirestoreListener(
      onSnapshot(q, (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<InviteReferral, 'id'>) }))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        setReferrals(list);
      })
    );
    return unsub;
  }, [firebaseUser]);

  const refCount = Math.max(profile?.referralsCount || 0, referrals.length);
  const connector = getConnectorTier(refCount);

  return (
    <CommunityShell>
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 space-y-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-950 dark:text-white">
            QR Invites &amp; Campus Scanner
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Earn +5 bonus stars per friend who signs up with your code and reach Connector milestones (5, 10, 25).
          </p>
        </div>

        <div className="grid grid-cols-2 rounded-lg bg-slate-100 dark:bg-[#151B23] p-1 text-xs font-semibold">
          <button
            type="button"
            onClick={() => setTab('invite')}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-md transition-colors ${
              tab === 'invite'
                ? 'bg-white dark:bg-[#0D1117] text-slate-950 dark:text-white'
                : 'text-slate-500'
            }`}
          >
            <QrCode className="w-3.5 h-3.5" /> My Invite QR
          </button>
          <button
            type="button"
            onClick={() => setTab('scanner')}
            className={`inline-flex items-center justify-center gap-1.5 py-2 rounded-md transition-colors ${
              tab === 'scanner'
                ? 'bg-white dark:bg-[#0D1117] text-slate-950 dark:text-white'
                : 'text-slate-500'
            }`}
          >
            <ScanLine className="w-3.5 h-3.5" /> Scan QR Code
          </button>
        </div>
      </div>

      <div className="p-5 sm:p-6">
        {tab === 'scanner' ? (
          <QRScanner />
        ) : !firebaseUser || !profile ? (
          <div className="text-center py-10 space-y-4">
            <QrCode className="w-10 h-10 text-[#E85D04] mx-auto" />
            <h2 className="font-display font-bold text-lg text-slate-950 dark:text-white">
              Sign in to get your branded NIGINE QR invite card
            </h2>
            <div className="flex items-center justify-center gap-2.5">
              <Link
                to="/login"
                className="inline-block rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold text-slate-800 dark:text-slate-200"
              >
                Sign In
              </Link>
              <Link
                to="/signup"
                className="inline-block rounded-lg bg-[#E85D04] px-5 py-2.5 text-xs font-semibold text-white"
              >
                Create Account
              </Link>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {!isEmailVerified && (
              <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-4 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-3">
                <span>Verify your email before sharing or downloading your invite link.</span>
                <Link
                  to="/verify-email"
                  className="rounded-lg bg-[#E85D04] px-3 py-1.5 font-semibold text-white hover:bg-[#d15203]"
                >
                  Verify email
                </Link>
              </div>
            )}

            {/* QR Card */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151B23] p-6 flex flex-col items-center text-center space-y-4">
              {qrUrl ? (
                <img
                  src={qrUrl}
                  alt={`Branded NIGINE QR invite for @${profile.username}`}
                  className="w-60 sm:w-64 rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm"
                />
              ) : (
                <div className="w-60 h-64 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
              )}

              <div className="w-full max-w-md space-y-2">
                <div className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-3 py-2 font-mono text-xs text-slate-700 dark:text-slate-300 truncate">
                  {inviteLink}
                </div>
                <div className="flex flex-wrap justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!requireVerifiedEmail('invite classmates')) return;
                      navigator.clipboard?.writeText(inviteLink);
                      toast('Invite link copied!', 'success');
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-4 py-2 text-xs font-semibold text-white hover:bg-[#d15203]"
                  >
                    <Copy className="w-3.5 h-3.5" /> Copy Invite Link
                  </button>
                  {qrUrl && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!requireVerifiedEmail('invite classmates')) return;
                        downloadDataUrl(qrUrl, `nigine-invite-${profile.username}.png`);
                        toast('Branded QR PNG downloaded.', 'success');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-semibold hover:border-[#E85D04]"
                    >
                      <Download className="w-3.5 h-3.5" /> Download QR PNG
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Connector Badge Milestones */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Award className="w-5 h-5 text-[#E85D04]" />
                  <h2 className="font-display font-bold text-base text-slate-950 dark:text-white">
                    Connector Milestones
                  </h2>
                </div>
                <span className="font-mono text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                  {connector.tier === 'None' ? 'Next badge at 5' : connector.tier}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                {[5, 10, 25].map((m) => {
                  const reached = refCount >= m;
                  return (
                    <div
                      key={m}
                      className={`rounded-lg border p-3 ${
                        reached
                          ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-800 text-slate-500'
                      }`}
                    >
                      <p className="font-display font-extrabold text-xl tabular-nums">{m}</p>
                      <p className="text-[11px] font-mono">
                        {m === 5 ? 'Connector I' : m === 10 ? 'Connector II' : 'Chief Connector'}
                      </p>
                    </div>
                  );
                })}
              </div>

              <p className="text-xs text-slate-500">
                Total invites completed: <strong className="font-mono text-slate-900 dark:text-white">{refCount}</strong> ({refCount * 5} bonus stars earned)
              </p>
            </div>

            {/* Referral History */}
            <div className="space-y-3">
              <h3 className="font-display font-bold text-sm text-slate-950 dark:text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-[#E85D04]" /> Students You Invited
              </h3>
              {referrals.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Share your QR card in your department WhatsApp group or during SWEP lab to start tracking referrals.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                  {referrals.map((r) => (
                    <div key={r.id} className="p-3.5 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-semibold text-slate-950 dark:text-white">
                          {r.inviteeName || 'Student'}{' '}
                          {r.inviteeUsername && (
                            <Link to={`/u/${r.inviteeUsername}`} className="font-mono text-[#E85D04] hover:underline">
                              @{r.inviteeUsername}
                            </Link>
                          )}
                        </p>
                      </div>
                      <span className="font-mono text-slate-400">{formatRelativeTime(r.createdAt)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </CommunityShell>
  );
}
