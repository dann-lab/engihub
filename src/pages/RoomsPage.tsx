import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Hash, Plus, Users, X } from 'lucide-react';
import { collection, limit, onSnapshot, query, setDoc, doc, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { CommunityPost, CommunityRoom } from '../types';
import { SEED_POSTS, SEED_ROOMS } from '../data/seedData';
import { CommunityShell } from '../components/community/CommunityShell';
import { PostComposer } from '../components/community/PostComposer';
import { PostCard } from '../components/community/PostCard';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { slugify } from '../lib/moderation';
import { ENGINEERING_DISCIPLINES } from '../data/universities';

export function RoomsPage() {
  const { roomId } = useParams<{ roomId?: string }>();
  const { firebaseUser, profile, requireVerifiedEmail } = useAuth();
  const { toast } = useToast();
  const [rooms, setRooms] = useState<CommunityRoom[]>(SEED_ROOMS);
  const [category, setCategory] = useState<'all' | 'university' | 'discipline' | 'project'>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [roomName, setRoomName] = useState('');
  const [roomCat, setRoomCat] = useState<'university' | 'discipline' | 'project'>('university');
  const [roomDesc, setRoomDesc] = useState('');
  const [roomUni, setRoomUni] = useState('');
  const [roomDisc, setRoomDisc] = useState<string>(ENGINEERING_DISCIPLINES[0]);
  const [roomPosts, setRoomPosts] = useState<CommunityPost[]>([]);
  const [starredIds, setStarredIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    const q = query(collection(db, 'rooms'), where('category', 'in', ['discipline', 'university', 'project']), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const live = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityRoom, 'id'>) }));
        const liveIds = new Set(live.map((r) => r.id));
        setRooms([...live, ...SEED_ROOMS.filter((s) => !liveIds.has(s.id))]);
      },
      () => setRooms(SEED_ROOMS)
    );
    return unsub;
  }, []);

  useEffect(() => {
    if (!roomId) return;
    const q = query(
      collection(db, 'posts'),
      where('visibility', '==', 'public'),
      where('roomId', '==', roomId),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const live = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<CommunityPost, 'id'>) }))
          .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        const seedForRoom = SEED_POSTS.filter((p) => p.roomId === roomId);
        setRoomPosts([...live, ...seedForRoom]);
      },
      () => setRoomPosts(SEED_POSTS.filter((p) => p.roomId === roomId))
    );
    return unsub;
  }, [roomId]);

  const activeRoom = rooms.find((r) => r.id === roomId);

  const filteredRooms = useMemo(() => {
    if (category === 'all') return rooms;
    return rooms.filter((r) => r.category === category);
  }, [rooms, category]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile || roomName.trim().length < 3) return;
    if (!requireVerifiedEmail('create rooms')) return;
    const slug = slugify(roomName) || `room-${Date.now()}`;
    const id = `${slug}_${Math.random().toString(36).slice(2, 5)}`;
    try {
      await setDoc(doc(db, 'rooms', id), {
        name: roomName.trim(),
        slug,
        category: roomCat,
        university: roomUni.trim(),
        discipline: roomDisc,
        description: roomDesc.trim() || 'Nigerian engineering study and project room.',
        membersCount: 1,
        createdBy: firebaseUser.uid,
        createdAt: new Date().toISOString(),
      });
      setCreateOpen(false);
      setRoomName('');
      setRoomDesc('');
      toast('Room created! Course mates can join right away.', 'success');
    } catch {
      toast('Could not create room.', 'error');
    }
  };

  if (roomId && activeRoom) {
    return (
      <CommunityShell>
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 space-y-2">
          <Link
            to="/community/rooms"
            className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-500 hover:text-[#E85D04]"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> All Rooms
          </Link>
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-display font-extrabold text-xl text-slate-950 dark:text-white flex items-center gap-2">
                <Hash className="w-5 h-5 text-[#E85D04]" />
                {activeRoom.name}
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1">
                {activeRoom.description}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-500 shrink-0">
              {activeRoom.membersCount} members
            </span>
          </div>
        </div>

        <PostComposer
          roomId={activeRoom.id}
          placeholder={`Post an update, question, or lab sheet in ${activeRoom.name}...`}
        />

        {roomPosts.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            No posts in {activeRoom.name} yet. Start the conversation above.
          </div>
        ) : (
          roomPosts.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              isStarred={starredIds.has(post.id)}
              onStarToggle={(p, next) =>
                setStarredIds((prev) => {
                  const s = new Set(prev);
                  if (next) s.add(p.id);
                  else s.delete(p.id);
                  return s;
                })
              }
            />
          ))
        )}
      </CommunityShell>
    );
  }

  return (
    <CommunityShell>
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
        <div>
          <h1 className="font-display font-extrabold text-xl text-slate-950 dark:text-white">
            University &amp; Discipline Rooms
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Dedicated spaces by school, level, and engineering department.
          </p>
        </div>
        {firebaseUser && profile && (
          <button
            type="button"
            onClick={() => {
              if (!requireVerifiedEmail('create rooms')) return;
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#E85D04] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#d15203]"
          >
            <Plus className="w-3.5 h-3.5" /> New Room
          </button>
        )}
      </div>

      <div className="flex gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800 overflow-x-auto text-xs">
        {(['all', 'university', 'discipline', 'project'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-3 py-1.5 rounded-lg font-semibold capitalize transition-colors ${
              category === cat
                ? 'bg-[#0D1117] dark:bg-white text-white dark:text-slate-950'
                : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      <div className="divide-y divide-slate-200 dark:divide-slate-800/80">
        {filteredRooms.map((room) => (
          <Link
            key={room.id}
            to={`/community/rooms/${room.id}`}
            className="block p-5 hover:bg-slate-50 dark:hover:bg-[#151B23]/70 transition-colors"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="font-display font-bold text-base text-slate-950 dark:text-white flex items-center gap-1.5">
                  <Hash className="w-4 h-4 text-[#E85D04]" />
                  {room.name}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">{room.description}</p>
                <p className="text-[11px] font-mono text-slate-500 pt-1">
                  {room.category.toUpperCase()}
                  {room.university ? ` · ${room.university}` : ''}
                  {room.discipline ? ` · ${room.discipline}` : ''}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-mono text-slate-500 shrink-0">
                <Users className="w-3.5 h-3.5" /> {room.membersCount}
              </span>
            </div>
          </Link>
        ))}
      </div>

      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setCreateOpen(false)}
          className="fixed inset-0 z-[105] bg-slate-950/70 flex items-center justify-center p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateRoom}
            className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-lg text-slate-950 dark:text-white">
                Create a Student Room
              </h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>
            <label className="block text-xs font-semibold">
              Room Name *
              <input
                type="text"
                required
                minLength={3}
                maxLength={100}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder="e.g. Mechanical 300L UNILORIN"
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-semibold">
                Category
                <select
                  value={roomCat}
                  onChange={(e) => setRoomCat(e.target.value as typeof roomCat)}
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-2 text-xs"
                >
                  <option value="university">University</option>
                  <option value="discipline">Discipline</option>
                  <option value="project">Project / SIWES</option>
                </select>
              </label>
              <label className="block text-xs font-semibold">
                School Short Code
                <input
                  type="text"
                  value={roomUni}
                  onChange={(e) => setRoomUni(e.target.value)}
                  placeholder="e.g. FUTA"
                  className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-xs"
                />
              </label>
            </div>
            <label className="block text-xs font-semibold">
              Discipline
              <select
                value={roomDisc}
                onChange={(e) => setRoomDisc(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0D1117] px-2.5 py-2 text-xs"
              >
                {ENGINEERING_DISCIPLINES.map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-semibold">
              Description
              <textarea
                rows={3}
                maxLength={260}
                value={roomDesc}
                onChange={(e) => setRoomDesc(e.target.value)}
                placeholder="What courses, labs, or projects will students share here?"
                className="mt-1.5 w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent px-3 py-2 text-sm"
              />
            </label>
            <button
              type="submit"
              className="w-full rounded-lg bg-[#E85D04] py-2.5 text-xs font-semibold text-white hover:bg-[#d15203]"
            >
              Create Room
            </button>
          </form>
        </div>
      )}
    </CommunityShell>
  );
}
