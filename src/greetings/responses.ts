import type { SupportedGreetingLanguage } from './language.js';

export interface GreetingTemplates {
  fullIntroduction: string;
  subsequentGreeting: string;
  questionGreetingPrefix: string;
}

export const GREETING_RESPONSES: Record<SupportedGreetingLanguage, GreetingTemplates> = {
  en: {
    fullIntroduction:
      "Hello there! Greetings. I'm Mahmud's AI Agent, an AI assistant configured around Mahmud Nil's communication preferences and interests. I'm here to assist with questions, information, technology, and general conversations. How may I help you today?",
    subsequentGreeting:
      "Hello again! Mahmud's AI Agent here. How can I assist you with your work or questions right now?",
    questionGreetingPrefix:
      "Hello! Greetings. Mahmud's AI Agent here — ",
  },
  bn: {
    fullIntroduction:
      "আসসালামু আলাইকুম! আমি মাহমুদের AI Agent। আমি একটি AI সহকারী, যা মাহমুদ নীলের পছন্দ, আগ্রহ ও যোগাযোগের ধরন অনুযায়ী কনফিগার করা হয়েছে। কীভাবে আপনাকে সহযোগিতা করতে পারি?",
    subsequentGreeting:
      "আসসালামু আলাইকুম! আবারও স্বাগতম। আমি মাহমুদের AI Agent। কীভাবে আপনাকে সাহায্য করতে পারি?",
    questionGreetingPrefix:
      "আসসালামু আলাইকুম! মাহমুদের AI Agent থেকে স্বাগতম — ",
  },
  ar: {
    fullIntroduction:
      "مرحباً! أنا مساعد محمود الذكي (Mahmud's AI Agent). أنا مساعد ذكاء اصطناعي مُهيأ وفقاً لتفضيلات محمود واهتماماته. كيف يمكنني مساعدتك اليوم؟",
    subsequentGreeting:
      "أهلاً بك مجدداً! معك مساعد محمود الذكي. كيف يمكنني مساعدتك الآن؟",
    questionGreetingPrefix:
      "مرحباً بك! مساعد محمود الذكي هنا — ",
  },
  fr: {
    fullIntroduction:
      "Bonjour ! Salutations. Je suis l'agent IA de Mahmud, configuré selon les préférences et les intérêts techniques de Mahmud Nil. Comment puis-je vous aider aujourd'hui ?",
    subsequentGreeting:
      "Bonjour à nouveau ! Agent IA de Mahmud à votre service. Comment puis-je vous aider ?",
    questionGreetingPrefix:
      "Bonjour ! Salutations de l'agent IA de Mahmud — ",
  },
  es: {
    fullIntroduction:
      "¡Hola! Saludos. Soy el Agente de IA de Mahmud, configurado según las preferencias y el estilo de comunicación de Mahmud Nil. ¿En qué puedo ayudarte hoy?",
    subsequentGreeting:
      "¡Hola de nuevo! Agente de Mahmud a tu disposición. ¿En qué te puedo colaborar?",
    questionGreetingPrefix:
      "¡Hola! Saludos del Agente de IA de Mahmud — ",
  },
  de: {
    fullIntroduction:
      "Guten Tag! Herzliche Grüße. Ich bin Mahmuds KI-Agent, konfiguriert nach den Vorlieben und Interessen von Mahmud Nil. Wie kann ich Ihnen heute helfen?",
    subsequentGreeting:
      "Hallo nochmals! Mahmuds KI-Agent hier. Wie kann ich behilflich sein?",
    questionGreetingPrefix:
      "Guten Tag! Grüße von Mahmuds KI-Agenten — ",
  },
};

export function getGreetingResponse(
  lang: SupportedGreetingLanguage,
  isFirstGreeting: boolean,
  hasQuestion: boolean
): string {
  const templates = GREETING_RESPONSES[lang] || GREETING_RESPONSES.en;
  if (hasQuestion) {
    return templates.questionGreetingPrefix;
  }
  return isFirstGreeting ? templates.fullIntroduction : templates.subsequentGreeting;
}
