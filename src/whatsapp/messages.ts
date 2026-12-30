import { redactJid } from '../security/redactor.js';

export interface NormalizedMessage {
  id: string;
  remoteJid: string;
  senderPhone: string;
  senderName: string;
  text: string;
  imageUrl?: string;
  timestamp: number;
  isGroup: boolean;
  isFromMe: boolean;
  isReplyToBot?: boolean;
  participantJid?: string;
  rawType?: string;
}

/**
 * Normalizes Baileys or raw message object into a clean, uniform representation
 */
export function normalizeIncomingMessage(rawMsg: any): NormalizedMessage | null {
  if (!rawMsg || !rawMsg.key) return null;

  const key = rawMsg.key;
  const messageId = key.id || '';
  const remoteJid = key.remoteJid || '';
  const isFromMe = Boolean(key.fromMe);
  const isGroup = remoteJid.endsWith('@g.us');

  // Participant in group chat
  const participantJid = key.participant || rawMsg.participant || (isGroup ? '' : remoteJid);

  // Sender name from pushName or key
  const senderName =
    rawMsg.pushName ||
    (participantJid ? participantJid.split('@')[0] : remoteJid.split('@')[0]);
  const senderPhone = (participantJid || remoteJid)
    .replace('@s.whatsapp.net', '')
    .replace('@g.us', '')
    .replace('@lid', '');

  // Extract text body from various Baileys message types
  const msgObj = rawMsg.message;
  let text = '';
  let rawType = 'unknown';
  let isReplyToBot = Boolean(rawMsg.isReplyToBot);

  if (msgObj) {
    const contextInfo =
      msgObj.extendedTextMessage?.contextInfo ||
      msgObj.imageMessage?.contextInfo ||
      msgObj.videoMessage?.contextInfo;

    if (contextInfo) {
      // Check if quoted message was from owner/bot
      if (contextInfo.participant && (contextInfo.participant.includes('bot') || contextInfo.participant.includes('s.whatsapp.net'))) {
        // If participant matches bot JID or isQuoted
        isReplyToBot = true;
      }
      if (contextInfo.quotedMessage) {
        isReplyToBot = true;
      }
    }

    if (typeof msgObj.conversation === 'string') {
      text = msgObj.conversation;
      rawType = 'conversation';
    } else if (msgObj.extendedTextMessage?.text) {
      text = msgObj.extendedTextMessage.text;
      rawType = 'extendedTextMessage';
    } else if (msgObj.imageMessage?.caption) {
      text = msgObj.imageMessage.caption;
      rawType = 'imageMessage';
    } else if (msgObj.videoMessage?.caption) {
      text = msgObj.videoMessage.caption;
      rawType = 'videoMessage';
    } else if (msgObj.documentMessage?.caption) {
      text = msgObj.documentMessage.caption;
      rawType = 'documentMessage';
    } else if (msgObj.buttonsResponseMessage?.selectedDisplayText) {
      text = msgObj.buttonsResponseMessage.selectedDisplayText;
      rawType = 'buttonsResponse';
    } else if (msgObj.templateButtonReplyMessage?.selectedDisplayText) {
      text = msgObj.templateButtonReplyMessage.selectedDisplayText;
      rawType = 'templateButtonReply';
    } else if (msgObj.listResponseMessage?.title) {
      text = msgObj.listResponseMessage.title;
      rawType = 'listResponse';
    }
  }

  // Extract image URL or base64 attachment if present
  let imageUrl = rawMsg.imageUrl || rawMsg.image_url || rawMsg.image;
  if (!imageUrl && msgObj?.imageMessage?.url) {
    imageUrl = msgObj.imageMessage.url;
  }
  // If thumbnail buffer exists and no full URL
  if (!imageUrl && msgObj?.imageMessage?.jpegThumbnail) {
    const thumbBuf = Buffer.isBuffer(msgObj.imageMessage.jpegThumbnail)
      ? msgObj.imageMessage.jpegThumbnail
      : Buffer.from(msgObj.imageMessage.jpegThumbnail);
    imageUrl = `data:image/jpeg;base64,${thumbBuf.toString('base64')}`;
  }

  // Fallback for simulated or plain-object messages
  if (!text && typeof rawMsg.text === 'string') {
    text = rawMsg.text;
    rawType = 'plain';
  }

  if (!text && imageUrl) {
    text = 'Look at this picture:';
    rawType = 'imageMessage';
  }

  return {
    id: messageId,
    remoteJid,
    senderPhone,
    senderName,
    text: text.trim(),
    imageUrl,
    timestamp: rawMsg.messageTimestamp
      ? (typeof rawMsg.messageTimestamp === 'number'
          ? rawMsg.messageTimestamp * 1000
          : Number(rawMsg.messageTimestamp) * 1000)
      : Date.now(),
    isGroup,
    isFromMe,
    isReplyToBot,
    participantJid,
    rawType,
  };
}

/**
 * Filter rules: determines whether message should be processed for automated reply
 */
export function shouldProcessMessage(
  msg: NormalizedMessage,
  options: {
    ignoreGroups: boolean;
    autoReplyEnabled: boolean;
    emergencyStop: boolean;
    blacklistJids?: string[];
  }
): { process: boolean; dropReason?: string } {
  // 1. Never reply to own messages
  if (msg.isFromMe) {
    return { process: false, dropReason: 'Message is from owner/bot itself.' };
  }

  // 2. Emergency stop active
  if (options.emergencyStop) {
    return { process: false, dropReason: 'Emergency stop is active.' };
  }

  // 3. Automation disabled
  if (!options.autoReplyEnabled) {
    return { process: false, dropReason: 'Automatic replies are currently disabled.' };
  }

  // 4. Group chats
  if (msg.isGroup && options.ignoreGroups) {
    return { process: false, dropReason: 'Group chat messages are ignored by policy.' };
  }

  // 5. Empty or non-text message (unless imageUrl is present)
  if ((!msg.text || msg.text.trim().length === 0) && !msg.imageUrl) {
    return { process: false, dropReason: `Unsupported message type or empty text (${msg.rawType}).` };
  }

  // 6. Blacklisted contact
  if (options.blacklistJids && options.blacklistJids.includes(msg.remoteJid)) {
    return { process: false, dropReason: `Contact ${redactJid(msg.remoteJid)} is on blacklist.` };
  }

  return { process: true };
}
