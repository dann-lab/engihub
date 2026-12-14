export type EngineeringLevel = '100L' | '200L' | '300L' | '400L' | '500L' | 'Graduate';

export type ReputationTier = 'Rookie' | 'Builder' | 'Engineer' | 'Chief';

export type ConnectorTier = 'None' | 'Connector I' | 'Connector II' | 'Chief Connector';

export type TutorMode = 'new' | 'exam' | 'deep' | 'socratic' | 'reallife' | 'checkwork';

export interface SiwesStudentProfile {
  discipline: string;
  level: EngineeringLevel;
  preferredStates: string[];
  preferredCities: string;
  willingToRelocate: boolean;
  skills: string[];
  availability: string;
  cvUrl?: string;
  cvFileName?: string;
  alertsEnabled?: boolean;
}

export interface UserPrivate {
  uid: string;
  email: string;
  role: 'student' | 'admin';
  referredBy?: string;
  verificationStatus?: 'none' | 'pending' | 'approved' | 'rejected';
  blockedUids?: string[];
  mutedUids?: string[];
  bookmarkedPostIds?: string[];
  rsvpEventIds?: string[];
  streakCount?: number;
  lastStudyDate?: string;
  totalQuestionsAnswered?: number;
  totalCorrectAnswers?: number;
  examDate?: string;
  examTitle?: string;
  preferredTutorStyle?: TutorMode;
  siwesProfile?: SiwesStudentProfile;
  onboardingDraft?: Record<string, unknown>;
  onboarded: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface StudentProfile {
  uid: string;
  fullName: string;
  username: string;
  university: string;
  universityShort?: string;
  discipline: string;
  level: EngineeringLevel;
  bio?: string;
  website?: string;
  avatarUrl?: string;
  bannerUrl?: string;
  isNigerianStudent: boolean;
  verifiedStudent: boolean;
  starsReceived: number;
  referralsCount: number;
  followersCount: number;
  followingCount: number;
  role?: 'student' | 'admin';
  joinedAt: string;
  updatedAt?: string;
}

export interface LinkPreview {
  url: string;
  domain: string;
  title: string;
}

export interface QuotePostSummary {
  id: string;
  authorName: string;
  authorUsername: string;
  authorUniversity?: string;
  content: string;
}

export interface CommunityPost {
  id: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar?: string;
  authorUniversity?: string;
  authorDiscipline?: string;
  authorVerified?: boolean;
  content: string;
  images?: string[];
  hashtags?: string[];
  mentions?: string[];
  linkPreview?: LinkPreview;
  roomId?: string;
  repostOfId?: string;
  quotePost?: QuotePostSummary;
  starsCount: number;
  repliesCount: number;
  repostsCount: number;
  visibility: 'public' | 'hidden';
  createdAt: string;
  updatedAt?: string;
  isSeed?: boolean;
}

export interface PostReply {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorUsername: string;
  authorAvatar?: string;
  authorVerified?: boolean;
  content: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  recipientUid: string;
  actorUid: string;
  actorName: string;
  actorUsername: string;
  type: 'star' | 'reply' | 'follow' | 'mention' | 'repost' | 'invite' | 'verified' | 'ticket_reply' | 'event_reminder' | 'event_update' | 'account_notice';
  postId?: string;
  ticketId?: string;
  eventId?: string;
  preview?: string;
  read: boolean;
  createdAt: string;
}

export type ProfileDeletionStatus = 'pending' | 'approved' | 'rejected';

export interface ProfileDeletionRequest {
  uid: string;
  username: string;
  fullName: string;
  email: string;
  university?: string;
  reason?: string;
  status: ProfileDeletionStatus;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export type HelpTicketStatus = 'open' | 'in_progress' | 'resolved';

export type HelpTicketCategory =
  | 'account'
  | 'bug'
  | 'tutor_notes'
  | 'cbt'
  | 'siwes'
  | 'verification'
  | 'other';

export interface HelpTicket {
  id: string;
  ticketNumber: string;
  senderUid: string;
  senderName: string;
  senderEmail: string;
  senderUsername?: string;
  university?: string;
  category: HelpTicketCategory;
  subject: string;
  message: string;
  status: HelpTicketStatus;
  replyCount?: number;
  lastReplyAt?: string;
  lastReplyBy?: 'student' | 'admin';
  createdAt: string;
  updatedAt: string;
}

export interface HelpTicketReply {
  id: string;
  ticketId: string;
  authorUid: string;
  authorName: string;
  authorRole: 'student' | 'admin';
  message: string;
  createdAt: string;
}

export interface Conversation {
  id: string;
  participants: string[];
  participantProfiles?: Record<
    string,
    {
      fullName: string;
      username: string;
      avatarUrl?: string;
      universityShort?: string;
    }
  >;
  lastMessage?: string;
  lastSenderUid?: string;
  unreadCounts?: Record<string, number>;
  lastReadAt?: Record<string, string>;
  typing?: Record<string, string>;
  updatedAt: string;
}

export interface DirectMessage {
  id: string;
  senderUid: string;
  text: string;
  imageUrl?: string;
  createdAt: string;
  status?: 'sending' | 'sent' | 'failed';
  errorDetail?: string;
}

export interface CommunityRoom {
  id: string;
  name: string;
  slug: string;
  category: 'discipline' | 'university' | 'project';
  university?: string;
  discipline?: string;
  description: string;
  membersCount: number;
  createdBy: string;
  createdAt: string;
}

export interface ModerationReport {
  id: string;
  reporterUid: string;
  targetType: 'post' | 'user' | 'tutor_answer' | 'cbt_question' | 'siwes_placement';
  targetId: string;
  reason: string;
  status: 'open' | 'resolved' | 'dismissed';
  createdAt: string;
}

export interface VerificationRequest {
  id: string;
  uid: string;
  fullName: string;
  username: string;
  university: string;
  method: 'school_email' | 'student_id';
  schoolEmail?: string;
  idPhotoUrl?: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
}

export interface InviteReferral {
  id: string;
  inviterUid: string;
  inviterUsername: string;
  inviteeUid: string;
  inviteeName?: string;
  inviteeUsername?: string;
  createdAt: string;
}

export type CmsContentType = 'blog' | 'event' | 'resource' | 'announcement' | 'featured';

export interface CmsContent {
  id: string;
  type: CmsContentType;
  title: string;
  slug: string;
  summary: string;
  body?: string;
  coverImage?: string;
  category?: string;
  university?: string;
  discipline?: string;
  level?: string;
  eventDate?: string;
  eventEndDate?: string;
  eventLocation?: string;
  eventCapacity?: number;
  venueLat?: number;
  venueLng?: number;
  venuePlaceId?: string;
  venueAddress?: string;
  onlineLink?: string;
  timezone?: string;
  resourceUrl?: string;
  authorName?: string;
  status: 'draft' | 'scheduled' | 'published';
  publishAt?: string;
  createdAt: string;
  updatedAt?: string;
  isSeed?: boolean;
}

export type EventRsvpStatus = 'going' | 'maybe' | 'not_going' | 'waitlist';

export interface EventRsvpRecord {
  uid: string;
  eventId: string;
  fullName: string;
  username: string;
  avatarUrl?: string;
  university?: string;
  status: EventRsvpStatus;
  reminderMinutes?: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface EventStatsAttendeePreview {
  uid: string;
  fullName: string;
  username: string;
  avatarUrl?: string;
}

export interface EventStats {
  eventId: string;
  goingCount: number;
  maybeCount: number;
  waitlistCount: number;
  capacity?: number;
  attendeesPreview: EventStatsAttendeePreview[];
  updatedAt: string;
}

export interface EventReminder {
  id: string;
  uid: string;
  eventId: string;
  eventTitle: string;
  eventDate: string;
  eventLocation: string;
  university?: string;
  leadMinutes: number;
  remindAt: string;
  triggered: boolean;
  dismissed: boolean;
  createdAt: string;
  updatedAt: string;
}

// ===== AI TUTOR TYPES =====
export interface TutorMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  mode?: TutorMode;
  createdAt: string;
}

export interface TutorSession {
  id: string;
  uid: string;
  title: string;
  courseCode: string;
  discipline: string;
  level: string;
  mode: TutorMode;
  messages: TutorMessage[];
  createdAt: string;
  updatedAt: string;
}

// ===== NOTES EXPLAINER TYPES =====
export interface NoteSection {
  heading: string;
  explanation: string;
  sourceRef: string;
}

export interface NoteGlossaryItem {
  term: string;
  definition: string;
}

export interface NoteFormulaItem {
  name: string;
  formula: string;
  variables: string;
}

export interface NoteExamQuestion {
  question: string;
  keyPoints: string;
}

export interface NoteFlashcard {
  front: string;
  back: string;
}

export interface StudyNote {
  id: string;
  uid: string;
  title: string;
  courseCode: string;
  fileType: 'pdf' | 'docx' | 'pptx' | 'image' | 'text' | 'tutor_saved';
  fileName?: string;
  storagePath?: string;
  fileUrl?: string;
  summary: string;
  sections: NoteSection[];
  glossary: NoteGlossaryItem[];
  formulas: NoteFormulaItem[];
  examQuestions: NoteExamQuestion[];
  flashcards: NoteFlashcard[];
  rawTextExcerpt: string;
  createdAt: string;
  updatedAt: string;
}

export interface NoteChunk {
  id: string;
  uid: string;
  noteId: string;
  index: number;
  label: string;
  text: string;
}

// ===== COURSES & CBT TYPES =====
export interface EngineeringCourse {
  id: string;
  code: string;
  title: string;
  discipline: string;
  level: EngineeringLevel;
  semester: 'First' | 'Second';
  units: number;
  summary: string;
  topics: string[];
  isSeed?: boolean;
}

export type CbtQuestionType = 'mcq' | 'true_false' | 'numerical' | 'short';

export interface CbtQuestion {
  id: string;
  type: CbtQuestionType;
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
  question: string;
  options: string[];
  correctAnswer: string;
  unit?: string;
  explanation: string;
  wrongOptionNotes?: string;
}

export interface CbtSet {
  id: string;
  title: string;
  courseCode: string;
  discipline: string;
  level: string;
  source: 'admin' | 'student' | 'ai';
  difficulty: 'easy' | 'medium' | 'hard' | 'mixed';
  timeLimitMinutes: number;
  questions: CbtQuestion[];
  createdBy: string;
  creatorName?: string;
  status: 'published' | 'draft';
  createdAt: string;
  isSeed?: boolean;
}

export interface CbtAttempt {
  id: string;
  uid: string;
  setId: string;
  setTitle: string;
  courseCode: string;
  mode: 'practice' | 'exam';
  scorePercent: number;
  correctCount: number;
  totalQuestions: number;
  durationSeconds: number;
  topicBreakdown: Record<string, { correct: number; total: number }>;
  weakTopics: string[];
  createdAt: string;
}

// ===== SIWES HUB TYPES =====
export interface SiwesPlacement {
  id: string;
  companyName: string;
  industry: string;
  disciplines: string[];
  state: string;
  city: string;
  lat: number;
  lng: number;
  companySize: 'Startup' | 'Mid-size' | 'Enterprise' | 'Government / Parastatal';
  stipend: 'Paid' | 'Unpaid' | 'Varies';
  accommodation: boolean;
  officialUrl: string;
  verifyBeforeApplying: boolean;
  summary: string;
  typicalRoles: string[];
  applicationWindow?: string;
  status: 'approved' | 'pending';
  submittedBy: string;
  submittedByName?: string;
  createdAt: string;
  isSeed?: boolean;
}

export interface SiwesReview {
  id: string;
  placementId: string;
  authorId: string;
  authorName: string;
  authorUniversity: string;
  authorDiscipline: string;
  year: string;
  supervision: number;
  learning: number;
  stipend: number;
  safety: number;
  comment: string;
  createdAt: string;
}

export type SiwesAppStatus = 'Saved' | 'Applied' | 'Interview' | 'Offer' | 'Rejected';

export interface SiwesApplication {
  id: string;
  uid: string;
  placementId?: string;
  companyName: string;
  state: string;
  role: string;
  status: SiwesAppStatus;
  reminderDate?: string;
  notes?: string;
  updatedAt: string;
  createdAt: string;
}

export interface LogbookEntry {
  id: string;
  uid: string;
  entryDate: string;
  weekNumber: number;
  department: string;
  rawActivity: string;
  polishedEntry?: string;
  skillsUsed?: string[];
  supervisorNote?: string;
  createdAt: string;
  updatedAt: string;
}

export function getReputationTier(stars: number): {
  tier: ReputationTier;
  nextAt: number | null;
  min: number;
} {
  if (stars >= 250) return { tier: 'Chief', nextAt: null, min: 250 };
  if (stars >= 75) return { tier: 'Engineer', nextAt: 250, min: 75 };
  if (stars >= 20) return { tier: 'Builder', nextAt: 75, min: 20 };
  return { tier: 'Rookie', nextAt: 20, min: 0 };
}

export function getConnectorTier(invites: number): {
  tier: ConnectorTier;
  milestone: number | null;
} {
  if (invites >= 25) return { tier: 'Chief Connector', milestone: null };
  if (invites >= 10) return { tier: 'Connector II', milestone: 25 };
  if (invites >= 5) return { tier: 'Connector I', milestone: 10 };
  return { tier: 'None', milestone: 5 };
}
