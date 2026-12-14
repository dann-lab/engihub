import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AtSign, BadgeCheck, Bell, Calendar, CheckCheck, Gift, LifeBuoy, MessageSquare, Shield, Star, UserPlus } from 'lucide-react';
import { collection, doc, limit, onSnapshot, query, updateDoc, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { useAuth } from '../context/AuthContext';
import { AppNotification } from '../types';
import { CommunityShell } from '../components/community/CommunityShell';
import { formatRelativeTime } from '../lib/moderation';

export function NotificationsPage() {
  const { firebaseUser } = useAuth();
  const [items, setItems] = useState<AppNotification[]>([]);

  useEffect(() => {
    if (!firebaseUser) return;
    const q = query(
      collection(db, 'notifications'),
      where('recipientUid', '==', firebaseUser.uid),
      limit(50)
    );
    const unsub = onSnapshot(q, (snap) => {
      const list = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<AppNotification, 'id'>) }))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      setItems(list);
    });
    return unsub;
  }, [firebaseUser]);

  const markAllRead = async () => {
    const unread = items.filter((n) => !n.read);
    await Promise.all(
      unread.map((n) => updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => {}))
    );
  };

  const renderIcon = (type: AppNotification['type']) => {
    switch (type) {
      case 'star':
        return <Star className="w-4 h-4 text-[#E85D04] fill-[#E85D04]" />;
      case 'reply':
        return <MessageSquare className="w-4 h-4 text-sky-500" />;
      case 'follow':
        return <UserPlus className="w-4 h-4 text-emerald-500" />;
      case 'mention':
        return <AtSign className="w-4 h-4 text-[#E85D04]" />;
      case 'invite':
        return <Gift className="w-4 h-4 text-emerald-500" />;
      case 'verified':
        return <BadgeCheck className="w-4 h-4 text-emerald-500" />;
      case 'ticket_reply':
        return <LifeBuoy className="w-4 h-4 text-[#E85D04]" />;
      case 'event_reminder':
      case 'event_update':
        return <Calendar className="w-4 h-4 text-[#E85D04]" />;
      case 'account_notice':
        return <Shield className="w-4 h-4 text-[#E85D04]" />;
      default:
        return <Bell className="w-4 h-4 text-slate-400" />;
    }
  };

  return (
    <CommunityShell>
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <h1 className="font-display font-extrabold text-xl text-slate-950 dark:text-white">
          Notifications
        </h1>
        {items.some((i) => !i.read) && (
          <button
            type="button"
            onClick={() => void markAllRead()}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#E85D04] hover:underline"
          >
            <CheckCheck className="w-4 h-4" /> Mark all read
          </button>
        )}
      </div>

      {!firebaseUser ? (
        <div className="p-10 text-center text-sm text-slate-500">
          <Link to="/login" className="text-[#E85D04] font-semibold hover:underline">
            Sign in
          </Link>{' '}
          to view stars, replies, follows, and mentions.
        </div>
      ) : items.length === 0 ? (
        <div className="p-12 text-center space-y-2">
          <Bell className="w-8 h-8 text-slate-400 mx-auto" />
          <p className="font-display font-bold text-slate-950 dark:text-white">No notifications yet</p>
          <p className="text-xs text-slate-500">
            Stars, replies, mentions, new followers, and invite rewards will show up here live.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
          {items.map((n) => {
            const targetLink =
              n.type === 'ticket_reply'
                ? n.ticketId
                  ? `/tickets?ticket=${encodeURIComponent(n.ticketId)}`
                  : '/tickets'
                : n.type === 'event_reminder' || n.type === 'event_update'
                  ? n.eventId
                    ? `/events?event=${encodeURIComponent(n.eventId)}`
                    : '/events'
                  : n.type === 'account_notice'
                    ? '/profile'
                    : n.postId
                      ? `/community/post/${n.postId}`
                      : `/u/${n.actorUsername}`;
            return (
              <Link
                key={n.id}
                to={targetLink}
                onClick={() => {
                  if (!n.read) void updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => {});
                }}
                className={`flex items-start gap-3 p-4 hover:bg-slate-50 dark:hover:bg-[#151B23] transition-colors ${
                  !n.read ? 'bg-[#E85D04]/5' : ''
                }`}
              >
                <div className="mt-1 shrink-0">{renderIcon(n.type)}</div>
                <div className="flex-1 min-w-0 space-y-1">
                  <p className="text-sm text-slate-900 dark:text-slate-100">
                    <strong>{n.actorName}</strong>{' '}
                    <span className="font-mono text-xs text-slate-500">@{n.actorUsername}</span>{' '}
                    {n.type === 'star' && 'starred your post'}
                    {n.type === 'reply' && 'replied to your thread'}
                    {n.type === 'follow' && 'followed you'}
                    {n.type === 'mention' && 'mentioned you'}
                    {n.type === 'invite' && 'joined through your QR invite (+5 stars)'}
                    {n.type === 'verified' && 'approved your Verified Student badge'}
                    {n.type === 'ticket_reply' && 'replied to your Help Desk ticket'}
                    {n.type === 'event_reminder' && 'scheduled an event reminder'}
                    {n.type === 'event_update' && 'updated a campus event'}
                    {n.type === 'account_notice' && 'posted an account notice'}
                  </p>
                  {n.preview && (
                    <p className="text-xs text-slate-500 line-clamp-2">{n.preview}</p>
                  )}
                </div>
                <span className="text-[11px] font-mono text-slate-400 shrink-0">
                  {formatRelativeTime(n.createdAt)}
                </span>
              </Link>
            );
          })}
        </div>
      )}
    </CommunityShell>
  );
}
