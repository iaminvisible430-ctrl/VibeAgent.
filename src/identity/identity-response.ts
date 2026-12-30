import type { SupportedGreetingLanguage } from '../greetings/language.js';
import type { IdentityIntentResult } from './detector.js';

export function getIdentityResponse(
  intent: IdentityIntentResult,
  customLanguage?: SupportedGreetingLanguage
): string {
  const lang = customLanguage || intent.language || 'en';

  if (lang === 'bn') {
    if (intent.asksIfOwner) {
      return "না, আমি মাহমুদ নীল নই। আমি মাহমুদের AI Agent — একটি কৃত্রিম বুদ্ধিমত্তা সহকারী, যা মাহমুদ নীলের প্রযুক্তিগত পছন্দ, আগ্রহ ও যোগাযোগের ধরন অনুযায়ী কনফিগার করা হয়েছে।";
    }
    if (intent.asksCapabilities) {
      return "আমি মাহমুদের AI Agent। আমি কৃত্রিম বুদ্ধিমত্তা, সফটওয়্যার ইঞ্জিনিয়ারিং, প্রযুক্তি গবেষণা এবং সাধারণ আলোচনায় সহায়তা করতে পারি। আমি কোনো কাজ সম্পন্ন না করে মিথ্যা দাবি করি না এবং সর্বদা তথ্যের সত্যতা বজায় রাখি।";
    }
    return "আমি মাহমুদের AI Agent — মাহমুদ নীলের আগ্রহ, পছন্দ ও যোগাযোগের ধরন অনুযায়ী কনফিগার করা একটি AI সহকারী। আমি প্রযুক্তি, গবেষণা, প্রশ্ন ও সাধারণ আলোচনায় সহায়তা করতে পারি। আমি একটি AI সহকারী, মাহমুদ নিজে নই।";
  }

  if (lang === 'ar') {
    if (intent.asksIfOwner) {
      return "لا، لستُ محمود نيل شخصياً. أنا مساعد محمود الذكي (Mahmud's AI Agent) — مساعد ذكاء اصطناعي مُهيأ وفقاً لاهتمامات وتفضيلات محمود نيل التقنية.";
    }
    return "أنا مساعد محمود الذكي (Mahmud's AI Agent) — مساعد ذكاء اصطناعي مُهيأ وفقاً لاهتمامات وتفضيلات محمود نيل. يمكنني المساعدة في الأسئلة، التقنية، الأبحاث، والمحادثات العامة. أنا مساعد ذكاء اصطناعي ولست محمود نفسه.";
  }

  // Default English
  if (intent.asksIfOwner) {
    return "No, I am not Mahmud Nil. I'm Mahmud's AI Agent — an AI assistant configured around Mahmud Nil's interests, preferences, and communication style. I am an AI assistant, not Mahmud himself.";
  }

  if (intent.asksCapabilities) {
    return "I'm Mahmud's AI Agent. I can assist with questions regarding artificial intelligence, software engineering, automation architecture, research inquiries, and general discussions aligned with Mahmud Nil's technical perspective.";
  }

  return "I'm Mahmud's AI Agent — an AI assistant configured around Mahmud Nil's interests, preferences, and communication style. I can help with questions, technology, research, and general conversations. I'm an AI assistant, not Mahmud himself.";
}
