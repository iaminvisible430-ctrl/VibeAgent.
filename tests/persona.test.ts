import { test, describe } from 'node:test';
import assert from 'node:assert';
import { validatePersonaSchema, validatePersonaYamlString } from '../src/persona/loader.js';

describe('Persona YAML Parsing and Validation', () => {
  test('validates a complete, valid persona configuration', () => {
    const validYaml = `
assistant:
  name: "Taylor's Assistant"
  owner_name: "Taylor"
  description: "Personal AI companion"
communication:
  preferred_language: "en"
  language_matching: true
  tone: "friendly and casual"
  formality: "casual"
  humor: "subtle"
  typical_response_length: "2 sentences"
  max_generated_length_words: 80
  include_ai_notice: true
  ai_notice_suffix: " [AI]"
owner_background:
  interests: ["reading", "cycling"]
boundaries:
  allowed:
    - "Answer schedule questions"
  disallowed:
    - "Never claim to be the human owner"
    - "Never invent memories"
sensitive_topics:
  escalate_to_owner: ["urgent", "money", "loan"]
  escalation_reply: "I will notify Taylor."
automation:
  enabled: true
  cooldown_seconds_per_contact: 60
  max_history_turns: 6
  ignore_group_chats: true
  human_review_mode: false
`;

    const result = validatePersonaYamlString(validYaml);
    assert.strictEqual(result.valid, true, `Expected valid YAML, got: ${result.errors.join(', ')}`);
    assert.ok(result.parsed);
    assert.strictEqual(result.parsed.assistant.name, "Taylor's Assistant");
    assert.strictEqual(result.parsed.boundaries.disallowed.length, 2);
  });

  test('catches missing assistant.owner_name', () => {
    const invalidYaml = `
assistant:
  name: "Nameless Bot"
communication:
  tone: "polite"
  max_generated_length_words: 50
boundaries:
  allowed: ["chat"]
  disallowed: ["Never pretend to be human"]
sensitive_topics:
  escalate_to_owner: []
  escalation_reply: "Wait"
automation:
  enabled: true
  cooldown_seconds_per_contact: 30
`;
    const result = validatePersonaYamlString(invalidYaml);
    assert.strictEqual(result.valid, false);
    assert.ok(result.errors.some(e => e.includes('assistant.owner_name')));
  });

  test('catches empty disallowed boundaries', () => {
    const invalid = {
      assistant: { name: 'Bot', owner_name: 'Alex' },
      communication: { tone: 'warm', max_generated_length_words: 50 },
      boundaries: { allowed: ['talk'], disallowed: [] },
      sensitive_topics: { escalate_to_owner: [], escalation_reply: 'Hold on' },
      automation: { enabled: true, cooldown_seconds_per_contact: 60 },
    };
    const result = validatePersonaSchema(invalid);
    assert.strictEqual(result.valid, false);
    assert.ok(result.errors.some(e => e.includes('boundaries.disallowed')));
  });
});
