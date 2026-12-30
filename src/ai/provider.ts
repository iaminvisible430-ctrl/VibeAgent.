import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import { redactText } from '../security/redactor.js';

dotenv.config();
dotenv.config({ path: '/.env' });

export type AIProviderType = 'gemini' | 'groq' | 'openai-compatible';

export interface AIModelOption {
  id: string;
  label: string;
  description: string;
  badge?: string;
  multimodal?: boolean;
  default?: boolean;
}

export const GEMINI_MODELS: AIModelOption[] = [
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash Lite',
    description: 'Fast, lightweight general reply model with image comprehension.',
    badge: 'Default',
    multimodal: true,
    default: true,
  },
  {
    id: 'gemini-helium',
    label: 'Gemini Helium (4 Flash)',
    description: 'Balanced next-gen flash model for richer replies and multimodal context.',
    badge: 'Balanced',
    multimodal: true,
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    description: 'High-capability general reasoning for detailed technical chats.',
    badge: 'Powerful',
    multimodal: true,
  },
];

export const GROQ_MODELS: AIModelOption[] = [
  {
    id: 'openai/gpt-oss-120b',
    label: 'GPT-OSS 120B',
    description: '120B parameter text reasoning model via Groq LPU.',
    badge: 'Text',
    default: true,
  },
  {
    id: 'qwen/qwen3.8-27b',
    label: 'Qwen 3.8 27B Vision',
    description: 'Multimodal vision model for WhatsApp image attachments.',
    badge: 'Vision',
    multimodal: true,
  },
];

export const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite';
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
export const DEFAULT_GROQ_VISION_MODEL = 'qwen/qwen3.8-27b';

export const ALLOWED_GEMINI_MODEL_IDS = new Set(GEMINI_MODELS.map((m) => m.id));

export const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

export interface ContentPartText {
  type: 'text';
  text: string;
}

export interface ContentPartImage {
  type: 'image_url';
  image_url: {
    url: string; // http(s) URL or base64 data URL
  };
}

export type MessageContent = string | (ContentPartText | ContentPartImage)[];

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: MessageContent;
}

export interface ProviderOptions {
  providerType?: AIProviderType;
  apiKey?: string;
  baseUrl?: string;
  model?: string;
  visionModel?: string;
  timeoutMs?: number;
  maxTokens?: number;
  temperature?: number;
  isVision?: boolean;
}

export interface ProviderResponse {
  content: string;
  modelUsed: string;
  reasoning?: string;
  finishReason?: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

type GeminiContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; mime_type?: string; data?: string; uri?: string };

type GeminiStep =
  | { type: 'user_input'; content: GeminiContentBlock[] }
  | { type: 'model_output'; content: GeminiContentBlock[] };

function parseImageUrlForGemini(url: string): GeminiContentBlock | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const dataUrlMatch = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(trimmed);
  if (dataUrlMatch) {
    return {
      type: 'image',
      mime_type: dataUrlMatch[1],
      data: dataUrlMatch[2].replace(/\s+/g, ''),
    };
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return {
      type: 'image',
      uri: trimmed,
    };
  }
  return null;
}

function toGeminiContentBlocks(content: MessageContent, includeImages: boolean): GeminiContentBlock[] {
  if (typeof content === 'string') {
    return [{ type: 'text', text: content }];
  }
  const blocks: GeminiContentBlock[] = [];
  for (const part of content) {
    if (part.type === 'text') {
      blocks.push({ type: 'text', text: part.text });
    } else if (part.type === 'image_url' && includeImages) {
      const imgBlock = parseImageUrlForGemini(part.image_url.url);
      if (imgBlock) {
        blocks.push(imgBlock);
      }
    }
  }
  if (blocks.length === 0) {
    blocks.push({ type: 'text', text: includeImages ? '' : '[User attached an image]' });
  }
  return blocks;
}

/**
 * Provider-independent LLM client supporting:
 * - Google AI Studio Gemini via @google/genai Interactions API (default, no user key UI needed)
 * - Groq / OpenAI-compatible endpoints with dynamic vision/non-vision routing
 */
export class LLMProvider {
  private providerType: AIProviderType;
  private apiKey: string;
  private baseUrl: string;
  private model: string;
  private visionModel: string;
  private timeoutMs: number;
  private maxTokens: number;
  private temperature: number;

  constructor(options: ProviderOptions = {}) {
    if (options.providerType) {
      this.providerType = options.providerType;
    } else if (
      (options.baseUrl && options.baseUrl.includes('groq.com')) ||
      (options.model && !options.model.startsWith('gemini-'))
    ) {
      this.providerType = 'groq';
    } else {
      this.providerType = 'gemini';
    }

    // Groq / OpenAI-compatible key (strictly separate from server-side GEMINI_API_KEY)
    this.apiKey =
      options.apiKey ||
      process.env.GROQ_API_KEY ||
      process.env.LLM_API_KEY ||
      '';

    this.baseUrl = (
      options.baseUrl ||
      process.env.LLM_BASE_URL ||
      'https://api.groq.com/openai/v1'
    ).replace(/\/+$/, '');

    if (this.providerType === 'gemini') {
      const requestedModel = options.model || DEFAULT_GEMINI_MODEL;
      this.model = ALLOWED_GEMINI_MODEL_IDS.has(requestedModel)
        ? requestedModel
        : DEFAULT_GEMINI_MODEL;
      const requestedVision = options.visionModel || this.model;
      this.visionModel = ALLOWED_GEMINI_MODEL_IDS.has(requestedVision)
        ? requestedVision
        : this.model;
    } else {
      this.model = options.model || process.env.LLM_MODEL || DEFAULT_GROQ_MODEL;
      this.visionModel =
        options.visionModel || process.env.LLM_VISION_MODEL || DEFAULT_GROQ_VISION_MODEL;
    }

    this.timeoutMs = options.timeoutMs || 25000;
    this.maxTokens = options.maxTokens || 350;
    this.temperature = options.temperature ?? 0.7;
  }

  public getProviderType(): AIProviderType {
    return this.providerType;
  }

  public getModel(): string {
    return this.model;
  }

  public getVisionModel(): string {
    return this.visionModel;
  }

  public getBaseUrl(): string {
    return this.providerType === 'gemini'
      ? 'Google AI Studio (Server-Side)'
      : this.baseUrl;
  }

  public getAvailableModels() {
    return {
      gemini: GEMINI_MODELS,
      groq: GROQ_MODELS,
    };
  }

  public hasGeminiKey(): boolean {
    const key = process.env.GEMINI_API_KEY || '';
    return Boolean(key.trim().length > 0);
  }

  public hasGroqKey(): boolean {
    const key =
      this.apiKey ||
      process.env.GROQ_API_KEY ||
      process.env.LLM_API_KEY ||
      '';
    return Boolean(key.trim().length > 0);
  }

  public hasApiKey(): boolean {
    return this.providerType === 'gemini' ? this.hasGeminiKey() : this.hasGroqKey();
  }

  public setApiKey(key: string): void {
    this.apiKey = key.trim();
  }

  public setProviderConfig(next: {
    providerType: AIProviderType;
    model?: string;
    visionModel?: string;
    baseUrl?: string;
  }): void {
    this.providerType = next.providerType;
    if (next.baseUrl && next.baseUrl.trim()) {
      this.baseUrl = next.baseUrl.trim().replace(/\/+$/, '');
    }

    if (next.providerType === 'gemini') {
      const targetModel = next.model && ALLOWED_GEMINI_MODEL_IDS.has(next.model)
        ? next.model
        : DEFAULT_GEMINI_MODEL;
      this.model = targetModel;
      this.visionModel =
        next.visionModel && ALLOWED_GEMINI_MODEL_IDS.has(next.visionModel)
          ? next.visionModel
          : targetModel;
    } else {
      this.model = next.model?.trim() || DEFAULT_GROQ_MODEL;
      this.visionModel = next.visionModel?.trim() || DEFAULT_GROQ_VISION_MODEL;
    }
  }

  /**
   * Detects if messages contain multimodal image attachments
   */
  public hasVisionContent(messages: ChatMessage[]): boolean {
    for (const msg of messages) {
      if (Array.isArray(msg.content)) {
        for (const part of msg.content) {
          if (part.type === 'image_url') {
            return true;
          }
        }
      }
    }
    return false;
  }

  private async generateWithGemini(
    messages: ChatMessage[],
    targetModel: string,
    maxTokens: number,
    includeImages: boolean,
    timeoutMs: number
  ): Promise<ProviderResponse> {
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      throw new Error(
        'Google AI Studio Gemini is not ready: server environment variable GEMINI_API_KEY is missing.'
      );
    }

    if (DEPRECATED_GEMINI_MODELS.has(targetModel)) {
      throw new Error(`Model "${targetModel}" is deprecated and unsupported.`);
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' },
      },
    });

    const systemParts: string[] = [];
    const turns: ChatMessage[] = [];
    for (const msg of messages) {
      if (msg.role === 'system') {
        const text =
          typeof msg.content === 'string'
            ? msg.content
            : msg.content
                .filter((p): p is ContentPartText => p.type === 'text')
                .map((p) => p.text)
                .join('\n');
        if (text.trim()) systemParts.push(text.trim());
      } else {
        turns.push(msg);
      }
    }

    const systemInstruction = systemParts.join('\n\n') || undefined;

    let inputPayload: string | GeminiContentBlock[] | GeminiStep[];
    if (turns.length === 1 && turns[0].role === 'user') {
      const onlyContent = turns[0].content;
      if (typeof onlyContent === 'string') {
        inputPayload = onlyContent;
      } else {
        inputPayload = toGeminiContentBlocks(onlyContent, includeImages);
      }
    } else {
      inputPayload = turns.map((turn): GeminiStep => ({
        type: turn.role === 'assistant' ? 'model_output' : 'user_input',
        content: toGeminiContentBlocks(turn.content, includeImages),
      }));
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const callPromise = ai.interactions.create({
        model: targetModel,
        input: inputPayload as any,
        ...(systemInstruction ? { system_instruction: systemInstruction } : {}),
        generation_config: {
          max_output_tokens: maxTokens,
        },
        store: false,
      });

      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`Gemini request timed out after ${timeoutMs}ms.`));
        }, timeoutMs);
      });

      const interaction = (await Promise.race([callPromise, timeoutPromise])) as {
        output_text?: string;
      };

      if (timer) clearTimeout(timer);

      const replyText = (interaction.output_text ?? '').trim();
      return {
        content: replyText,
        modelUsed: targetModel,
      };
    } catch (err: any) {
      if (timer) clearTimeout(timer);
      const rawMessage = err?.message || 'Unknown error occurred while contacting Gemini.';

      // If an image attachment failed to parse upstream, retry once with text-only context
      if (
        includeImages &&
        (rawMessage.toLowerCase().includes('image') ||
          rawMessage.includes('400') ||
          rawMessage.toLowerCase().includes('invalid'))
      ) {
        const textOnlyMessages: ChatMessage[] = messages.map((m) => {
          if (Array.isArray(m.content)) {
            const textParts = m.content
              .filter((p): p is ContentPartText => p.type === 'text')
              .map((p) => p.text);
            return {
              role: m.role,
              content: `${textParts.join('\n')} [User attached an image]`.trim(),
            };
          }
          return m;
        });
        return this.generateWithGemini(textOnlyMessages, targetModel, maxTokens, false, timeoutMs);
      }

      throw new Error(`Gemini API Error: ${redactText(rawMessage)}`);
    }
  }

  /**
   * Generates a chat completion with active provider (Gemini Interactions API or Groq/OpenAI-compatible)
   */
  public async generateChat(
    messages: ChatMessage[],
    overrideOptions: Partial<ProviderOptions> = {}
  ): Promise<ProviderResponse> {
    const activeProvider = overrideOptions.providerType || this.providerType;
    const timeoutMs = overrideOptions.timeoutMs || this.timeoutMs;
    const maxTokens = overrideOptions.maxTokens || this.maxTokens;
    const isVision = overrideOptions.isVision ?? this.hasVisionContent(messages);

    if (activeProvider === 'gemini') {
      const requestedModel = isVision
        ? overrideOptions.visionModel || this.visionModel || this.model
        : overrideOptions.model || this.model;
      const targetModel = ALLOWED_GEMINI_MODEL_IDS.has(requestedModel)
        ? requestedModel
        : DEFAULT_GEMINI_MODEL;
      return this.generateWithGemini(messages, targetModel, maxTokens, isVision, timeoutMs);
    }

    const key =
      overrideOptions.apiKey ||
      this.apiKey ||
      process.env.GROQ_API_KEY ||
      process.env.LLM_API_KEY ||
      '';
    const baseUrl = (overrideOptions.baseUrl || this.baseUrl).replace(/\/+$/, '');
    const temperature = overrideOptions.temperature ?? this.temperature;

    if (!key) {
      throw new Error(
        'AI Provider Error: No API key configured. Set GROQ_API_KEY or switch to Google AI Studio Gemini.'
      );
    }

    const targetModel = isVision
      ? overrideOptions.visionModel || this.visionModel
      : overrideOptions.model || this.model;

    const endpoint = baseUrl.endsWith('/chat/completions')
      ? baseUrl
      : `${baseUrl}/chat/completions`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const formattedMessages = messages.map((m) => {
      if (!isVision && Array.isArray(m.content)) {
        const textParts = m.content
          .filter((p): p is ContentPartText => p.type === 'text')
          .map((p) => p.text);
        return {
          role: m.role,
          content: textParts.join('\n'),
        };
      }
      return m;
    });

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        body: JSON.stringify({
          model: targetModel,
          messages: formattedMessages,
          max_tokens: maxTokens,
          temperature,
        }),
        signal: controller.signal,
      });

      clearTimeout(timer);

      if (!response.ok) {
        let errorDetail = '';
        try {
          const errBody = await response.json();
          errorDetail = errBody.error?.message || JSON.stringify(errBody);
        } catch {
          errorDetail = await response.text();
        }

        if (isVision && (response.status === 400 || errorDetail.toLowerCase().includes('image'))) {
          const textOnlyMessages: ChatMessage[] = messages.map((m) => {
            if (Array.isArray(m.content)) {
              const textParts = m.content
                .filter((p): p is ContentPartText => p.type === 'text')
                .map((p) => p.text);
              return {
                role: m.role,
                content: `${textParts.join('\n')} [User attached an image]`,
              };
            }
            return m;
          });

          return this.generateChat(textOnlyMessages, {
            ...overrideOptions,
            isVision: false,
            model: this.model,
          });
        }

        if (response.status === 401) {
          throw new Error('AI Provider Authentication Failed: Invalid or missing API key.');
        } else if (response.status === 429) {
          throw new Error(`AI Provider Rate Limit Exceeded: ${redactText(errorDetail)}`);
        } else if (response.status >= 500) {
          throw new Error(`AI Provider Internal Error (${response.status}): ${redactText(errorDetail)}`);
        }

        throw new Error(`AI Provider HTTP ${response.status}: ${redactText(errorDetail)}`);
      }

      const json = await response.json();
      const choice = json.choices?.[0];
      const replyText = choice?.message?.content || '';
      const reasoning = choice?.message?.reasoning;

      return {
        content: replyText.trim(),
        modelUsed: targetModel,
        reasoning,
        finishReason: choice?.finish_reason,
        usage: json.usage
          ? {
              promptTokens: json.usage.prompt_tokens || 0,
              completionTokens: json.usage.completion_tokens || 0,
              totalTokens: json.usage.total_tokens || 0,
            }
          : undefined,
      };
    } catch (err: any) {
      clearTimeout(timer);
      if (err.name === 'AbortError') {
        throw new Error(`AI Provider request timed out after ${timeoutMs}ms.`);
      }
      throw new Error(redactText(err.message || 'Unknown error occurred while contacting AI provider.'));
    }
  }
}
