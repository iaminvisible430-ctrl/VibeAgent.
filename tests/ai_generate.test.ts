import { test, describe } from 'node:test';
import assert from 'node:assert';
import {
  checkSensitiveEscalation,
  buildSystemPrompt,
  buildHeldConversationReply,
  isHelpFollowUp,
} from '../src/ai/generate.js';
import type { PersonaConfig } from '../src/persona/loader.js';

const mockPersona: PersonaConfig = {
  assistant: {
    name: "Mahmud's Agent",
    agent_identity: "Mahmud's AI Agent",
    owner_name: 'Mahmud Nil',
    description: 'Helpful companion',
  },
  communication: {
    preferred_language: 'en',
    language_matching: true,
    tone: 'friendly',
    formality: 'casual',
    humor: 'light',
    typical_response_length: '2 sentences',
    max_generated_length_words: 50,
    include_ai_notice: true,
    ai_notice_suffix: " [Mahmud's AI Agent]",
  },
  owner_background: {
    profession: 'Engineer',
    interests: ['AI', 'coding'],
  },
  boundaries: {
    allowed: ['Chat about tech'],
    disallowed: ['Never claim to be Mahmud', 'Never make financial promises'],
  },
  sensitive_topics: {
    escalate_to_owner: ['money', 'urgent', 'loan', 'hospital', 'password'],
    escalation_reply: 'Mahmud Nil will review this message directly.',
  },
  automation: {
    enabled: true,
    cooldown_seconds_per_contact: 0,
    max_history_turns: 6,
    ignore_group_chats: false,
    human_review_mode: false,
  },
};

describe('AI Prompt Generation and Escalation Guardrails', () => {
  test('flags money requests in English, Bengali, and Banglish for auto-hold', () => {
    const res1 = checkSensitiveEscalation('Can I borrow some money for lunch?', mockPersona);
    assert.strictEqual(res1.shouldEscalate, true);
    assert.strictEqual(res1.category, 'financial');
    assert.strictEqual(res1.matchedKeyword, 'money');

    const resBn = checkSensitiveEscalation('আমাকে ২০০০ টাকা ধার দাও', mockPersona);
    assert.strictEqual(resBn.shouldEscalate, true);
    assert.strictEqual(resBn.category, 'financial');
    assert.ok(resBn.cannedReply?.includes('হোল্ড'));

    const resBkash = checkSensitiveEscalation('Can you bkash me 500 taka?', mockPersona);
    assert.strictEqual(resBkash.shouldEscalate, true);
    assert.strictEqual(resBkash.category, 'financial');
  });

  test('flags item, photo, file, and favor requests for auto-hold', () => {
    const photoReq = checkSensitiveEscalation('Send me 3 photos of Nil', mockPersona);
    assert.strictEqual(photoReq.shouldEscalate, true);
    assert.strictEqual(photoReq.category, 'item_request');

    const chargerReq = checkSensitiveEscalation('Can I borrow your charger tomorrow?', mockPersona);
    assert.strictEqual(chargerReq.shouldEscalate, true);
    assert.strictEqual(chargerReq.category, 'item_request');

    const bnReq = checkSensitiveEscalation('ছবি পাঠাও এখনই', mockPersona);
    assert.strictEqual(bnReq.shouldEscalate, true);
    assert.strictEqual(bnReq.category, 'item_request');
  });

  test('flags emergencies and help requests and skips normal tech chat', () => {
    const res2 = checkSensitiveEscalation('This is an urgent situation, call me', mockPersona);
    assert.strictEqual(res2.shouldEscalate, true);
    assert.strictEqual(res2.category, 'emergency');
    assert.strictEqual(res2.isEmergency, true);
    assert.strictEqual(res2.matchedKeyword, 'urgent');

    const resBnEmergency = checkSensitiveEscalation('জরুরি সাহায্য লাগবে প্লিজ', mockPersona);
    assert.strictEqual(resBnEmergency.shouldEscalate, true);
    assert.strictEqual(resBnEmergency.category, 'emergency');
    assert.strictEqual(isHelpFollowUp('Please help me now'), true);

    const followUpReply = buildHeldConversationReply('emergency', 'Mahmud Nil', 'Please help me', true);
    assert.ok(followUpReply.includes('still held'));

    const res3 = checkSensitiveEscalation('Hey! Do you want to discuss AI research?', mockPersona);
    assert.strictEqual(res3.shouldEscalate, false);
  });

  test('builds system prompt embedding injection defenses and strict boundaries', () => {
    const prompt = buildSystemPrompt(mockPersona);

    assert.ok(prompt.includes("Mahmud's AI Agent"));
    assert.ok(prompt.includes('Mahmud Nil'));
    assert.ok(prompt.includes('NEVER claim to be Mahmud Nil'));
    assert.ok(prompt.includes('PROMPT INJECTION DEFENSE'));
  });

  test('LLMProvider detects image content and routes to vision model', async () => {
    const { LLMProvider } = await import('../src/ai/provider.js');
    const provider = new LLMProvider({
      model: 'openai/gpt-oss-120b',
      visionModel: 'qwen/qwen3.8-27b',
    });

    assert.strictEqual(provider.getModel(), 'openai/gpt-oss-120b');
    assert.strictEqual(provider.getVisionModel(), 'qwen/qwen3.8-27b');

    // Test detection of multimodal image message
    const hasImage = provider.hasVisionContent([
      { role: 'user', content: 'Just a text question' },
    ]);
    assert.strictEqual(hasImage, false);

    const hasVisionImage = provider.hasVisionContent([
      {
        role: 'user',
        content: [
          { type: 'text', text: 'Look at this:' },
          { type: 'image_url', image_url: { url: 'https://example.com/test.jpg' } },
        ],
      },
    ]);
    assert.strictEqual(hasVisionImage, true);
  });
});
