import { detectLanguage } from '../greetings/language.js';

export interface GroupConfig {
  enabled: boolean;
  introduction_enabled: boolean;
  introduce_once_per_group: boolean;
  respond_to_direct_mentions: boolean;
  respond_to_hashtags: boolean;
  supported_hashtags: string[];
  respond_to_replies: boolean;
  respond_to_every_message: boolean;
  group_memory_isolated: boolean;
}

export interface GroupTriggerResult {
  shouldRespond: boolean;
  triggerType?: 'hashtag' | 'direct_mention' | 'reply_to_bot' | 'name_address' | 'every_message' | 'introduction';
  matchedHashtag?: string;
  cleanQueryText: string;
}

export const DEFAULT_GROUP_CONFIG: GroupConfig = {
  enabled: true,
  introduction_enabled: true,
  introduce_once_per_group: true,
  respond_to_direct_mentions: true,
  respond_to_hashtags: true,
  supported_hashtags: ['#Mahmud', '#Nil'],
  respond_to_replies: true,
  respond_to_every_message: false,
  group_memory_isolated: true,
};

export class GroupChatManager {
  private introducedGroups = new Set<string>();
  private disabledGroups = new Set<string>();

  public isGroupIntroduced(groupId: string): boolean {
    return this.introducedGroups.has(groupId);
  }

  public markGroupIntroduced(groupId: string): void {
    this.introducedGroups.add(groupId);
  }

  public resetGroupIntroduction(groupId: string): void {
    this.introducedGroups.delete(groupId);
  }

  public isGroupDisabled(groupId: string): boolean {
    return this.disabledGroups.has(groupId);
  }

  public setGroupDisabled(groupId: string, disabled: boolean): void {
    if (disabled) {
      this.disabledGroups.add(groupId);
    } else {
      this.disabledGroups.delete(groupId);
    }
  }

  public getIntroducedGroupsList(): string[] {
    return Array.from(this.introducedGroups);
  }

  public getDisabledGroupsList(): string[] {
    return Array.from(this.disabledGroups);
  }

  /**
   * Generates localized group introduction message
   */
  public getGroupIntroductionMessage(textSample?: string): string {
    const lang = detectLanguage(textSample || '');
    if (lang === 'bn') {
      return (
        "আসসালামু আলাইকুম সবাইকে! আমি Mahmud's Chat Agent, মাহমুদ নীলের পছন্দ ও যোগাযোগের ধরন অনুযায়ী কনফিগার করা একটি AI সহকারী। মাহমুদ সব সময় অনলাইনে বা উত্তর দেওয়ার জন্য উপলব্ধ নাও থাকতে পারে, তাই প্রয়োজন হলে আমি প্রশ্নের উত্তর দিতে এবং আলোচনায় সহযোগিতা করতে এখানে আছি।\n\n" +
        "আমার কাছ থেকে উত্তর পেতে মেসেজে #Mahmud অথবা #Nil উল্লেখ করুন। আমি যথাসাধ্য সাহায্য করার চেষ্টা করব!"
      );
    }

    return (
      "Hello everyone! Greetings. I'm Mahmud's Chat Agent, an AI assistant configured around Mahmud Nil's preferences and communication style. Mahmud may not always be available, so I'm here to help answer your questions and assist with discussions when needed.\n\n" +
      "Feel free to mention #Mahmud or #Nil whenever you'd like an answer from me. I'll do my best to help!"
    );
  }

  /**
   * Checks if incoming group message triggers a response
   */
  public analyzeGroupTrigger(
    text: string,
    isReplyToBot: boolean,
    config: GroupConfig = DEFAULT_GROUP_CONFIG
  ): GroupTriggerResult {
    const raw = (text || '').trim();
    if (!raw) {
      return { shouldRespond: false, cleanQueryText: '' };
    }

    if (!config.enabled) {
      return { shouldRespond: false, cleanQueryText: raw };
    }

    if (config.respond_to_every_message) {
      return { shouldRespond: true, triggerType: 'every_message', cleanQueryText: raw };
    }

    // 1. Reply to bot's message
    if (config.respond_to_replies && isReplyToBot) {
      return { shouldRespond: true, triggerType: 'reply_to_bot', cleanQueryText: raw };
    }

    // 2. Hashtag triggers (#Mahmud, #Nil)
    if (config.respond_to_hashtags && config.supported_hashtags.length > 0) {
      for (const ht of config.supported_hashtags) {
        const escaped = ht.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const regex = new RegExp(`(?:^|\\s)${escaped}(?:\\b|\\s|$)`, 'i');
        if (regex.test(raw)) {
          const cleanText = raw.replace(new RegExp(escaped, 'gi'), '').trim();
          return {
            shouldRespond: true,
            triggerType: 'hashtag',
            matchedHashtag: ht,
            cleanQueryText: cleanText || raw,
          };
        }
      }
    }

    // 3. Direct mentions or address by name
    if (config.respond_to_direct_mentions) {
      const mentionRegex = /@mahmud'?s?\s*(agent|bot|assistant)?|@mahmud|@nil|#mahmud|#nil|mahmud'?s?\s+agent/i;
      if (mentionRegex.test(raw)) {
        const cleanText = raw.replace(mentionRegex, '').trim();
        return {
          shouldRespond: true,
          triggerType: 'direct_mention',
          cleanQueryText: cleanText || raw,
        };
      }
    }

    return { shouldRespond: false, cleanQueryText: raw };
  }
}

export const groupManager = new GroupChatManager();
