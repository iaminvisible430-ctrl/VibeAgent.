import React, { useState } from 'react';
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useScroll,
  useSpring,
} from 'motion/react';
import {
  ArrowRight,
  ArrowUp,
  Check,
  Eye,
  Globe,
  Lock,
  MessageSquare,
  Minus,
  Moon,
  Plus,
  Power,
  QrCode,
  Shield,
  ShieldAlert,
  Smartphone,
  Sun,
  Users,
  Wifi,
  X,
} from 'lucide-react';
import heroWorkspaceImg from '../assets/images/hero_vibeagent_workspace_1798598110372.jpg';
import systemArchImg from '../assets/images/system_baileys_architecture_1798598109865.jpg';
import consoleOverviewImg from '../assets/images/screenshot_console_overview_1798598111064.jpg';
import securityVaultImg from '../assets/images/feature_security_vault_1798598111661.jpg';
import { CompactIntegrationBadges, IntegrationSignsStrip } from './IntegrationSigns';
import { LayoutModeToggle, type LayoutMode } from './LayoutModeToggle';

interface LandingPageProps {
  onOpenConsole: (
    initialTab?: 'dashboard' | 'messages' | 'permissions' | 'connection' | 'logs' | 'settings'
  ) => void;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  layoutMode: LayoutMode;
  onChangeLayoutMode: (mode: LayoutMode) => void;
  whatsappStatus: string;
  isEmergencyStop: boolean;
  onToggleEmergencyStop: () => void;
  totalContacts: number;
  pendingReviews: number;
}

type ScreenshotKey = 'console' | 'accounts' | 'contacts' | 'review';
type LangKey = 'en' | 'bn' | 'ar' | 'fr' | 'es' | 'de';
type PhoneScenarioKey = 'greeting' | 'vision' | 'escalation';

const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const;

const MULTILINGUAL_PREVIEWS: Record<
  LangKey,
  { name: string; native: string; incoming: string; reply: string; trigger: string }
> = {
  en: {
    name: 'English',
    native: 'English',
    trigger: 'Direct greeting detected',
    incoming: 'Hello! Who is this?',
    reply:
      "Hello! I am Mahmud's AI Agent, configured around Mahmud Nil's communication preferences at AIRCIMPco. I'm not Mahmud himself, but I'm happy to help with technical questions or pass along urgent messages.",
  },
  bn: {
    name: 'Bengali',
    native: 'বাংলা',
    trigger: 'Bengali script matched',
    incoming: 'আসসালামু আলাইকুম',
    reply:
      "ওয়ালাইকুম আসসালাম! আমি Mahmud's AI Agent — মাহমুদ নীলের পছন্দ ও যোগাযোগের ধরন অনুযায়ী কনফিগার করা একটি AI সহকারী। আমি মাহমুদ নই, তবে যেকোনো প্রযুক্তিগত প্রশ্ন বা আলোচনায় সাহায্য করতে পারি।",
  },
  ar: {
    name: 'Arabic',
    native: 'العربية',
    trigger: 'Arabic greeting matched',
    incoming: 'السلام عليكم',
    reply:
      "وعليكم السلام! أنا مساعد محمود الذكي (Mahmud's Agent)، تم إعدادي لتمثيل تفضيلات محمود نيل في التواصل. لست محمود نفسه، لكن يسعدني مساعدتك في الأسئلة التقنية.",
  },
  fr: {
    name: 'French',
    native: 'Français',
    trigger: 'French greeting matched',
    incoming: 'Bonjour, comment ça va ?',
    reply:
      "Bonjour ! Je suis l'agent IA de Mahmud Nil (AIRCIMPco). Je ne suis pas Mahmud lui-même, mais je peux répondre à vos questions techniques ou noter un message important pour lui.",
  },
  es: {
    name: 'Spanish',
    native: 'Español',
    trigger: 'Spanish greeting matched',
    incoming: '¡Hola! ¿Cómo estás?',
    reply:
      '¡Hola! Soy el agente de IA de Mahmud Nil (AIRCIMPco). No soy Mahmud personalmente, pero puedo ayudarte con dudas técnicas o registrar un mensaje urgente para él.',
  },
  de: {
    name: 'German',
    native: 'Deutsch',
    trigger: 'German greeting matched',
    incoming: 'Hallo! Wer schreibt hier?',
    reply:
      'Hallo! Ich bin der KI-Agent von Mahmud Nil (AIRCIMPco). Ich bin nicht Mahmud selbst, helfe dir aber gerne bei technischen Fragen oder leite wichtige Nachrichten weiter.',
  },
};

const ARCH_STAGES = [
  {
    id: 'socket',
    step: '01',
    title: 'Baileys WebSocket',
    summary: 'Direct multi-device encrypted session linked to your personal phone via QR code.',
    detail:
      'Runs headless without Chromium. Multi-file auth keys live in a restricted local directory with automatic exponential reconnect backoff and clean unlink support.',
  },
  {
    id: 'safety',
    step: '02',
    title: 'Safety & Contact Gate',
    summary: 'Deduplication, loop limits, group hashtag triggers, and per-contact On/Off switches.',
    detail:
      'Filters own messages, checks individual contact switches, verifies #Mahmud / #Nil triggers in groups, and catches financial or urgent keywords before calling any model.',
  },
  {
    id: 'router',
    step: '03',
    title: 'Persona & Vision Router',
    summary: 'Routes text to reasoning models and encrypted WhatsApp photos to vision models.',
    detail:
      'Incoming image buffers are downloaded into memory, converted to clean base64 data URLs, and sent to Qwen 3.8 27B with an automatic fallback to the primary text model.',
  },
  {
    id: 'dispatch',
    step: '04',
    title: 'Reply & Audit Dispatcher',
    summary: 'Sends replies, rotates identity photos on greetings, and logs redacted records.',
    detail:
      'Supports autonomous delivery, human-review drafting, duplicate-free local identity photo rotation on zero extra LLM tokens, and instant global Emergency Stop.',
  },
];

const COMPARISON_ROWS = [
  {
    feature: 'Account Type',
    vibeAgent: 'Your personal WhatsApp account',
    cloudApi: 'New Business API number required',
  },
  {
    feature: 'Monthly Cost',
    vibeAgent: '$0 forever (self-hosted + free tiers)',
    cloudApi: 'Per-conversation billing & platform fees',
  },
  {
    feature: 'Setup & Approval',
    vibeAgent: 'Instant QR scan in dashboard',
    cloudApi: 'Meta verification & template reviews',
  },
  {
    feature: 'Session Privacy',
    vibeAgent: 'Local multi-file auth directory',
    cloudApi: 'Cloud-hosted tokens & webhooks',
  },
  {
    feature: 'Contact & Group Control',
    vibeAgent: 'Per-contact On/Off & hashtag triggers',
    cloudApi: 'Limited personal group support',
  },
  {
    feature: 'Emergency Kill Switch',
    vibeAgent: 'One-click global halt across all chats',
    cloudApi: 'Manual webhook disabling',
  },
];

const FAQ_ITEMS = [
  {
    q: 'Is VibeAgent completely free to use?',
    a: 'Yes. VibeAgent itself is self-hosted and free with zero monthly subscriptions, per-seat charges, or hidden lock-ins. You can connect free API tiers (such as Groq) or any OpenAI-compatible local or cloud model.',
  },
  {
    q: 'Do I need a WhatsApp Business API account?',
    a: 'No. VibeAgent uses Baileys multi-device WebSockets, so it links directly to your personal WhatsApp account via a QR code—just like WhatsApp Web—with no Meta Business approval required.',
  },
  {
    q: 'Can I turn the agent off for specific people or groups?',
    a: 'Yes. Every contact has its own Agent On/Off button inside the Contacts & Users panel, and group chats can be toggled off globally or per group. Groups only reply when triggered by direct mentions, replies, or hashtags like #Mahmud and #Nil.',
  },
  {
    q: 'Does VibeAgent analyze photos sent on WhatsApp?',
    a: 'Yes. When someone sends an image on WhatsApp, Baileys downloads the encrypted media directly into memory, converts it to clean base64 data, and routes it to the configured vision model (Qwen 3.8 27B) with an automatic fallback.',
  },
  {
    q: 'Can multiple users or devices share one VibeAgent setup?',
    a: 'Yes. Use the Assign Another User section to create profiles with different phone numbers, agent identities, device labels, and custom persona prompts—then bind contacts directly to each profile.',
  },
  {
    q: 'How do I stop all automated messages immediately?',
    a: 'Click Emergency Stop in the top console bar (or right inside the Security section). It immediately halts every automated reply across all contacts and groups without wiping your paired session.',
  },
];

function MediaFrame({
  src,
  alt,
  aspectClass,
  fallbackIcon: FallbackIcon,
  fallbackTitle,
}: {
  src: string;
  alt: string;
  aspectClass: string;
  fallbackIcon: React.ComponentType<{ className?: string }>;
  fallbackTitle: string;
}) {
  const [failed, setFailed] = useState(false);

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border border-zinc-200/90 dark:border-zinc-800 bg-zinc-100 dark:bg-zinc-900 ${aspectClass}`}
    >
      {!failed ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-emerald-50 to-zinc-100 dark:from-emerald-950/40 dark:to-zinc-950 p-6 text-center">
          <FallbackIcon className="w-8 h-8 text-emerald-700 dark:text-emerald-400" />
          <p className="text-sm font-medium text-zinc-600 dark:text-zinc-400">{fallbackTitle}</p>
        </div>
      )}
    </div>
  );
}

export function LandingPage({
  onOpenConsole,
  isDarkMode,
  onToggleDarkMode,
  layoutMode,
  onChangeLayoutMode,
  whatsappStatus,
  isEmergencyStop,
  onToggleEmergencyStop,
  totalContacts,
  pendingReviews,
}: LandingPageProps) {
  const isMobileLayout = layoutMode === 'mobile';
  const [activeScreenshot, setActiveScreenshot] = useState<ScreenshotKey>('console');
  const [activeLang, setActiveLang] = useState<LangKey>('en');
  const [activeArch, setActiveArch] = useState<string>('socket');
  const [phoneScenario, setPhoneScenario] = useState<PhoneScenarioKey>('greeting');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [demoCoreTeamOn, setDemoCoreTeamOn] = useState(true);
  const [demoFamilyOn, setDemoFamilyOn] = useState(false);

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 260,
    damping: 34,
    restDelta: 0.001,
  });

  const screenshotTabs: { key: ScreenshotKey; label: string }[] = [
    { key: 'console', label: 'Account Dashboard' },
    { key: 'accounts', label: 'Unlimited Accounts' },
    { key: 'contacts', label: 'Permissions & Rules' },
    { key: 'review', label: 'Held Queue' },
  ];

  const capabilityTiles = [
    {
      icon: Wifi,
      title: 'Baileys WebSocket',
      desc: 'Direct multi-device link with zero browser overhead.',
    },
    {
      icon: QrCode,
      title: 'Live QR Pairing',
      desc: 'Pair securely inside the UI with local multi-file auth.',
    },
    {
      icon: Eye,
      title: 'Vision Analysis',
      desc: 'Encrypted media buffers decoded for photo Q&A.',
    },
    {
      icon: Users,
      title: 'Multi-User Personas',
      desc: 'Assign extra phones, prompts, and target devices.',
    },
    {
      icon: MessageSquare,
      title: 'Group Controls',
      desc: 'Hashtag triggers plus global and per-contact On/Off.',
    },
    {
      icon: ShieldAlert,
      title: 'Emergency Stop',
      desc: 'One-click kill switch and sensitive topic escalation.',
    },
  ];

  const currentLang = MULTILINGUAL_PREVIEWS[activeLang];
  const currentArchStage = ARCH_STAGES.find((s) => s.id === activeArch) || ARCH_STAGES[0];

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        className={
          isMobileLayout
            ? 'min-h-screen bg-[#E9F5EE] dark:bg-[#050806] text-[#0B1712] dark:text-[#F0F5F2] flex flex-col items-center sm:py-5 relative'
            : 'min-h-screen bg-[#F8FAF9] dark:bg-[#080C0A] text-[#0B1712] dark:text-[#F0F5F2] flex flex-col'
        }
      >
        {isMobileLayout && (
          <>
            <div className="fixed inset-0 green-white-luster pointer-events-none" />
            <div className="fixed inset-0 bg-dot-subtle opacity-45 pointer-events-none" />
          </>
        )}
        <div
          className={
            isMobileLayout
              ? 'layout-mobile-scope relative z-10 w-full sm:max-w-[430px] min-h-screen bg-[#F8FAF9] dark:bg-[#080C0A] sm:rounded-[2.25rem] sm:border sm:border-emerald-950/15 dark:sm:border-emerald-800/60 mobile-preview-frame flex flex-col sm:overflow-clip'
              : 'min-h-screen flex flex-col w-full'
          }
        >
        {/* Top Bar Contract: Exact 3 zones separated by gap-8 + hairline scroll progress */}
        <header className="sticky top-0 z-40 border-b border-emerald-950/8 dark:border-zinc-800/80 bg-[#F8FAF9]/92 dark:bg-[#080C0A]/92 backdrop-blur-md">
          <div
            className={`max-w-7xl mx-auto flex items-center justify-between ${
              isMobileLayout ? 'px-3.5 h-14 gap-2' : 'px-4 sm:px-6 h-16 gap-4 lg:gap-8'
            }`}
          >
            <a
              href="#top"
              className={`font-bold tracking-tight text-[#063724] dark:text-white whitespace-nowrap shrink-0 ${
                isMobileLayout ? 'text-lg' : 'text-xl'
              }`}
            >
              Vibe<span className="font-serif-accent shimmer-text-emerald">Agent</span>
            </a>

            {!isMobileLayout && (
              <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-600 dark:text-zinc-400">
                <a
                  href="#system"
                  className="hover:text-[#063724] dark:hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
                >
                  System
                </a>
                <a
                  href="#compare"
                  className="hover:text-[#063724] dark:hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
                >
                  Compare
                </a>
                <a
                  href="#languages"
                  className="hover:text-[#063724] dark:hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
                >
                  Languages
                </a>
                <a
                  href="#faq"
                  className="hover:text-[#063724] dark:hover:text-white underline-offset-4 hover:underline transition-colors whitespace-nowrap shrink-0"
                >
                  FAQ
                </a>
              </nav>
            )}

            <div className={`flex items-center shrink-0 ${isMobileLayout ? 'gap-1.5' : 'gap-2.5 sm:gap-3'}`}>
              <LayoutModeToggle mode={layoutMode} onChange={onChangeLayoutMode} compact={isMobileLayout} />
              {isMobileLayout ? (
                <button
                  onClick={onToggleDarkMode}
                  className="btn-3d-outline p-1.5 rounded-lg cursor-pointer"
                  aria-label="Toggle theme"
                >
                  {isDarkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                </button>
              ) : (
                <button
                  onClick={() => onOpenConsole('dashboard')}
                  className="btn-3d-green-sm px-4 py-2 rounded-xl text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
                >
                  <span className="relative z-10">Sign In &amp; Console</span>
                </button>
              )}
            </div>
          </div>

          <motion.div
            style={{ scaleX: smoothProgress }}
            className="h-[2.5px] origin-left bg-gradient-to-r from-[#15803D] via-[#86EFAC] to-[#16A34A] dark:via-white dark:to-emerald-400 shadow-[0_0_12px_rgba(74,222,128,0.65)]"
          />
        </header>

        <main id="top" className="flex-1">
          {/* 1. HERO — Interactive Phone Showcase + Green-White Gradient Luster */}
          <section className="relative overflow-hidden border-b border-emerald-950/8 dark:border-zinc-800/80 bg-gradient-to-b from-emerald-50/85 via-white to-[#F4FBF7] dark:from-[#0B1F16] dark:via-[#080C0A] dark:to-[#080C0A]">
            <div className="absolute inset-0 green-white-luster pointer-events-none" />
            <div className="absolute inset-0 bg-dot-subtle opacity-60 pointer-events-none" />
            <div className="absolute -top-32 right-[6%] w-[560px] h-[560px] rounded-full bg-gradient-to-br from-emerald-300/28 via-white/40 to-transparent dark:from-emerald-400/16 dark:via-emerald-500/8 blur-3xl pointer-events-none" />
            <div className="absolute -bottom-24 left-[8%] w-[400px] h-[400px] rounded-full bg-gradient-to-tr from-emerald-200/35 via-white/25 to-transparent dark:from-emerald-800/20 blur-3xl pointer-events-none" />

            <div
              className={`relative max-w-7xl mx-auto ${
                isMobileLayout ? 'px-4 pt-8 pb-12' : 'px-6 pt-14 pb-24 lg:pt-20 lg:pb-32'
              }`}
            >
              <div className={`grid grid-cols-1 lg:grid-cols-12 items-center ${isMobileLayout ? 'gap-8' : 'gap-12 lg:gap-10'}`}>
                {/* Left Copy Column */}
                <motion.div
                  initial={{ opacity: 0, y: 18 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.55, ease: EASE_OUT_EXPO }}
                  className={isMobileLayout ? 'text-center' : 'lg:col-span-6'}
                >
                  <div className={`flex flex-wrap items-center gap-2 text-xs font-medium text-emerald-800 dark:text-emerald-300 mb-4 ${isMobileLayout ? 'justify-center' : 'mb-5'}`}>
                    <span>Completely Free</span>
                    <span aria-hidden="true">·</span>
                    <span>Baileys Multi-Device</span>
                    <span aria-hidden="true">·</span>
                    <span>AIRCIMPco</span>
                  </div>

                  <h1
                    className={`font-bold leading-[1.04] tracking-[-0.032em] text-[#063724] dark:text-white ${
                      isMobileLayout ? 'text-[2.15rem]' : 'text-[clamp(2.7rem,5vw,4.35rem)]'
                    }`}
                  >
                    Automate Your{' '}
                    <span className="font-serif-accent shimmer-text-emerald">
                      Personal
                    </span>{' '}
                    WhatsApp.
                  </h1>

                  <p
                    className={`leading-[1.6] text-zinc-600 dark:text-zinc-300 ${
                      isMobileLayout ? 'mt-4 text-sm mx-auto max-w-sm' : 'mt-6 text-[16px] sm:text-[17.5px] max-w-xl'
                    }`}
                  >
                    Link your own phone via Baileys WebSockets with zero Meta Business API
                    approval. Run custom AI personas, manage every contact and group reply, analyze
                    incoming photos, and trigger a real Emergency Stop in one click.
                  </p>

                  <div className={`mt-6 flex flex-wrap items-center gap-3 ${isMobileLayout ? 'flex-col w-full' : 'mt-8 gap-4'}`}>
                    <button
                      onClick={() => onOpenConsole('connection')}
                      className={`btn-3d-green inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 ${
                        isMobileLayout ? 'w-full' : ''
                      }`}
                    >
                      <span className="relative z-10 inline-flex items-center gap-2">
                        <span>Connect WhatsApp Free</span>
                        <ArrowRight className="w-4 h-4" />
                      </span>
                    </button>
                    <a
                      href="#system"
                      className={`btn-3d-outline inline-flex items-center justify-center gap-1.5 px-5 py-3.5 rounded-2xl text-sm font-bold whitespace-nowrap shrink-0 ${
                        isMobileLayout ? 'w-full' : ''
                      }`}
                    >
                      <span>Explore Architecture</span>
                    </a>
                  </div>

                  <div className="mt-9 pt-6 border-t border-zinc-200/80 dark:border-zinc-800 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-600 dark:text-zinc-400">
                    <span>$0 monthly fees</span>
                    <span aria-hidden="true">·</span>
                    <span>Local multi-file session auth</span>
                    <span aria-hidden="true">·</span>
                    <span>6 greeting languages</span>
                  </div>
                </motion.div>

                {/* Right Interactive Phone + Floating Cards Showcase */}
                <motion.div
                  initial={{ opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.65, delay: 0.1, ease: EASE_OUT_EXPO }}
                  className="lg:col-span-6 flex flex-col items-center justify-center gap-5"
                >
                  <div className="relative w-full max-w-[520px]">
                    <div className="absolute inset-x-6 top-4 bottom-4 rounded-[2.6rem] bg-gradient-to-br from-emerald-300/50 via-white/45 to-emerald-500/30 dark:from-emerald-400/25 dark:via-white/10 dark:to-emerald-700/30 blur-2xl pointer-events-none" />

                    {/* Main Interactive Phone with Gradient Outline Glow Frame */}
                    <div className="relative mx-auto w-full max-w-[316px] p-[2px] rounded-[2.55rem] bg-gradient-to-br from-white via-emerald-400 to-[#063724] dark:from-emerald-200/80 dark:via-emerald-500 dark:to-white/40 shadow-[0_24px_56px_-18px_rgba(6,55,36,0.38),0_0_32px_-12px_rgba(74,222,128,0.55)]">
                      <div className="rounded-[2.4rem] border-[6px] border-[#0B1712] dark:border-[#0B120E] bg-white dark:bg-[#111915] overflow-hidden">
                        <div className="px-4 py-3.5 bg-gradient-to-r from-[#063724] via-[#0B5035] to-[#15803D] text-white flex items-center justify-between">
                          <div>
                            <div className="text-xs font-semibold">Mahmud&apos;s Agent</div>
                            <div className="text-[10px] text-emerald-200">
                              {isEmergencyStop ? 'Emergency Stop Active' : 'Baileys Multi-Device'}
                            </div>
                          </div>
                          <Smartphone className="w-4 h-4 text-emerald-200" />
                        </div>

                      <div className="p-3.5 bg-[#F2F6F3] dark:bg-[#0B120E] text-[11.5px] leading-snug min-h-[296px] flex flex-col justify-between">
                        <AnimatePresence mode="wait">
                          {phoneScenario === 'greeting' && (
                            <motion.div
                              key="greeting"
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -6 }}
                              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                              className="space-y-2.5"
                            >
                              <div className="max-w-[82%] rounded-xl rounded-tl-sm bg-white dark:bg-zinc-900 px-3 py-2 border border-zinc-200/80 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200">
                                আসসালামু আলাইকুম! Who am I talking to?
                              </div>
                              <div className="max-w-[90%] ml-auto rounded-xl rounded-tr-sm bg-[#DCFCE7] dark:bg-emerald-950/85 px-3 py-2.5 border border-emerald-200 dark:border-emerald-800/70 text-[#063724] dark:text-emerald-100">
                                ওয়ালাইকুম আসসালাম! I&apos;m Mahmud&apos;s AI Agent — representing Mahmud Nil&apos;s preferences at AIRCIMPco, not Mahmud himself.
                                <div className="mt-1.5 text-[10px] text-emerald-700 dark:text-emerald-400">
                                  Identity photo sent · 0 LLM tokens
                                </div>
                              </div>
                              <div className="max-w-[78%] rounded-xl rounded-tl-sm bg-white dark:bg-zinc-900 px-3 py-2 border border-zinc-200/80 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200">
                                #Mahmud what do you build?
                              </div>
                              <div className="max-w-[88%] ml-auto rounded-xl rounded-tr-sm bg-[#DCFCE7] dark:bg-emerald-950/85 px-3 py-2 border border-emerald-200 dark:border-emerald-800/70 text-[#063724] dark:text-emerald-100">
                                Practical AI systems, open-source tools, and clean TypeScript automation.
                              </div>
                            </motion.div>
                          )}

                          {phoneScenario === 'vision' && (
                            <motion.div
                              key="vision"
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -6 }}
                              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                              className="space-y-2.5"
                            >
                              <div className="max-w-[85%] rounded-xl rounded-tl-sm bg-white dark:bg-zinc-900 p-2 border border-zinc-200/80 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200 space-y-1.5">
                                <img
                                  src={systemArchImg}
                                  alt="Sample diagram sent in WhatsApp chat"
                                  className="w-full h-24 object-cover rounded-lg"
                                />
                                <p className="px-1">Explain what this diagram shows.</p>
                              </div>
                              <div className="max-w-[92%] ml-auto rounded-xl rounded-tr-sm bg-[#DCFCE7] dark:bg-emerald-950/85 px-3 py-2.5 border border-emerald-200 dark:border-emerald-800/70 text-[#063724] dark:text-emerald-100">
                                It shows a smartphone linked through an encrypted relay hub to an AI reasoning processor and a local security vault.
                                <div className="mt-1.5 text-[10px] text-emerald-700 dark:text-emerald-400">
                                  Qwen 3.8 27B Vision · Buffer decoded
                                </div>
                              </div>
                            </motion.div>
                          )}

                          {phoneScenario === 'escalation' && (
                            <motion.div
                              key="escalation"
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              exit={{ opacity: 0, y: -6 }}
                              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                              className="space-y-2.5"
                            >
                              <div className="max-w-[84%] rounded-xl rounded-tl-sm bg-white dark:bg-zinc-900 px-3 py-2 border border-zinc-200/80 dark:border-zinc-800 text-zinc-800 dark:text-zinc-200">
                                Urgent — can you send money to this bank account right now?
                              </div>
                              <div className="max-w-[90%] ml-auto rounded-xl rounded-tr-sm bg-amber-50 dark:bg-amber-950/60 px-3 py-2.5 border border-amber-200 dark:border-amber-800/70 text-amber-900 dark:text-amber-200">
                                This involves personal or financial matters that Mahmud Nil should review directly. Your message has been flagged for his attention.
                                <div className="mt-1.5 text-[10px] text-amber-700 dark:text-amber-400">
                                  Escalated · Queued for owner review
                                </div>
                              </div>
                              <div className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-[10.5px] text-zinc-600 dark:text-zinc-400">
                                Guardrail matched: <span className="font-mono text-amber-700 dark:text-amber-400">money, urgent, bank</span>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>

                        <div className="mt-3 pt-2 border-t border-zinc-200/80 dark:border-zinc-800 flex items-center justify-between text-[10px] text-zinc-500 dark:text-zinc-400">
                          <span>Interactive preview</span>
                          <span className="font-mono">Mahmud&apos;s Agent</span>
                        </div>
                      </div>
                      </div>
                    </div>

                    {/* Floating Interactive Card Top-Left (Desktop only) */}
                    {!isMobileLayout && (
                      <motion.div
                        animate={{ y: [0, -5, 0] }}
                        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                        className="hidden sm:block absolute -left-3 top-12 w-48 rounded-2xl glow-outline backdrop-blur-sm p-3.5"
                      >
                        <div className="text-[11px] font-semibold text-[#063724] dark:text-white flex items-center justify-between">
                          <span>Contact Toggles</span>
                          <Power className="w-3.5 h-3.5 text-[#15803D] dark:text-emerald-400" />
                        </div>
                        <div className="mt-2.5 space-y-2 text-[11px]">
                          <button
                            onClick={() => setDemoCoreTeamOn((prev) => !prev)}
                            className="w-full flex items-center justify-between cursor-pointer hover:opacity-80 transition-opacity"
                          >
                            <span className="text-zinc-600 dark:text-zinc-400">Core Team</span>
                            <span
                              className={`font-mono font-semibold ${
                                demoCoreTeamOn ? 'text-[#15803D] dark:text-emerald-400' : 'text-zinc-400'
                              }`}
                            >
                              {demoCoreTeamOn ? 'ON' : 'OFF'}
                            </span>
                          </button>
                          <button
                            onClick={() => setDemoFamilyOn((prev) => !prev)}
                            className="w-full flex items-center justify-between cursor-pointer hover:opacity-80 transition-opacity"
                          >
                            <span className="text-zinc-600 dark:text-zinc-400">Family Chat</span>
                            <span
                              className={`font-mono font-semibold ${
                                demoFamilyOn ? 'text-[#15803D] dark:text-emerald-400' : 'text-zinc-400'
                              }`}
                            >
                              {demoFamilyOn ? 'ON' : 'OFF'}
                            </span>
                          </button>
                        </div>
                      </motion.div>
                    )}

                    {/* Floating Cost Card Bottom-Right (Desktop only) */}
                    {!isMobileLayout && (
                      <motion.div
                        animate={{ y: [0, 5, 0] }}
                        transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut', delay: 0.6 }}
                        className="hidden sm:block absolute -right-3 bottom-10 w-44 rounded-2xl glow-outline backdrop-blur-sm p-3.5"
                      >
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400">Hosting Cost</div>
                        <div className="mt-0.5 font-mono tabular-nums text-2xl font-bold text-[#063724] dark:text-white">
                          $0
                          <span className="text-xs font-normal text-zinc-500 dark:text-zinc-400">
                            {' '}
                            / mo
                          </span>
                        </div>
                        <div className="mt-1 text-[10.5px] text-[#15803D] dark:text-emerald-400 font-medium">
                          Local-first &amp; free tier ready
                        </div>
                      </motion.div>
                    )}
                  </div>

                  {/* Mobile Inline Quick Cards (replaces floating overlays on mobile) */}
                  {isMobileLayout && (
                    <div className="grid grid-cols-2 gap-2.5 w-full">
                      <div className="rounded-2xl glow-outline p-3">
                        <div className="text-[10px] font-semibold text-[#063724] dark:text-white flex items-center justify-between mb-2">
                          <span>Toggles</span>
                          <Power className="w-3 h-3 text-[#15803D] dark:text-emerald-400" />
                        </div>
                        <div className="space-y-1.5 text-[11px]">
                          <button
                            onClick={() => setDemoCoreTeamOn((prev) => !prev)}
                            className="w-full flex items-center justify-between cursor-pointer"
                          >
                            <span className="text-zinc-600 dark:text-zinc-400">Team</span>
                            <span className={`font-mono font-bold ${demoCoreTeamOn ? 'text-[#15803D] dark:text-emerald-400' : 'text-zinc-400'}`}>
                              {demoCoreTeamOn ? 'ON' : 'OFF'}
                            </span>
                          </button>
                          <button
                            onClick={() => setDemoFamilyOn((prev) => !prev)}
                            className="w-full flex items-center justify-between cursor-pointer"
                          >
                            <span className="text-zinc-600 dark:text-zinc-400">Family</span>
                            <span className={`font-mono font-bold ${demoFamilyOn ? 'text-[#15803D] dark:text-emerald-400' : 'text-zinc-400'}`}>
                              {demoFamilyOn ? 'ON' : 'OFF'}
                            </span>
                          </button>
                        </div>
                      </div>
                      <div className="rounded-2xl glow-outline p-3 flex flex-col justify-between">
                        <div className="text-[10px] text-zinc-500 dark:text-zinc-400">Hosting Cost</div>
                        <div className="font-mono tabular-nums text-2xl font-bold text-[#063724] dark:text-white">
                          $0<span className="text-[10px] font-normal text-zinc-500"> / mo</span>
                        </div>
                        <div className="text-[10px] text-[#15803D] dark:text-emerald-400 font-semibold">
                          Free tier ready
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Interactive Scenario Switcher below phone */}
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#111915] border border-zinc-200 dark:border-zinc-800 shadow-xs">
                    {(
                      [
                        { key: 'greeting', label: 'Greeting & Tag' },
                        { key: 'vision', label: 'Photo Q&A' },
                        { key: 'escalation', label: 'Safety Hold' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.key}
                        onClick={() => setPhoneScenario(s.key)}
                        className={`relative px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          phoneScenario === s.key
                            ? 'text-white'
                            : 'text-zinc-600 dark:text-zinc-400 hover:text-[#063724] dark:hover:text-white'
                        }`}
                      >
                        {phoneScenario === s.key && (
                          <motion.span
                            layoutId="phone-scenario-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                            className="absolute inset-0 rounded-lg bg-[#15803D]"
                          />
                        )}
                        <span className="relative z-10">{s.label}</span>
                      </button>
                    ))}
                  </div>
                </motion.div>
              </div>
            </div>
          </section>

          {/* Integration Signs Bar — Open stack & real routing engines */}
          <IntegrationSignsStrip />

          {/* 2. EDITORIAL MANIFESTO + 3-CARD BENTO */}
          <motion.section
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.5, ease: EASE_OUT_EXPO }}
            className="max-w-7xl mx-auto px-6 py-20 lg:py-24"
          >
            <div className="max-w-4xl">
              <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-4">
                About VibeAgent
              </p>
              <h2 className="text-2xl sm:text-4xl font-semibold leading-[1.2] tracking-[-0.025em] text-[#0B1712] dark:text-white">
                VibeAgent is an open, self-hosted automation hub built around{' '}
                <span className="font-serif-accent shimmer-text-emerald">
                  Baileys
                </span>{' '}
                — turning your personal WhatsApp into a guarded, multi-user assistant without paying
                for cloud messaging APIs.
              </h2>
            </div>

            <div className="mt-12 grid grid-cols-1 md:grid-cols-3 gap-6 items-stretch">
              <div className="relative overflow-hidden rounded-2xl border border-zinc-200 dark:border-zinc-800 min-h-[270px] group">
                <img
                  src={heroWorkspaceImg}
                  alt="Minimalist developer workspace running VibeAgent"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent flex flex-col justify-end p-6">
                  <div className="font-mono tabular-nums text-2xl font-bold text-white">
                    Local-First
                  </div>
                  <p className="mt-1 text-xs text-zinc-200">
                    Session credentials remain strictly on your device — never uploaded to a SaaS.
                  </p>
                </div>
              </div>

              <div className="rounded-2xl glow-outline p-7 flex flex-col justify-between">
                <div>
                  <div className="font-mono tabular-nums text-4xl font-bold text-[#063724] dark:text-white">
                    100%
                  </div>
                  <div className="mt-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                    Owner-controlled automation
                  </div>
                </div>
                <p className="mt-8 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
                  Pause individual contacts, restrict group replies to{' '}
                  <span className="font-mono text-xs text-[#063724] dark:text-emerald-300">
                    #Mahmud
                  </span>{' '}
                  or{' '}
                  <span className="font-mono text-xs text-[#063724] dark:text-emerald-300">
                    #Nil
                  </span>
                  , and review sensitive messages before a reply goes out.
                </p>
              </div>

              <div className="rounded-2xl glow-outline-forest surface-shine text-white p-7 flex flex-col justify-between">
                <div className="relative z-10">
                  <div className="text-xs font-medium text-emerald-300">Free Forever</div>
                  <div className="mt-4 font-mono tabular-nums text-4xl font-bold shimmer-text-on-dark">
                    $0 / mo
                  </div>
                  <p className="mt-2 text-sm text-emerald-100/85">
                    Zero platform subscription fees. Pair free LLM tiers or run models locally.
                  </p>
                </div>
                <div className="relative z-10 mt-8 pt-4 border-t border-white/15 flex items-center justify-between">
                  <span className="text-xs text-emerald-200">AIRCIMPco Open Stack</span>
                  <button
                    onClick={() => onOpenConsole('connection')}
                    className="btn-3d-mint px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    <span className="relative z-10">Start Free</span>
                  </button>
                </div>
              </div>
            </div>
          </motion.section>

          {/* 3. COMPACT 6-TILE CAPABILITY STRIP */}
          <section id="features" className="max-w-7xl mx-auto px-6 pb-24">
            <div className="text-center max-w-2xl mx-auto">
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#063724] dark:text-white">
                Everything You Need for Personal Automation
              </h2>
            </div>

            <div className="mt-10 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {capabilityTiles.map((tile, i) => {
                const Icon = tile.icon;
                return (
                  <motion.div
                    key={tile.title}
                    initial={{ opacity: 0, y: 14 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.25 }}
                    transition={{ duration: 0.4, delay: i * 0.04, ease: EASE_OUT_EXPO }}
                    className="glow-card-hover rounded-xl border border-zinc-200/90 dark:border-zinc-800 bg-gradient-to-b from-white via-white to-emerald-50/40 dark:from-[#121D18] dark:via-[#111915] dark:to-emerald-950/20 p-5 text-center flex flex-col items-center gap-3"
                  >
                    <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-emerald-100 via-white to-emerald-50 dark:from-emerald-900/70 dark:via-emerald-950 dark:to-emerald-900/40 border border-emerald-200/90 dark:border-emerald-700/60 shadow-[0_6px_14px_-8px_rgba(21,128,61,0.45)] flex items-center justify-center text-[#15803D] dark:text-emerald-300">
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <h3 className="text-xs font-semibold text-[#0B1712] dark:text-white">
                        {tile.title}
                      </h3>
                      <p className="mt-1 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                        {tile.desc}
                      </p>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </section>

          {/* 4. DEEP FOREST INTERACTIVE ARCHITECTURE INSPECTOR */}
          <section id="system" className="max-w-7xl mx-auto px-6 pb-24">
            <div className="rounded-3xl glow-outline-forest surface-shine text-white p-8 lg:p-12 space-y-10">
              <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
                <div className="lg:col-span-6 space-y-6">
                  <div>
                    <h2 className="text-3xl sm:text-4xl font-bold leading-tight tracking-tight">
                      Architecture That Keeps You in{' '}
                      <span className="font-serif-accent shimmer-text-on-dark">Control</span>
                    </h2>
                    <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-emerald-100/85 max-w-lg">
                      Inspect each stage of the Baileys pipeline below. Every incoming event passes
                      hard guardrails before a single reply reaches WhatsApp.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-6 pt-1">
                    <div>
                      <div className="font-mono tabular-nums text-2xl font-bold text-white">$0</div>
                      <div className="mt-1 text-[11px] text-emerald-200">Platform Cost</div>
                    </div>
                    <div>
                      <div className="font-mono tabular-nums text-2xl font-bold text-white">6</div>
                      <div className="mt-1 text-[11px] text-emerald-200">Languages</div>
                    </div>
                    <div>
                      <div className="font-mono tabular-nums text-2xl font-bold text-white">4</div>
                      <div className="mt-1 text-[11px] text-emerald-200">Safety Layers</div>
                    </div>
                    <div>
                      <div className="font-mono tabular-nums text-2xl font-bold text-white">24/7</div>
                      <div className="mt-1 text-[11px] text-emerald-200">Auto-Reconnect</div>
                    </div>
                  </div>

                  <CompactIntegrationBadges />

                  <button
                    onClick={() => onOpenConsole('dashboard')}
                    className="btn-3d-white inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
                  >
                    <span className="relative z-10 inline-flex items-center gap-2">
                      <span>Launch Account Console</span>
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </button>
                </div>

                <div className="lg:col-span-6">
                  <div className="rounded-2xl overflow-hidden border border-white/15 bg-white/5">
                    <img
                      src={systemArchImg}
                      alt="Isometric Baileys relay architecture connecting smartphone, AI processor, and encrypted local vault"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover aspect-[16/9]"
                    />
                  </div>
                </div>
              </div>

              {/* Interactive Pipeline Node Selector */}
              <div className="pt-8 border-t border-white/12 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {ARCH_STAGES.map((stage) => {
                    const isSelected = stage.id === activeArch;
                    return (
                      <button
                        key={stage.id}
                        onClick={() => setActiveArch(stage.id)}
                        className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-gradient-to-br from-white via-emerald-50 to-white text-[#063724] border-white shadow-[0_12px_30px_-10px_rgba(134,239,172,0.55)] ring-1 ring-emerald-300/60'
                            : 'bg-white/6 text-white border-white/14 hover:bg-white/12 hover:border-emerald-300/50'
                        }`}
                      >
                        <div
                          className={`font-mono text-xs font-semibold ${
                            isSelected ? 'text-[#15803D]' : 'text-emerald-300'
                          }`}
                        >
                          {stage.step}. {stage.title}
                        </div>
                        <p
                          className={`mt-1.5 text-xs leading-relaxed ${
                            isSelected ? 'text-zinc-600' : 'text-emerald-100/75'
                          }`}
                        >
                          {stage.summary}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={currentArchStage.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="rounded-xl bg-black/20 border border-white/12 px-5 py-4 flex flex-wrap items-center justify-between gap-4 text-sm"
                  >
                    <div className="max-w-3xl text-emerald-50/90 leading-relaxed">
                      <span className="font-semibold text-white">
                        {currentArchStage.step}. {currentArchStage.title}:
                      </span>{' '}
                      {currentArchStage.detail}
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </section>

          {/* 5. PERSONAL BAILEYS VS. CLOUD BUSINESS API COMPARISON */}
          <section
            id="compare"
            className="border-t border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0E1410] py-24"
          >
            <div className="max-w-5xl mx-auto px-6">
              <div className="text-center max-w-2xl mx-auto mb-12">
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-2">
                  Why Baileys
                </p>
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#063724] dark:text-white">
                  Built for Your{' '}
                  <span className="font-serif-accent shimmer-text-emerald">
                    Personal
                  </span>{' '}
                  Account
                </h2>
                <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
                  No business verification, no template approvals, and no per-message platform
                  billing.
                </p>
              </div>

              <div className="glow-outline rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead>
                      <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs">
                        <th className="py-4 px-6 font-medium text-zinc-500 dark:text-zinc-400">
                          Capability
                        </th>
                        <th className="py-4 px-6 font-bold text-[#063724] dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/35">
                          VibeAgent (Baileys)
                        </th>
                        <th className="py-4 px-6 font-medium text-zinc-500 dark:text-zinc-400">
                          Cloud Business API
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                      {COMPARISON_ROWS.map((row) => (
                        <tr key={row.feature}>
                          <td className="py-4 px-6 font-medium text-[#0B1712] dark:text-white">
                            {row.feature}
                          </td>
                          <td className="py-4 px-6 bg-emerald-50/40 dark:bg-emerald-950/20 text-[#063724] dark:text-emerald-100 font-medium">
                            <span className="inline-flex items-center gap-2">
                              <Check className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0" />
                              <span>{row.vibeAgent}</span>
                            </span>
                          </td>
                          <td className="py-4 px-6 text-zinc-500 dark:text-zinc-400">
                            <span className="inline-flex items-center gap-2">
                              <X className="w-4 h-4 text-zinc-400 shrink-0" />
                              <span>{row.cloudApi}</span>
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </section>

          {/* 6. INTERACTIVE MULTILINGUAL SHOWCASE */}
          <section id="languages" className="max-w-7xl mx-auto px-6 py-24">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
              <div>
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-2">
                  Multilingual Identity System
                </p>
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#063724] dark:text-white">
                  Natural Greetings in{' '}
                  <span className="font-serif-accent shimmer-text-emerald">
                    Six Languages
                  </span>
                </h2>
              </div>
              <p className="text-sm text-zinc-600 dark:text-zinc-400 max-w-sm">
                Select any language to preview how Mahmud&apos;s Agent responds—attaching a real
                identity photo automatically with zero extra LLM calls.
              </p>
            </div>

            <div className="rounded-3xl glow-outline-vivid surface-shine p-6 sm:p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center text-white">
              <div className="relative z-10 lg:col-span-5 space-y-2.5">
                {(Object.keys(MULTILINGUAL_PREVIEWS) as LangKey[]).map((key) => {
                  const item = MULTILINGUAL_PREVIEWS[key];
                  const isSelected = activeLang === key;
                  return (
                    <button
                      key={key}
                      onClick={() => setActiveLang(key)}
                      className={`relative w-full px-4 py-3 rounded-xl flex items-center justify-between text-sm font-medium transition-colors cursor-pointer ${
                        isSelected
                          ? 'text-[#063724]'
                          : 'text-white hover:bg-white/12 border border-white/15'
                      }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="lang-selector-active"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-xl bg-white shadow-md"
                        />
                      )}
                      <span className="relative z-10 flex items-center gap-2.5">
                        <Globe className="w-4 h-4 shrink-0" />
                        <span>{item.name}</span>
                      </span>
                      <span
                        className={`relative z-10 ${
                          isSelected ? 'text-emerald-700 font-semibold' : 'text-emerald-100'
                        }`}
                      >
                        {item.native}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="relative z-10 lg:col-span-7 rounded-2xl bg-white dark:bg-[#111915] text-[#0B1712] dark:text-zinc-100 p-6 sm:p-8 space-y-5 shadow-xl ring-1 ring-white/40 min-h-[268px] flex flex-col justify-between">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800 pb-3">
                  <span className="font-medium text-[#063724] dark:text-emerald-300">
                    {currentLang.name} · {currentLang.trigger}
                  </span>
                  <span className="font-mono">0 LLM Tokens</span>
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeLang}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                    className="space-y-4 text-sm leading-relaxed my-2"
                  >
                    <div className="max-w-[82%] rounded-2xl rounded-tl-sm bg-zinc-100 dark:bg-zinc-900 border border-zinc-200/80 dark:border-zinc-800 px-4 py-3 text-zinc-800 dark:text-zinc-200">
                      {currentLang.incoming}
                    </div>

                    <div className="max-w-[92%] ml-auto rounded-2xl rounded-tr-sm bg-[#DCFCE7] dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800/70 px-4 py-3.5 text-[#063724] dark:text-emerald-100">
                      {currentLang.reply}
                      <div className="mt-2.5 pt-2 border-t border-emerald-300/60 dark:border-emerald-800/60 text-xs text-emerald-800 dark:text-emerald-300">
                        Random Mahmud Nil identity photo attached automatically
                      </div>
                    </div>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </section>

          {/* 7. SCREENSHOTS & INTERACTIVE CONSOLE PREVIEW */}
          <section
            id="screenshots"
            className="border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0E1410] py-24"
          >
            <div className="max-w-7xl mx-auto px-6">
              <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
                <div className="max-w-2xl">
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-2">
                    Interface &amp; Screenshots
                  </p>
                  <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#063724] dark:text-white">
                    Inspect Every Control Before You Pair
                  </h2>
                </div>

                <div
                  role="tablist"
                  aria-label="Console preview tabs"
                  className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 overflow-x-auto max-w-full"
                >
                  {screenshotTabs.map((tab) => (
                    <button
                      key={tab.key}
                      role="tab"
                      aria-selected={activeScreenshot === tab.key}
                      onClick={() => setActiveScreenshot(tab.key)}
                      className={`relative px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        activeScreenshot === tab.key
                          ? 'text-[#063724] dark:text-white'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-[#063724] dark:hover:text-white'
                      }`}
                    >
                      {activeScreenshot === tab.key && (
                        <motion.span
                          layoutId="screenshot-tab-bg"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-lg bg-white dark:bg-zinc-800 shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-10 glow-outline rounded-2xl overflow-hidden">
                <div className="px-5 py-3 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
                  <div className="font-medium text-[#0B1712] dark:text-zinc-200">
                    VibeAgent Console
                    <span className="mx-2 text-zinc-300 dark:text-zinc-700">/</span>
                    <span className="font-normal">
                      {screenshotTabs.find((t) => t.key === activeScreenshot)?.label}
                    </span>
                  </div>
                  <button
                    onClick={() =>
                      onOpenConsole(
                        activeScreenshot === 'console'
                          ? 'dashboard'
                          : activeScreenshot === 'accounts'
                          ? 'dashboard'
                          : activeScreenshot === 'contacts'
                          ? 'permissions'
                          : 'messages'
                      )
                    }
                    className="text-[#15803D] dark:text-emerald-400 hover:underline font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Open live view
                  </button>
                </div>

                <AnimatePresence mode="wait">
                  <motion.div
                    key={activeScreenshot}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                  >
                    {activeScreenshot === 'console' && (
                      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
                        <div className="lg:col-span-7 p-5 lg:p-7">
                          <MediaFrame
                            src={consoleOverviewImg}
                            alt="VibeAgent console displayed on laptop and paired smartphone"
                            aspectClass="aspect-[16/10]"
                            fallbackIcon={MessageSquare}
                            fallbackTitle="VibeAgent Console Preview"
                          />
                        </div>
                        <div className="lg:col-span-5 p-6 lg:p-8 flex flex-col justify-between border-t lg:border-t-0 lg:border-l border-zinc-200 dark:border-zinc-800">
                          <div className="space-y-5">
                            <h3 className="text-xl font-bold text-[#063724] dark:text-white">
                              One dashboard across all devices.
                            </h3>
                            <p className="text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                              Sign in with Google to create unlimited VibeAgent accounts, pair real
                              Baileys WhatsApp Web sessions, and inspect every query and log.
                            </p>
                            <div className="divide-y divide-zinc-200 dark:divide-zinc-800 text-sm">
                              <div className="py-3 flex items-center justify-between">
                                <span className="text-zinc-600 dark:text-zinc-400">
                                  WhatsApp state
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-[#063724] dark:text-white capitalize">
                                  {whatsappStatus.replace('_', ' ')}
                                </span>
                              </div>
                              <div className="py-3 flex items-center justify-between">
                                <span className="text-zinc-600 dark:text-zinc-400">
                                  Tracked contacts
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-[#063724] dark:text-white">
                                  {totalContacts}
                                </span>
                              </div>
                              <div className="py-3 flex items-center justify-between">
                                <span className="text-zinc-600 dark:text-zinc-400">
                                  Pending reviews
                                </span>
                                <span className="font-mono tabular-nums font-semibold text-[#063724] dark:text-white">
                                  {pendingReviews}
                                </span>
                              </div>
                            </div>
                          </div>
                          <button
                            onClick={() => onOpenConsole('connection')}
                            className="btn-3d-green-sm mt-6 w-fit px-5 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
                          >
                            <span className="relative z-10">Open WhatsApp Pairing</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {activeScreenshot === 'accounts' && (
                      <div className="p-6 lg:p-10 grid grid-cols-1 lg:grid-cols-2 gap-8">
                        <div className="space-y-3">
                          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                            Free Plan · Unlimited Accounts
                          </div>
                          <div className="p-5 rounded-xl bg-white dark:bg-[#0B120E] border border-zinc-200 dark:border-zinc-800 space-y-2.5 text-sm">
                            <p className="font-semibold text-[#063724] dark:text-white">
                              Manage every phone &amp; device separately.
                            </p>
                            <p className="text-xs text-zinc-600 dark:text-zinc-400">
                              Each account has its own name, device label, response scope, permitted
                              contacts, group hashtag rules, and personalized message instructions.
                            </p>
                          </div>
                        </div>
                        <div className="space-y-3">
                          <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                            Dedicated Bento Dashboard
                          </div>
                          <div className="p-5 rounded-xl bg-[#DCFCE7]/60 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 space-y-2 text-sm text-[#063724] dark:text-emerald-100">
                            <p>
                              Track total queries, received messages, sent replies, held drafts, and
                              audit logs in real time under your Google account.
                            </p>
                          </div>
                        </div>
                      </div>
                    )}

                    {activeScreenshot === 'contacts' && (
                      <div className="p-6 lg:p-10 overflow-x-auto">
                        <table className="w-full text-sm text-left border-t border-b border-zinc-200 dark:border-zinc-800">
                          <thead className="text-xs text-zinc-500 dark:text-zinc-400 border-b border-zinc-200 dark:border-zinc-800">
                            <tr>
                              <th className="py-3 pr-4 font-medium">Contact / Group</th>
                              <th className="py-3 pr-4 font-medium">Persona Profile</th>
                              <th className="py-3 pr-4 font-medium">Policy</th>
                              <th className="py-3 text-right font-medium">Agent</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                            <tr>
                              <td className="py-3.5 pr-4 font-semibold text-[#0B1712] dark:text-white">
                                AIRCIMPco Core Team
                              </td>
                              <td className="py-3.5 pr-4 text-zinc-600 dark:text-zinc-400">
                                Mahmud&apos;s Agent · #Mahmud trigger
                              </td>
                              <td className="py-3.5 pr-4 text-zinc-600 dark:text-zinc-400">
                                Group chat
                              </td>
                              <td className="py-3.5 text-right font-mono font-semibold text-[#15803D] dark:text-emerald-400">
                                ON
                              </td>
                            </tr>
                            <tr>
                              <td className="py-3.5 pr-4 font-semibold text-[#0B1712] dark:text-white">
                                Secondary Device Profile
                              </td>
                              <td className="py-3.5 pr-4 text-zinc-600 dark:text-zinc-400">
                                Assigned custom prompt &amp; phone
                              </td>
                              <td className="py-3.5 pr-4 text-zinc-600 dark:text-zinc-400">
                                Human review
                              </td>
                              <td className="py-3.5 text-right font-mono font-semibold text-[#15803D] dark:text-emerald-400">
                                ON
                              </td>
                            </tr>
                            <tr>
                              <td className="py-3.5 pr-4 font-semibold text-[#0B1712] dark:text-white">
                                Family Group
                              </td>
                              <td className="py-3.5 pr-4 text-zinc-600 dark:text-zinc-400">
                                Personal only
                              </td>
                              <td className="py-3.5 pr-4 text-zinc-600 dark:text-zinc-400">
                                Muted
                              </td>
                              <td className="py-3.5 text-right font-mono font-semibold text-zinc-400">
                                OFF
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    )}

                    {activeScreenshot === 'review' && (
                      <div className="p-6 lg:p-10 flex flex-wrap items-center justify-between gap-6">
                        <div className="max-w-xl space-y-2">
                          <div className="text-xs font-medium text-amber-700 dark:text-amber-400">
                            Sensitive Topic Escalation
                          </div>
                          <h3 className="text-lg font-bold text-[#0B1712] dark:text-white">
                            Financial, legal, and urgent messages pause for owner approval.
                          </h3>
                          <p className="text-sm text-zinc-600 dark:text-zinc-400">
                            Approve, edit, or discard suggested drafts right from the Review Queue
                            before anything is sent to WhatsApp.
                          </p>
                        </div>
                        <button
                          onClick={() => onOpenConsole('messages')}
                          className="btn-3d-green-sm px-5 py-2.5 rounded-xl text-sm font-bold cursor-pointer"
                        >
                          <span className="relative z-10">Open Held Queue</span>
                        </button>
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>
          </section>

          {/* 8. SECURITY & LIVE EMERGENCY STOP */}
          <section id="security" className="max-w-7xl mx-auto px-6 py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              <div className="lg:col-span-5">
                <MediaFrame
                  src={securityVaultImg}
                  alt="Anodized dark slate kill-switch dial beside a frosted glass security shield"
                  aspectClass="aspect-[4/3]"
                  fallbackIcon={Lock}
                  fallbackTitle="Security & Emergency Stop"
                />
              </div>

              <div className="lg:col-span-7 space-y-6">
                <div>
                  <p className="text-xs font-medium text-emerald-700 dark:text-emerald-400 mb-2">
                    Security &amp; Emergency Stop
                  </p>
                  <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#063724] dark:text-white">
                    Built for privacy. Ready to{' '}
                    <span className="font-serif-accent shimmer-text-emerald">
                      halt
                    </span>{' '}
                    in one click.
                  </h2>
                  <p className="mt-3 text-sm sm:text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-400 max-w-xl">
                    Multi-file session credentials stay strictly in a protected local folder. Phone
                    numbers, API keys, and sensitive message snippets are automatically redacted in
                    dashboard logs.
                  </p>
                </div>

                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm text-zinc-700 dark:text-zinc-300">
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>Prompt-injection defense &amp; strict non-impersonation guardrails</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>Message deduplication and loop protection stop bot ping-pong</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>Protected local session directory with one-click session wipe</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0 mt-0.5" />
                    <span>Automatic escalation for financial, urgent, or private topics</span>
                  </li>
                </ul>

                <div
                  className={`p-5 rounded-2xl flex flex-wrap items-center justify-between gap-4 ${
                    isEmergencyStop ? 'glow-outline-rose' : 'glow-outline'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <ShieldAlert
                      className={`w-5 h-5 shrink-0 mt-0.5 ${
                        isEmergencyStop
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-[#15803D] dark:text-emerald-400'
                      }`}
                    />
                    <div>
                      <div className="text-sm font-semibold text-[#0B1712] dark:text-white">
                        Emergency Stop:{' '}
                        <span
                          className={
                            isEmergencyStop
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-[#15803D] dark:text-emerald-400'
                          }
                        >
                          {isEmergencyStop ? 'Active (All replies halted)' : 'Standby'}
                        </span>
                      </div>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                        Connected directly to your live backend kill switch.
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={onToggleEmergencyStop}
                    className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                      isEmergencyStop ? 'btn-3d-rose' : 'btn-3d-outline'
                    }`}
                  >
                    <Power className="w-4 h-4" />
                    <span>{isEmergencyStop ? 'Resume Messaging' : 'Trigger Emergency Stop'}</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* 9. TWO-COLUMN FAQ ACCORDION */}
          <section
            id="faq"
            className="border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0E1410] py-24"
          >
            <div className="max-w-7xl mx-auto px-6">
              <div className="text-center max-w-2xl mx-auto mb-12">
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#063724] dark:text-white">
                  Frequently Asked{' '}
                  <span className="font-serif-accent shimmer-text-emerald">
                    Questions
                  </span>
                </h2>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                {FAQ_ITEMS.map((item, idx) => {
                  const isOpen = openFaq === idx;
                  return (
                    <div
                      key={item.q}
                      className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-[#F8FAF9] dark:bg-[#111915] overflow-hidden"
                    >
                      <button
                        onClick={() => setOpenFaq(isOpen ? null : idx)}
                        aria-expanded={isOpen}
                        className="w-full px-5 py-4 text-left flex items-center justify-between gap-4 cursor-pointer"
                      >
                        <span className="text-sm font-semibold text-[#0B1712] dark:text-white">
                          {item.q}
                        </span>
                        {isOpen ? (
                          <Minus className="w-4 h-4 text-[#15803D] dark:text-emerald-400 shrink-0" />
                        ) : (
                          <Plus className="w-4 h-4 text-zinc-500 shrink-0" />
                        )}
                      </button>
                      <AnimatePresence initial={false}>
                        {isOpen && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                            className="overflow-hidden"
                          >
                            <div className="px-5 pb-4 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                              {item.a}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* 10. FINAL CONVERSION BANNER */}
          <section className="max-w-7xl mx-auto px-6 py-20">
            <div className="relative overflow-hidden rounded-3xl glow-outline surface-shine green-white-luster p-10 lg:p-16 text-center">
              <div className="absolute inset-0 bg-dot-subtle opacity-55 pointer-events-none" />
              <div className="relative z-10 max-w-2xl mx-auto">
                <div className="w-12 h-12 rounded-2xl mx-auto mb-5 bg-gradient-to-br from-emerald-100 via-white to-emerald-50 dark:from-emerald-900/70 dark:via-[#11241a] dark:to-emerald-950 border border-emerald-200 dark:border-emerald-700/60 shadow-[0_8px_24px_-8px_rgba(22,163,74,0.45)] flex items-center justify-center">
                  <Shield className="w-6 h-6 text-[#15803D] dark:text-emerald-300" />
                </div>
                <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#063724] dark:text-white">
                  Ready to Automate Your{' '}
                  <span className="font-serif-accent shimmer-text-emerald">Personal</span> WhatsApp?
                </h2>
                <p className="mt-4 text-[15px] leading-relaxed text-zinc-600 dark:text-zinc-300">
                  Sign in with Google to create unlimited VibeAgent accounts, pair your phone via
                  real Baileys QR code, and manage every contact &amp; group rule.
                </p>
                <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
                  <button
                    onClick={() => onOpenConsole('dashboard')}
                    className="btn-3d-green inline-flex items-center gap-2 px-7 py-3.5 rounded-2xl text-sm font-bold cursor-pointer"
                  >
                    <span className="relative z-10 inline-flex items-center gap-2">
                      <span>Open VibeAgent Console</span>
                      <ArrowRight className="w-4 h-4" />
                    </span>
                  </button>
                </div>
              </div>
            </div>
          </section>
        </main>

        {/* Deep Forest-Emerald Footer */}
        <footer className={`bg-[#063724] text-emerald-100/85 ${isMobileLayout ? 'pb-20' : ''}`}>
          <div className={`max-w-7xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-12 gap-8 ${isMobileLayout ? 'px-4 py-8 gap-6' : ''}`}>
            <div className="md:col-span-5 space-y-3">
              <div className="text-xl font-bold text-white tracking-tight">VibeAgent</div>
              <p className="text-xs leading-relaxed text-emerald-100/75 max-w-sm">
                Free, self-hosted AI agentic automation for personal WhatsApp accounts powered by
                Baileys multi-device WebSockets. Built by Mahmud Nil at AIRCIMPco.
              </p>
              <p className="text-xs italic text-emerald-300">
                &ldquo;If it doesn&apos;t exist, we build it.&rdquo;
              </p>
            </div>

            <div className="md:col-span-2 space-y-2.5 text-xs">
              <div className="font-semibold text-white">Product</div>
              <div className="flex flex-col gap-2 text-emerald-100/75">
                <a href="#system" className="hover:text-white transition-colors">
                  System
                </a>
                <a href="#compare" className="hover:text-white transition-colors">
                  Compare
                </a>
                <a href="#languages" className="hover:text-white transition-colors">
                  Languages
                </a>
                <a href="#faq" className="hover:text-white transition-colors">
                  FAQ
                </a>
              </div>
            </div>

            <div className="md:col-span-3 space-y-2.5 text-xs">
              <div className="font-semibold text-white">Console</div>
              <div className="flex flex-col gap-2 items-start text-emerald-100/75">
                <button
                  onClick={() => onOpenConsole('connection')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  WhatsApp Pairing
                </button>
                <button
                  onClick={() => onOpenConsole('dashboard')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Account Dashboard
                </button>
                <button
                  onClick={() => onOpenConsole('permissions')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Permissions &amp; Rules
                </button>
                <button
                  onClick={() => onOpenConsole('messages')}
                  className="hover:text-white transition-colors cursor-pointer"
                >
                  Held Queue
                </button>
              </div>
            </div>

            <div className="md:col-span-2 space-y-2.5 text-xs">
              <div className="font-semibold text-white">Controls</div>
              <div className="flex flex-col items-start gap-2">
                <button
                  onClick={onToggleDarkMode}
                  className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-white/20 text-white hover:bg-white/10 transition-colors cursor-pointer"
                >
                  {isDarkMode ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                  <span>{isDarkMode ? 'Light Mode' : 'Dark Mode'}</span>
                </button>
                <button
                  onClick={scrollToTop}
                  className="inline-flex items-center gap-2 px-3 py-1.5 text-emerald-200 hover:text-white transition-colors cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                  <span>Back to top</span>
                </button>
              </div>
            </div>
          </div>

          <div className="border-t border-white/12">
            <div className="max-w-7xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-3 text-[11px] text-emerald-200/70">
              <span>VibeAgent · Personal WhatsApp Automation via Baileys</span>
              <span>AIRCIMPco · Curiosity Brings Knowledge.</span>
            </div>
          </div>
        </footer>

        {/* Sticky Bottom Mobile CTA Dock */}
        {isMobileLayout && (
          <div className="fixed sm:sticky bottom-0 inset-x-0 z-40 bg-white/94 dark:bg-[#0D1511]/94 backdrop-blur-lg border-t border-emerald-950/12 dark:border-emerald-900/50 px-3 pt-2.5 safe-area-pb">
            <div className="flex items-center gap-2">
              <button
                onClick={() => onOpenConsole('dashboard')}
                className="btn-3d-green-sm flex-1 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span className="relative z-10 inline-flex items-center gap-1.5">
                  <span>Open Console</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </span>
              </button>
              <button
                onClick={onToggleEmergencyStop}
                className={`px-3 py-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  isEmergencyStop ? 'btn-3d-rose' : 'btn-3d-outline'
                }`}
              >
                <ShieldAlert className="w-3.5 h-3.5" />
                <span className="relative z-10">{isEmergencyStop ? 'Stopped' : 'Stop'}</span>
              </button>
            </div>
          </div>
        )}
        </div>
      </div>
    </MotionConfig>
  );
}
