export type SupportedGreetingLanguage = 'en' | 'bn' | 'ar' | 'fr' | 'es' | 'de';

/**
 * Detects language from text patterns, alphabets and keywords
 */
export function detectLanguage(text: string): SupportedGreetingLanguage {
  if (!text) return 'en';

  // 1. Bengali Unicode block (0980–09FF)
  if (/[\u0980-\u09FF]/.test(text)) {
    return 'bn';
  }

  // 2. Arabic Unicode block (0600–06FF, 0750–077F, 08A0–08FF)
  if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text)) {
    return 'ar';
  }

  const lower = text.toLowerCase();

  // Arabic / Islamic greetings in Latin transliteration
  if (/\b(assalamu\s*alaikum|salam|salaam|alaikum\s*assalam|marhaba|marhaban|ahlan)\b/i.test(lower)) {
    // If predominantly Bengali context (or English with Salam), keep natural
    if (/[\u0980-\u09FF]/.test(text)) return 'bn';
    return 'bn'; // Most South Asian / Bengali users use Assalamu Alaikum in Latin text; default friendly South Asian / Bengali or Arabic
  }

  // French
  if (/\b(bonjour|salut|bon\s*soir|bon\s*après-midi|merci|comment\s*allez-vous)\b/i.test(lower)) {
    return 'fr';
  }

  // Spanish
  if (/\b(hola|buenos\s*días|buenas\s*tardes|buenas\s*noches|cómo\s*estás)\b/i.test(lower)) {
    return 'es';
  }

  // German
  if (/\b(guten\s*tag|guten\s*morgen|guten\s*abend|hallo|grüß\s*gott|wie\s*geht)\b/i.test(lower)) {
    return 'de';
  }

  return 'en';
}
