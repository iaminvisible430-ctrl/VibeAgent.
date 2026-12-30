import { detectLanguage, type SupportedGreetingLanguage } from '../greetings/language.js';

export interface IdentityIntentResult {
  isIdentityQuery: boolean;
  asksIfOwner: boolean;
  asksCapabilities: boolean;
  language: SupportedGreetingLanguage;
  matchedPattern?: string;
}

const IDENTITY_PATTERNS = [
  // Asking identity
  { pattern: /\b(who\s+(are\s+you|is\s+this|made\s+you|created\s+you))\b/i, type: 'identity' },
  { pattern: /\b(introduce\s+yourself|tell\s+me\s+about\s+yourself|what\s+is\s+your\s+name|your\s+identity)\b/i, type: 'identity' },
  // Asking if the bot is Mahmud
  { pattern: /\b(are\s+you\s+(mahmud|nil|mahmud\s*nil|human|a\s+person|real))\b/i, type: 'are_you_owner' },
  { pattern: /\b(is\s+this\s+(mahmud|nil|mahmud\s*nil))\b/i, type: 'are_you_owner' },
  { pattern: /\b(are\s+you\s+mahmud'?s\s+(agent|bot|assistant))\b/i, type: 'identity' },
  // Capabilities
  { pattern: /\b(what\s+(can\s+you\s+do|are\s+your\s+features|do\s+you\s+do))\b/i, type: 'capabilities' },
  
  // Bengali
  { pattern: /(তুমি\s*কে|আপনি\s*কে|কে\s*আপনি|কে\s*তুমি|তোমার\s*নাম\s*কি|আপনার\s*নাম\s*কি)/i, type: 'identity' },
  { pattern: /(তুমি\s*কি\s*মাহমুদ|আপনি\s*কি\s*মাহমুদ|এটা\s*কি\s*মাহমুদ)/i, type: 'are_you_owner' },
  { pattern: /(নিজের\s*পরিচয়\s*দাও|আপনার\s*পরিচয়\s*দিন|তোমার\s*পরিচয়)/i, type: 'identity' },
  { pattern: /(তুমি\s*কি\s*করতে\s*পারো|আপনি\s*কি\s*করতে\s*পারেন)/i, type: 'capabilities' },

  // Arabic
  { pattern: /(من\s*أنت|من\s*انت|من\s*هذا|عرف\s*عن\s*نفسك)/i, type: 'identity' },
  { pattern: /(هل\s*أنت\s*محمود|هل\s*انت\s*محمود)/i, type: 'are_you_owner' },
  { pattern: /(ماذا\s*يمكنك\s*أن\s*تفعل|ماذا\s*تفعل)/i, type: 'capabilities' },
];

/**
 * Detects if a message is asking about the agent's identity
 */
export function detectIdentityIntent(text: string): IdentityIntentResult {
  const clean = (text || '').trim();
  const language = detectLanguage(clean);

  if (!clean) {
    return {
      isIdentityQuery: false,
      asksIfOwner: false,
      asksCapabilities: false,
      language,
    };
  }

  for (const item of IDENTITY_PATTERNS) {
    if (item.pattern.test(clean)) {
      return {
        isIdentityQuery: true,
        asksIfOwner: item.type === 'are_you_owner',
        asksCapabilities: item.type === 'capabilities',
        language,
        matchedPattern: item.type,
      };
    }
  }

  return {
    isIdentityQuery: false,
    asksIfOwner: false,
    asksCapabilities: false,
    language,
  };
}
