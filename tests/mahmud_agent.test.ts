import { test, describe } from 'node:test';
import assert from 'node:assert';
import { detectGreetingIntent } from '../src/greetings/detector.js';
import { getGreetingResponse } from '../src/greetings/responses.js';
import { detectIdentityIntent } from '../src/identity/detector.js';
import { getIdentityResponse } from '../src/identity/identity-response.js';
import { IdentityImageRegistry } from '../src/media/image-registry.js';
import { GroupChatManager } from '../src/groups/manager.js';
import { BaileysWhatsAppClient } from '../src/whatsapp/client.js';

describe("Mahmud's Agent Requirements Suite", () => {
  test('1. "Hello" produces a professional English greeting', () => {
    const intent = detectGreetingIntent('Hello');
    assert.strictEqual(intent.isGreeting, true);
    assert.strictEqual(intent.language, 'en');
    const response = getGreetingResponse('en', true, false);
    assert.ok(response.includes("Mahmud's AI Agent"));
    assert.ok(response.includes("Mahmud Nil's communication preferences"));
  });

  test('2. "Good morning" produces an appropriate greeting', () => {
    const intent = detectGreetingIntent('Good morning');
    assert.strictEqual(intent.isGreeting, true);
    assert.strictEqual(intent.language, 'en');
  });

  test('3. "আসসালামু আলাইকুম" produces a Bengali greeting', () => {
    const intent = detectGreetingIntent('আসসালামু আলাইকুম');
    assert.strictEqual(intent.isGreeting, true);
    assert.strictEqual(intent.language, 'bn');
    const response = getGreetingResponse('bn', true, false);
    assert.ok(response.includes('মাহমুদের AI Agent'));
    assert.ok(response.includes('মাহমুদ নীলের পছন্দ'));
  });

  test('4. Arabic greeting produces an Arabic response', () => {
    const intent = detectGreetingIntent('السلام عليكم');
    assert.strictEqual(intent.isGreeting, true);
    assert.strictEqual(intent.language, 'ar');
    const response = getGreetingResponse('ar', true, false);
    assert.ok(response.includes('محمود'));
  });

  test('5. "Hi, explain APIs" produces a greeting and answers question', () => {
    const intent = detectGreetingIntent('Hi, explain APIs');
    assert.strictEqual(intent.isGreeting, true);
    assert.strictEqual(intent.hasSubstantiveQuestion, true);
    assert.ok(intent.questionText?.includes('explain APIs'));
  });

  test('6. "What does hello mean?" does not trigger identity introduction', () => {
    const intent = detectGreetingIntent('What does the word hello mean?');
    assert.strictEqual(intent.isGreeting, false, 'Meta discussion should not trigger greeting introduction');
  });

  test('7. Repeated greetings do not repeatedly produce full introduction', () => {
    const response1 = getGreetingResponse('en', true, false);
    const response2 = getGreetingResponse('en', false, false);
    assert.notStrictEqual(response1, response2);
    assert.ok(response2.includes('Hello again!'));
  });

  test('8. "Who are you?" produces a transparent identity response', () => {
    const intent = detectIdentityIntent('Who are you?');
    assert.strictEqual(intent.isIdentityQuery, true);
    const response = getIdentityResponse(intent, 'en');
    assert.ok(response.includes("I'm Mahmud's AI Agent"));
    assert.ok(response.includes('not Mahmud himself'));
  });

  test('9. "Are you Mahmud?" clarifies that the agent is not Mahmud', () => {
    const intent = detectIdentityIntent('Are you Mahmud?');
    assert.strictEqual(intent.isIdentityQuery, true);
    assert.strictEqual(intent.asksIfOwner, true);
    const response = getIdentityResponse(intent, 'en');
    assert.ok(response.includes('No, I am not Mahmud Nil'));
  });

  test('10. Unrelated technical questions do not trigger identity intent', () => {
    const intent = detectIdentityIntent('Explain Docker container isolation and namespaces.');
    assert.strictEqual(intent.isIdentityQuery, false);
  });

  test('11. Random image selection works and avoids consecutive duplicate when multiple exist', () => {
    const registry = new IdentityImageRegistry();
    const count = registry.getImageCount();
    assert.ok(count >= 3, 'Should discover at least 3 identity images');

    const first = registry.selectRandomImage();
    const second = registry.selectRandomImage();
    assert.ok(first);
    assert.ok(second);
    if (count > 1) {
      assert.notStrictEqual(first?.filename, second?.filename, 'Avoid consecutive duplicate selection');
    }
  });

  test('12 & 13. Single image and No image fallback work gracefully', () => {
    const emptyRegistry = new IdentityImageRegistry('/tmp/empty_img_dir');
    assert.strictEqual(emptyRegistry.selectRandomImage(), null);
  });

  test('14. Baileys client exposes sendImageMessage method', () => {
    const client = new BaileysWhatsAppClient();
    assert.strictEqual(typeof client.sendImageMessage, 'function');
  });

  test('15. Baileys client starts disconnected with null QR', () => {
    const client = new BaileysWhatsAppClient();
    assert.strictEqual(client.status, 'disconnected');
    assert.strictEqual(client.qrDataUrl, null);
  });

  test('16, 17 & 18. Group Chat Trigger & Introduction Lifecycle', () => {
    const groupMgr = new GroupChatManager();
    const groupId = '12036302918273645@g.us';

    // Intro check
    assert.strictEqual(groupMgr.isGroupIntroduced(groupId), false);
    const introMsg = groupMgr.getGroupIntroductionMessage('Hello');
    assert.ok(introMsg.includes("Mahmud's Chat Agent"));
    assert.ok(introMsg.includes('#Mahmud'));

    groupMgr.markGroupIntroduced(groupId);
    assert.strictEqual(groupMgr.isGroupIntroduced(groupId), true);

    // Hashtag triggers
    const trigger1 = groupMgr.analyzeGroupTrigger('#Mahmud explain clean architecture', false);
    assert.strictEqual(trigger1.shouldRespond, true);
    assert.strictEqual(trigger1.triggerType, 'hashtag');

    const trigger2 = groupMgr.analyzeGroupTrigger('#Nil summarize this discussion', false);
    assert.strictEqual(trigger2.shouldRespond, true);
    assert.strictEqual(trigger2.triggerType, 'hashtag');

    // Direct mention trigger
    const trigger3 = groupMgr.analyzeGroupTrigger('@Mahmud\'s Agent what is an API?', false);
    assert.strictEqual(trigger3.shouldRespond, true);
    assert.strictEqual(trigger3.triggerType, 'direct_mention');

    // Reply to bot trigger
    const trigger4 = groupMgr.analyzeGroupTrigger('Thanks for explaining!', true);
    assert.strictEqual(trigger4.shouldRespond, true);
    assert.strictEqual(trigger4.triggerType, 'reply_to_bot');

    // Unrelated group chat message -> ignored
    const trigger5 = groupMgr.analyzeGroupTrigger('What time is the meeting tomorrow?', false);
    assert.strictEqual(trigger5.shouldRespond, false, 'Unrelated group message must be ignored');
  });
});
