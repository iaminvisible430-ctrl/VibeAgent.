import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';

export interface PersonaConfig {
  assistant: {
    name: string;
    agent_identity?: string;
    owner_name: string;
    self_description?: string;
    organization?: string;
    motto?: string;
    philosophy?: string;
    description: string;
    version?: string;
  };
  communication: {
    preferred_language: string;
    support_bengali?: boolean;
    language_matching: boolean;
    tone: string;
    formality: string;
    humor: string;
    typical_response_length: string;
    max_generated_length_words: number;
    include_ai_notice: boolean;
    ai_notice_suffix: string;
  };
  owner_background: {
    profession?: string;
    organization?: string;
    timezone?: string;
    availability_note?: string;
    interests: string[];
  };
  boundaries: {
    allowed: string[];
    disallowed: string[];
  };
  sensitive_topics: {
    escalate_to_owner: string[];
    escalation_reply: string;
  };
  automation: {
    enabled: boolean;
    cooldown_seconds_per_contact: number;
    max_history_turns: number;
    ignore_group_chats: boolean;
    human_review_mode: boolean;
  };
  greetings?: {
    enabled: boolean;
    professional_tone: boolean;
    multilingual: boolean;
    introduce_agent_on_first_greeting: boolean;
    repeat_full_introduction: boolean;
    detect_greeting_with_question: boolean;
    default_language: string;
  };
  identity_system?: {
    enabled: boolean;
    send_images_on_identity: boolean;
    send_images_on_greetings: boolean;
    send_images_on_both: boolean;
  };
  group_chat?: {
    enabled: boolean;
    introduction_enabled: boolean;
    introduce_once_per_group: boolean;
    respond_to_direct_mentions: boolean;
    respond_to_hashtags: boolean;
    supported_hashtags: string[];
    respond_to_replies: boolean;
    respond_to_every_message: boolean;
    group_memory_isolated: boolean;
  };
}

export interface AppConfig {
  server: {
    port: number;
    host: string;
    dashboard_auth_enabled: boolean;
    bind_localhost_only_in_production: boolean;
    max_request_body_size_kb: number;
  };
  whatsapp: {
    connector_type: 'baileys' | 'mock';
    session_dir: string;
    qr_timeout_seconds: number;
    max_reconnect_attempts: number;
    reconnect_base_delay_ms: number;
    print_qr_in_terminal: boolean;
    auto_reconnect: boolean;
    sync_full_history: boolean;
  };
  ai: {
    provider: string;
    model: string;
    vision_model?: string;
    base_url: string;
    request_timeout_ms: number;
    max_input_tokens: number;
    max_output_tokens: number;
    temperature: number;
    retry_attempts: number;
    retry_delay_ms: number;
  };
  safety: {
    rate_limit_per_minute_per_contact: number;
    global_rate_limit_per_minute: number;
    message_dedup_cache_size: number;
    cooldown_seconds_default: number;
    max_unanswered_streak_per_contact: number;
    redact_phone_numbers_in_logs: boolean;
    redact_message_text_in_logs: boolean;
    enable_emergency_stop: boolean;
  };
  storage: {
    history_retention_hours: number;
    max_log_entries: number;
  };
}

/**
 * Validates persona object structure and values
 */
export function validatePersonaSchema(data: any): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!data || typeof data !== 'object') {
    return { valid: false, errors: ['Persona configuration must be a valid YAML object.'] };
  }

  // Assistant section
  if (!data.assistant || typeof data.assistant !== 'object') {
    errors.push('Missing "assistant" configuration block.');
  } else {
    if (!data.assistant.name || typeof data.assistant.name !== 'string') {
      errors.push('Field "assistant.name" is required and must be a non-empty string.');
    }
    if (!data.assistant.owner_name || typeof data.assistant.owner_name !== 'string') {
      errors.push('Field "assistant.owner_name" is required and must be a non-empty string.');
    }
  }

  // Communication section
  if (!data.communication || typeof data.communication !== 'object') {
    errors.push('Missing "communication" configuration block.');
  } else {
    if (typeof data.communication.tone !== 'string') {
      errors.push('Field "communication.tone" must be a string description of tone.');
    }
    if (typeof data.communication.max_generated_length_words !== 'number' || data.communication.max_generated_length_words < 10) {
      errors.push('Field "communication.max_generated_length_words" must be a number >= 10.');
    }
  }

  // Boundaries section
  if (!data.boundaries || typeof data.boundaries !== 'object') {
    errors.push('Missing "boundaries" configuration block.');
  } else {
    if (!Array.isArray(data.boundaries.allowed)) {
      errors.push('Field "boundaries.allowed" must be a list of allowed behavior strings.');
    }
    if (!Array.isArray(data.boundaries.disallowed)) {
      errors.push('Field "boundaries.disallowed" must be a list of disallowed boundary strings.');
    } else if (data.boundaries.disallowed.length === 0) {
      errors.push('Field "boundaries.disallowed" must contain at least one explicit safety boundary.');
    }
  }

  // Sensitive topics section
  if (!data.sensitive_topics || typeof data.sensitive_topics !== 'object') {
    errors.push('Missing "sensitive_topics" configuration block.');
  } else {
    if (!Array.isArray(data.sensitive_topics.escalate_to_owner)) {
      errors.push('Field "sensitive_topics.escalate_to_owner" must be a list of sensitive escalation keywords.');
    }
    if (typeof data.sensitive_topics.escalation_reply !== 'string') {
      errors.push('Field "sensitive_topics.escalation_reply" must be a string response message.');
    }
  }

  // Automation section
  if (!data.automation || typeof data.automation !== 'object') {
    errors.push('Missing "automation" configuration block.');
  } else {
    if (typeof data.automation.enabled !== 'boolean') {
      errors.push('Field "automation.enabled" must be a boolean.');
    }
    if (typeof data.automation.cooldown_seconds_per_contact !== 'number') {
      errors.push('Field "automation.cooldown_seconds_per_contact" must be a number of seconds.');
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Validates raw YAML string for persona configuration
 */
export function validatePersonaYamlString(yamlContent: string): { valid: boolean; errors: string[]; parsed?: PersonaConfig } {
  try {
    const parsed = YAML.parse(yamlContent);
    const result = validatePersonaSchema(parsed);
    return {
      valid: result.valid,
      errors: result.errors,
      parsed: result.valid ? (parsed as PersonaConfig) : undefined,
    };
  } catch (err: any) {
    return {
      valid: false,
      errors: [`YAML Syntax Error: ${err.message}`],
    };
  }
}

/**
 * Loads and validates persona configuration from disk
 */
export function loadPersona(filePath?: string): PersonaConfig {
  const targetPath = filePath || path.resolve(process.cwd(), 'config', 'persona.yml');
  if (!fs.existsSync(targetPath)) {
    throw new Error(`Persona configuration file not found at: ${targetPath}`);
  }
  const content = fs.readFileSync(targetPath, 'utf8');
  const validation = validatePersonaYamlString(content);
  if (!validation.valid || !validation.parsed) {
    throw new Error(`Persona configuration validation failed:\n - ${validation.errors.join('\n - ')}`);
  }
  return validation.parsed;
}

/**
 * Saves persona configuration back to disk
 */
export function savePersona(newConfigOrYaml: PersonaConfig | string, filePath?: string): void {
  const targetPath = filePath || path.resolve(process.cwd(), 'config', 'persona.yml');
  const yamlContent = typeof newConfigOrYaml === 'string' ? newConfigOrYaml : YAML.stringify(newConfigOrYaml);
  const validation = validatePersonaYamlString(yamlContent);
  if (!validation.valid) {
    throw new Error(`Invalid persona YAML:\n - ${validation.errors.join('\n - ')}`);
  }
  fs.writeFileSync(targetPath, yamlContent, 'utf8');
}

/**
 * Loads app configuration from disk with defaults fallback
 */
export function loadAppConfig(filePath?: string): AppConfig {
  const targetPath = filePath || path.resolve(process.cwd(), 'config', 'app.yml');
  if (!fs.existsSync(targetPath)) {
    throw new Error(`App configuration file not found at: ${targetPath}`);
  }
  const content = fs.readFileSync(targetPath, 'utf8');
  const parsed = YAML.parse(content) as AppConfig;
  return parsed;
}

/**
 * Saves app configuration back to disk
 */
export function saveAppConfig(newConfigOrYaml: AppConfig | string, filePath?: string): void {
  const targetPath = filePath || path.resolve(process.cwd(), 'config', 'app.yml');
  const yamlContent = typeof newConfigOrYaml === 'string' ? newConfigOrYaml : YAML.stringify(newConfigOrYaml);
  fs.writeFileSync(targetPath, yamlContent, 'utf8');
}
