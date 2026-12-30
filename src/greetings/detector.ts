import { detectLanguage, type SupportedGreetingLanguage } from './language.js';

export interface GreetingDetectionResult {
  isGreeting: boolean;
  language: SupportedGreetingLanguage;
  isOnlyGreeting: boolean;
  hasSubstantiveQuestion: boolean;
  questionText?: string;
  matchedPhrase?: string;
}

// Patterns that discuss greetings meta-linguistically rather than greeting the bot
const META_GREETING_PATTERNS = [
  /what\s+(does|is)\s+(the\s+)?(word\s+)?["']?(hello|hi|hey|greetings|hola|bonjour)["']?\s+mean/i,
  /meaning\s+of\s+["']?(hello|hi|hey|greetings|hola|bonjour)["']?/i,
  /define\s+["']?(hello|hi|hey|greetings|hola|bonjour)["']?/i,
  /origin\s+of\s+["']?(hello|hi|hey|greetings)["']?/i,
  /why\s+do\s+(people|we)\s+say\s+["']?(hello|hi)["']?/i,
  /কীভাবে\s+হ্যালো\s+বলতে\s+হয়/i,
  /হ্যালো\s+শব্দের\s+অর্থ\s+কী/i,
];

// Core greeting regex patterns per language
const GREETING_PATTERNS: Array<{ lang: SupportedGreetingLanguage; regex: RegExp }> = [
  // Bengali
  {
    lang: 'bn',
    regex:
      /^(আসসালামু\s*আলাইকুম|সালামু\s*আলাইকুম|সালাম|হ্যালো|নমস্কার|শুভ\s*(সকাল|অপরাহ্ন|সন্ধ্যা|রাত্রি))([!,.\s]+.*)?$/i,
  },
  // Arabic
  {
    lang: 'ar',
    regex:
      /^(السلام\s*عليكم|وعليكم\s*السلام|مرحباً|مرحبا|أهلاً|اهلا|صباح\s*الخير|مساء\s*الخير|تحياتي)([!,.\s]+.*)?$/i,
  },
  // Islamic / South Asian transliteration
  {
    lang: 'bn',
    regex:
      /^(assalamu\s*alaikum|salam\s*alaikum|as-salamu\s*alaykum|salaam|asalamualaykum)([!,.\s]+.*)?$/i,
  },
  // French
  {
    lang: 'fr',
    regex:
      /^(bonjour|salut|bon\s*soir|bon\s*après-midi|salutations)([!,.\s]+.*)?$/i,
  },
  // Spanish
  {
    lang: 'es',
    regex:
      /^(hola|buenos\s*días|buenas\s*tardes|buenas\s*noches|saludos)([!,.\s]+.*)?$/i,
  },
  // German
  {
    lang: 'de',
    regex:
      /^(guten\s*tag|hallo|guten\s*morgen|guten\s*abend|grüß\s*gott)([!,.\s]+.*)?$/i,
  },
  // English
  {
    lang: 'en',
    regex:
      /^(hello\s+there|hello|hi\s+there|hi|hey\s+there|hey|greetings|good\s+(morning|afternoon|evening|day))([!,.\s]+.*)?$/i,
  },
];

const GREETING_WORDS_SET = new Set([
  'hello', 'hi', 'hey', 'greetings', 'morning', 'afternoon', 'evening',
  'bonjour', 'salut', 'hola', 'hallo',
  'সালাম', 'হ্যালো', 'নমস্কার', 'আসসালামু আলাইকুম',
  'مرحبا', 'مرحباً', 'أهلاً', 'اهلا', 'السلام عليكم'
]);

/**
 * Deterministically analyzes incoming message text for greeting intent
 */
export function detectGreetingIntent(rawText: string): GreetingDetectionResult {
  const text = (rawText || '').trim();
  if (!text) {
    return {
      isGreeting: false,
      language: 'en',
      isOnlyGreeting: false,
      hasSubstantiveQuestion: false,
    };
  }

  // 1. Check if the message is asking a meta-question about a greeting phrase
  for (const metaPattern of META_GREETING_PATTERNS) {
    if (metaPattern.test(text)) {
      return {
        isGreeting: false,
        language: detectLanguage(text),
        isOnlyGreeting: false,
        hasSubstantiveQuestion: true,
        questionText: text,
      };
    }
  }

  // 2. Normalize punctuation and check start of message
  const cleanStart = text.replace(/^[!?,.\s\-_]+/, '');

  for (const { lang, regex } of GREETING_PATTERNS) {
    const match = cleanStart.match(regex);
    if (match) {
      const greetingMatch = match[1] || match[0];
      
      // Extract the rest of the text after the greeting
      const remainder = cleanStart.slice(greetingMatch.length).replace(/^[,!?:.\s-]+/, '').trim();
      const hasSubstantiveQuestion = remainder.length > 2;

      return {
        isGreeting: true,
        language: lang === 'en' ? detectLanguage(text) : lang,
        isOnlyGreeting: !hasSubstantiveQuestion,
        hasSubstantiveQuestion,
        questionText: hasSubstantiveQuestion ? remainder : undefined,
        matchedPhrase: greetingMatch,
      };
    }
  }

  // 3. Fallback for single words matching greeting vocabulary
  const firstWord = text.split(/[\s,!?.]+/)[0].toLowerCase();
  if (GREETING_WORDS_SET.has(firstWord) && text.split(/\s+/).length <= 4) {
    const lang = detectLanguage(text);
    return {
      isGreeting: true,
      language: lang,
      isOnlyGreeting: text.split(/\s+/).length <= 2,
      hasSubstantiveQuestion: text.split(/\s+/).length > 2,
      questionText: text,
      matchedPhrase: firstWord,
    };
  }

  return {
    isGreeting: false,
    language: detectLanguage(text),
    isOnlyGreeting: false,
    hasSubstantiveQuestion: true,
    questionText: text,
  };
}
