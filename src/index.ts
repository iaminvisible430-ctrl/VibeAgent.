/**
 * WhatsApp AI Persona Agent - Core exports
 */
export { BaileysWhatsAppClient } from './whatsapp/client.js';
export { normalizeIncomingMessage, shouldProcessMessage } from './whatsapp/messages.js';
export { LLMProvider } from './ai/provider.js';
export { generatePersonaResponse, buildSystemPrompt, checkSensitiveEscalation } from './ai/generate.js';
export { loadPersona, savePersona, loadAppConfig, saveAppConfig, validatePersonaYamlString } from './persona/loader.js';
export { MessageDeduplicator, RateLimiter } from './security/validator.js';
export { redactText, redactPhone, redactJid, sanitizePayload } from './security/redactor.js';
export { createAuthMiddleware } from './security/auth.js';
export { agentStore } from './dashboard/store.js';
export { dashboardRouter, processIncomingMessage } from './dashboard/routes.js';
