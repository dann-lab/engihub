import React, { Suspense, lazy, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import {
  ArrowRight,
  BookOpen,
  Calculator,
  Calendar,
  Compass,
  QrCode,
  Star,
  Users,
} from 'lucide-react';
import { TechnicalDiagramSVG } from '../components/home/TechnicalDiagramSVG';

const BlueprintHeroCanvas = lazy(() =>
  import('../components/home/BlueprintHeroCanvas').then((m) => ({
    default: m.BlueprintHeroCanvas,
  }))
);
import { MagneticButton } from '../components/ui/MagneticButton';
import { SafeImage } from '../components/ui/SafeImage';
import { MEDIA } from '../data/media';
import { useCmsContent } from '../hooks/useCmsData';
import { useDeviceCapabilities } from '../hooks/useDeviceCapabilities';
import { formatFullDate } from '../lib/moderation';

gsap.registerPlugin(ScrollTrigger);

const CAMPUS_STRIP = [
  'UNILAG',
  'FUTA',
  'OAU',
  'ABU ZARIA',
  'UNILORIN',
  'UI',
  'UNN',
  'COVENANT',
  'FUTO',
  'UNIBEN',
  'UNIPORT',
  'YABATECH',
  'LAUTECH',
  'FUPRE',
  'UNIZIK',
  'BUK',
];

const DISCIPLINE_CARDS = [
  {
    code: '01',
    title: 'Power, Solar & Electrical Systems',
    schools: 'FUTA · UNILAG · UNN',
    summary: 'Inverter sizing sheets, load-flow calculations, and rooftop microgrid builds shared by final-year students.',
    image: MEDIA.powerSolar,
  },
  {
    code: '02',
    title: 'Civil & Structural Engineering',
    schools: 'UNILAG · ABU · UNIBEN',
    summary: 'BS 8110 concrete design notes, bridge site logs, soil lab sheets, and real SIWES field reports.',
    image: MEDIA.civilSite,
  },
  {
    code: '03',
    title: 'Mechanical & Fabrication Workshops',
    schools: 'ABU · OAU · UNILORIN',
    summary: 'SWEP lathe notes, thermodynamics steam tables, CAD models, and machining tolerances from campus workshops.',
    image: MEDIA.mechanicalShop,
  },
  {
    code: '04',
    title: 'Embedded Hardware & PCB Design',
    schools: 'UNILORIN · CU · FUTO',
    summary: 'STM32 and ESP32 schematics, local component sourcing guides, and oscilloscope debugging threads.',
    image: MEDIA.embeddedPcb,
  },
];

const STORY_STEPS = [
  {
    num: '01',
    title: 'Post real lab builds, not just slides',
    body: 'Share photos of your breadboard, concrete cube test, or SolidWorks assembly. Students across Nigeria star useful posts and help you troubleshoot before defence day.',
  },
  {
    num: '02',
    title: 'Grab past questions and run quick calculations',
    body: 'Switch from the feed straight into 5.0 CGPA checks, solar inverter sizing, beam bending moments, and curated past papers that still load when campus network drops.',
  },
  {
    num: '03',
    title: 'Meet course mates across campuses with QR invites',
    body: 'Join rooms like Mechanical 300L UNILORIN or Power Systems NG, scan QR codes at buildathons, and build a verified engineering reputation from 100L to graduation.',
  },
];

const METRICS = [
  { value: 40, suffix: '+', label: 'Nigerian universities & polytechnics supported' },
  { value: 16, suffix: '', label: 'Engineering disciplines covered in rooms' },
  { value: 4, suffix: '', label: 'Offline-ready engineering calculators' },
  { value: 500, suffix: 'L', label: 'Built for 100L freshers through graduates' },
];

export function HomePage() {
  const navigate = useNavigate();
  const rootRef = useRef<HTMLDivElement>(null);
  const { lightenEffects } = useDeviceCapabilities();
  const { items: cmsItems } = useCmsContent();

  const announcement = cmsItems.find((i) => i.type === 'announcement');
  const featuredEvents = cmsItems.filter((i) => i.type === 'event').slice(0, 3);
  const featuredBlogs = cmsItems.filter((i) => i.type === 'blog').slice(0, 3);

  useEffect(() => {
    if (lightenEffects || !rootRef.current) return;

    const ctx = gsap.context(() => {
      // Split-word hero headline entrance
      gsap.from('.hero-word', {
        yPercent: 105,
        opacity: 0,
        duration: 0.85,
        stagger: 0.06,
        ease: 'power3.out',
      });

      gsap.from('.hero-fade', {
        y: 22,
        opacity: 0,
        duration: 0.75,
        stagger: 0.1,
        delay: 0.25,
        ease: 'power2.out',
      });

      // Scroll-triggered reveals
      gsap.utils.toArray<HTMLElement>('.reveal-up').forEach((el) => {
        gsap.from(el, {
          y: 34,
          opacity: 0,
          duration: 0.7,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 84%',
            once: true,
          },
        });
      });

      // Number counters
      gsap.utils.toArray<HTMLElement>('.stat-counter').forEach((el) => {
        const target = Number(el.dataset.target || 0);
        const obj = { val: 0 };
        gsap.to(obj, {
          val: target,
          duration: 1.4,
          ease: 'power2.out',
          scrollTrigger: {
            trigger: el,
            start: 'top 86%',
            once: true,
          },
          onUpdate: () => {
            el.textContent = String(Math.round(obj.val));
          },
        });
      });

      // Parallax visual layer
      gsap.to('.hero-photo-parallax', {
        yPercent: -6,
        ease: 'none',
        scrollTrigger: {
          trigger: '.hero-photo-frame',
          start: 'top bottom',
          end: 'bottom top',
          scrub: true,
        },
      });

      // Desktop-only pinned storytelling section
      const mm = gsap.matchMedia();
      mm.add('(min-width: 1024px)', () => {
        const pinEl = rootRef.current?.querySelector('.story-pin-visual');
        const pinWrap = rootRef.current?.querySelector('.story-section-wrap');
        if (pinEl && pinWrap) {
          ScrollTrigger.create({
            trigger: pinWrap,
            start: 'top 96px',
            end: 'bottom bottom',
            pin: pinEl,
            pinSpacing: false,
          });
        }
      });
    }, rootRef);

    return () => ctx.revert();
  }, [lightenEffects]);

  return (
    <div ref={rootRef} className="overflow-x-clip">
      {/* Optional CMS Announcement Bar */}
      {announcement && (
        <div className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#121821]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="text-slate-700 dark:text-slate-300">
              <strong className="font-mono uppercase text-[#E85D04] mr-2">Notice</strong>
              {announcement.title} — {announcement.summary}
            </p>
            <Link
              to="/signup"
              className="font-semibold text-[#E85D04] hover:underline whitespace-nowrap"
            >
              Get verified →
            </Link>
          </div>
        </div>
      )}

      {/* 1. CINEMATIC HERO */}
      <section className="relative blueprint-grid border-b border-slate-200 dark:border-slate-800/80">
        <Suspense fallback={null}>
          <BlueprintHeroCanvas />
        </Suspense>
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-14 pb-16 sm:pt-20 sm:pb-24">
          <div className="max-w-4xl">
            <p className="hero-fade font-mono text-xs uppercase tracking-[0.18em] text-[#E85D04] mb-5">
              Nigerian Engineering Study, CBT &amp; SIWES Platform · 100L to Graduate
            </p>

            <h1 className="font-display font-extrabold tracking-tight text-slate-950 dark:text-[#F7F6F2] text-[clamp(2.4rem,5.4vw,4.5rem)] leading-[1.03]">
              {['Study', 'smarter,', 'practise', 'like', "it's", 'the', 'exam,', 'and', 'land', 'your', 'SIWES.'].map(
                (word, idx) => (
                  <span key={idx} className="inline-block overflow-hidden mr-[0.24em] pb-1">
                    <span
                      className={`hero-word inline-block ${
                        word === 'exam,' || word === 'SIWES.' ? 'text-[#E85D04]' : ''
                      }`}
                    >
                      {word}
                    </span>
                  </span>
                )
              )}
            </h1>

            <p className="hero-fade mt-6 text-base sm:text-lg text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
              Ask Engi any engineering topic with worked SI steps, upload handouts or board photos for instant breakdowns, drill timed exam-style CBTs, track SIWES placements across Nigeria, and connect with students on every campus.
            </p>

            <div className="hero-fade mt-8 flex flex-wrap items-center gap-3.5">
              <MagneticButton
                onClick={() => navigate('/tutor')}
                className="inline-flex items-center gap-2.5 rounded-lg bg-[#E85D04] px-6 py-3.5 text-sm font-semibold text-white hover:bg-[#d15203] transition-colors shadow-sm"
              >
                Start Studying with Engi
                <ArrowRight className="w-4 h-4" />
              </MagneticButton>
              <Link
                to="/cbt"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/85 dark:bg-[#151B23]/85 px-5 py-3.5 text-sm font-semibold text-slate-900 dark:text-slate-100 hover:border-[#E85D04] transition-colors"
              >
                <BookOpen className="w-4 h-4 text-[#E85D04]" />
                Take a Timed CBT
              </Link>
              <Link
                to="/siwes"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white/85 dark:bg-[#151B23]/85 px-5 py-3.5 text-sm font-semibold text-slate-900 dark:text-slate-100 hover:border-[#E85D04] transition-colors"
              >
                <Compass className="w-4 h-4 text-[#E85D04]" />
                Find SIWES Placements
              </Link>
            </div>

            <div className="hero-fade mt-10 grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-4xl">
              {[
                { label: 'Engi AI Tutor', sub: 'KaTeX math, SVG diagrams & Nigerian examples', to: '/tutor' },
                { label: 'Notes Explainer', sub: 'PDF, DOCX, PPTX & board photo OCR packs', to: '/notes' },
                { label: 'CBT Exam Hall', sub: 'Countdown timer, streaks & weak-topic drills', to: '/cbt' },
                { label: 'SIWES & Logbook', sub: 'Nigeria map, tracker, CV & ITF logbook', to: '/siwes' },
              ].map((card) => (
                <Link
                  key={card.to}
                  to={card.to}
                  className="p-3.5 rounded-xl border border-slate-200/90 dark:border-slate-800 bg-white/85 dark:bg-[#151B23]/85 hover:border-[#E85D04] transition-colors group"
                >
                  <div className="text-xs font-display font-bold text-slate-950 dark:text-white group-hover:text-[#E85D04] transition-colors">
                    {card.label} →
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1 leading-snug">
                    {card.sub}
                  </p>
                </Link>
              ))}
            </div>
          </div>

          {/* Grounded Documentary Hero Frame */}
          <div className="hero-fade hero-photo-frame mt-12 sm:mt-16 rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-[#151B23]">
            <div className="relative aspect-[16/9] max-h-[540px] w-full overflow-hidden">
              <div className="hero-photo-parallax w-full h-[108%] -mt-[2%]">
                <SafeImage
                  src={MEDIA.heroLab.src}
                  alt={MEDIA.heroLab.alt}
                  width={MEDIA.heroLab.width}
                  height={MEDIA.heroLab.height}
                  priority
                  containerClassName="w-full h-full"
                />
              </div>
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0D1117]/90 via-[#0D1117]/40 to-transparent p-5 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                <div>
                  <p className="font-mono text-[11px] uppercase tracking-wider text-[#F97316]">
                    Electronics &amp; Instrumentation Lab · Lagos
                  </p>
                  <p className="text-sm sm:text-base font-medium text-white mt-1">
                    Circuit debugging, oscilloscope checks, and final-year prototyping across 40+ Nigerian campuses.
                  </p>
                </div>
                <Link
                  to="/community/rooms"
                  className="text-xs font-mono uppercase tracking-wider text-white/90 hover:text-[#F97316] whitespace-nowrap"
                >
                  Browse 5 Active Rooms →
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. UNIVERSITY MARQUEE STRIP */}
      <section aria-label="Participating campuses" className="border-b border-slate-200 dark:border-slate-800/80 bg-white dark:bg-[#11161E] py-4 overflow-hidden">
        <div className="animate-marquee">
          {[...CAMPUS_STRIP, ...CAMPUS_STRIP].map((school, idx) => (
            <span
              key={idx}
              className="mx-6 font-mono text-xs sm:text-sm tracking-[0.14em] text-slate-600 dark:text-slate-400 whitespace-nowrap flex items-center gap-6"
            >
              <span>{school}</span>
              <span className="text-[#E85D04]" aria-hidden="true">/</span>
            </span>
          ))}
        </div>
      </section>

      {/* 3. NUMBER COUNTERS */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 sm:gap-8 border-y border-slate-200 dark:border-slate-800 py-10">
          {METRICS.map((m) => (
            <div key={m.label} className="space-y-1.5">
              <div className="font-display font-extrabold text-3xl sm:text-5xl text-slate-950 dark:text-white tabular-nums">
                <span className="stat-counter" data-target={m.value}>
                  {m.value}
                </span>
                <span className="text-[#E85D04]">{m.suffix}</span>
              </div>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-snug">
                {m.label}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 4. PINNED STORYTELLING + ANIMATED SVG DIAGRAM */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-20">
        <div className="story-section-wrap grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-6 space-y-16">
            <div className="reveal-up">
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04] mb-3">
                Built for Nigerian Engineering Realities
              </p>
              <h2 className="font-display font-bold text-3xl sm:text-4xl tracking-tight text-slate-950 dark:text-white">
                One workspace from 100L SWEP to final-year defence.
              </h2>
            </div>

            {STORY_STEPS.map((step) => (
              <div
                key={step.num}
                className="reveal-up border-t border-slate-200 dark:border-slate-800 pt-7 space-y-3"
              >
                <span className="font-mono text-xs font-semibold text-[#E85D04]">
                  {step.num}
                </span>
                <h3 className="font-display font-bold text-xl sm:text-2xl text-slate-950 dark:text-white">
                  {step.title}
                </h3>
                <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 leading-relaxed">
                  {step.body}
                </p>
              </div>
            ))}
          </div>

          <div className="lg:col-span-6 story-pin-visual">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 sm:p-7 blueprint-grid">
              <div className="flex items-center justify-between mb-4 text-xs font-mono text-slate-500">
                <span>TECHNICAL SCHEMATIC</span>
                <span>REV 2.4 · NIGINE LAB</span>
              </div>
              <TechnicalDiagramSVG />
              <div className="mt-6 grid grid-cols-3 gap-3 border-t border-slate-200 dark:border-slate-800 pt-5 text-xs">
                <div>
                  <Star className="w-4 h-4 text-[#E85D04] mb-1.5" />
                  <p className="font-semibold text-slate-900 dark:text-white">Star Reputation</p>
                  <p className="text-slate-500 dark:text-slate-400">Rookie to Chief</p>
                </div>
                <div>
                  <QrCode className="w-4 h-4 text-emerald-500 mb-1.5" />
                  <p className="font-semibold text-slate-900 dark:text-white">QR Invites</p>
                  <p className="text-slate-500 dark:text-slate-400">Connector milestones</p>
                </div>
                <div>
                  <Users className="w-4 h-4 text-slate-600 dark:text-slate-300 mb-1.5" />
                  <p className="font-semibold text-slate-900 dark:text-white">Verified Peers</p>
                  <p className="text-slate-500 dark:text-slate-400">Nigerian schools only</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 5. HORIZONTAL SCROLL DISCIPLINE SHOWCASE */}
      <section className="border-y border-slate-200 dark:border-slate-800/80 bg-[#F1EFE9] dark:bg-[#11161E] py-16 sm:py-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04] mb-2">
                Departments &amp; Field Tracks
              </p>
              <h2 className="font-display font-bold text-3xl sm:text-4xl tracking-tight text-slate-950 dark:text-white">
                Real work happening across faculties
              </h2>
            </div>
            <Link
              to="/community/rooms"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#E85D04] hover:underline"
            >
              View all department rooms <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="flex gap-6 overflow-x-auto pb-4 snap-x snap-mandatory -mx-4 px-4 sm:mx-0 sm:px-0">
            {DISCIPLINE_CARDS.map((card) => (
              <article
                key={card.code}
                className="snap-start shrink-0 w-[84vw] sm:w-[360px] lg:w-[390px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] overflow-hidden group"
              >
                <div className="aspect-[4/3] overflow-hidden">
                  <SafeImage
                    src={card.image.src}
                    alt={card.image.alt}
                    width={card.image.width}
                    height={card.image.height}
                    containerClassName="w-full h-full"
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                  />
                </div>
                <div className="p-5 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-mono text-slate-500">
                    <span className="text-[#E85D04] font-semibold">{card.code}</span>
                    <span>{card.schools}</span>
                  </div>
                  <h3 className="font-display font-bold text-lg text-slate-950 dark:text-white">
                    {card.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                    {card.summary}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* 6. UPCOMING CAMPUS EVENTS & FIELD NOTES */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-24 space-y-16">
        {/* Events */}
        <div className="reveal-up">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04] mb-2">
                Events &amp; Buildathons
              </p>
              <h2 className="font-display font-bold text-2xl sm:text-3xl tracking-tight text-slate-950 dark:text-white">
                Upcoming engineering meetups
              </h2>
            </div>
            <Link to="/events" className="text-sm font-semibold text-[#E85D04] hover:underline inline-flex items-center gap-1.5">
              See full calendar <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {featuredEvents.map((ev) => (
              <Link
                key={ev.id}
                to="/events"
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] overflow-hidden hover:border-[#E85D04]/70 transition-colors flex flex-col"
              >
                <div className="aspect-[16/10] overflow-hidden">
                  <SafeImage
                    src={ev.coverImage || MEDIA.campusMeetup.src}
                    alt={ev.title}
                    containerClassName="w-full h-full"
                  />
                </div>
                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex items-center gap-2 text-xs font-mono text-slate-500 mb-2">
                    <Calendar className="w-3.5 h-3.5 text-[#E85D04]" />
                    <span>{formatFullDate(ev.eventDate)}</span>
                    <span>·</span>
                    <span>{ev.university || 'Nigeria'}</span>
                  </div>
                  <h3 className="font-display font-bold text-lg text-slate-950 dark:text-white mb-2">
                    {ev.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-2 mt-auto">
                    {ev.summary}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </div>

        {/* Blog / Editorial */}
        <div className="reveal-up">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
            <div>
              <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#E85D04] mb-2">
                Field Notes &amp; News
              </p>
              <h2 className="font-display font-bold text-2xl sm:text-3xl tracking-tight text-slate-950 dark:text-white">
                Read what students are building
              </h2>
            </div>
            <Link to="/blog" className="text-sm font-semibold text-[#E85D04] hover:underline inline-flex items-center gap-1.5">
              All articles <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {featuredBlogs.map((post) => (
              <Link
                key={post.id}
                to={`/blog/${post.slug}`}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#151B23] p-5 hover:border-[#E85D04]/70 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="text-xs font-mono text-slate-500">
                    {post.category || 'Engineering'} · {post.university || 'Nigeria'}
                  </div>
                  <h3 className="font-display font-bold text-lg text-slate-950 dark:text-white leading-snug">
                    {post.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-400 line-clamp-3">
                    {post.summary}
                  </p>
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 pt-3 border-t border-slate-100 dark:border-slate-800">
                  <span>By {post.authorName || 'NIGINE Desk'}</span>
                  <span className="text-[#E85D04] font-semibold">Read →</span>
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* 7. FINAL CONVERSION BAND */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-20">
        <div className="reveal-up rounded-2xl bg-[#0D1117] dark:bg-[#151B23] border border-slate-800 p-8 sm:p-14 text-white blueprint-grid flex flex-col lg:flex-row lg:items-center justify-between gap-8">
          <div className="max-w-xl space-y-3">
            <p className="font-mono text-xs uppercase tracking-[0.16em] text-[#F97316]">
              Ready to join your department?
            </p>
            <h2 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight">
              Create your student profile in two minutes.
            </h2>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Pick your Nigerian university, claim your @username, and grab your personal QR invite card to bring your course mates on board.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <Link
              to="/signup"
              className="inline-flex items-center gap-2 rounded-lg bg-[#E85D04] px-6 py-3.5 text-sm font-semibold text-white hover:bg-[#d15203] transition-colors"
            >
              Sign Up Free
              <ArrowRight className="w-4 h-4" />
            </Link>
            <Link
              to="/resources"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-5 py-3.5 text-sm font-semibold text-slate-200 hover:border-slate-500 transition-colors"
            >
              <BookOpen className="w-4 h-4" />
              Browse Resources
            </Link>
            <Link
              to="/about"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-5 py-3.5 text-sm font-semibold text-slate-200 hover:border-slate-500 transition-colors"
            >
              <Compass className="w-4 h-4" />
              Our Mission
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
