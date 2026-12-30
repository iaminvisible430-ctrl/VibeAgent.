import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import type { PersonaConfig } from './loader.js';

export interface UserProfile {
  id: string;
  name: string; // e.g. "Mahmud Nil", "Tasnim", "Support Tech"
  phone: string; // e.g. "8801700000000"
  agentIdentity: string; // e.g. "Mahmud's Agent", "Tasnim's Agent"
  deviceLabel: string; // e.g. "Primary Laptop", "Work Mobile", "Secondary Device"
  customPrompt: string; // Tailored system prompt / persona guidelines
  tone?: string;
  allowedInterests?: string[];
  assignedJids?: string[]; // Contacts or groups assigned to this persona/phone
  createdAt: number;
}

const PROFILES_FILE = path.resolve(process.cwd(), 'config', 'user_profiles.json');

/**
 * Manages multiple assigned users and devices with custom persona prompts and phones
 */
export class UserProfilesManager {
  private profiles = new Map<string, UserProfile>();

  constructor() {
    this.loadProfiles();
  }

  private loadProfiles(): void {
    try {
      if (fs.existsSync(PROFILES_FILE)) {
        const raw = fs.readFileSync(PROFILES_FILE, 'utf8');
        const list: UserProfile[] = JSON.parse(raw);
        for (const item of list) {
          this.profiles.set(item.id, item);
        }
      } else {
        // Initialize with default Mahmud Nil profile
        const defaultProfile: UserProfile = {
          id: 'user_mahmud_primary',
          name: 'Mahmud Nil',
          phone: '15550198834',
          agentIdentity: "Mahmud's Agent",
          deviceLabel: 'Primary Device',
          customPrompt:
            "You are Mahmud's Agent, representing Mahmud Nil's technical perspective, interests in AI and automation, and AIRCIMPco principles. Never impersonate him.",
          tone: 'friendly, analytical, professional',
          allowedInterests: ['Artificial Intelligence', 'Software Development', 'AIRCIMPco'],
          assignedJids: [],
          createdAt: Date.now(),
        };
        this.profiles.set(defaultProfile.id, defaultProfile);
        this.saveProfiles();
      }
    } catch {
      // Fallback in memory
    }
  }

  public saveProfiles(): void {
    try {
      const list = Array.from(this.profiles.values());
      const dir = path.dirname(PROFILES_FILE);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(PROFILES_FILE, JSON.stringify(list, null, 2), 'utf8');
    } catch {
      // Ignored
    }
  }

  public getAll(): UserProfile[] {
    return Array.from(this.profiles.values());
  }

  public getById(id: string): UserProfile | undefined {
    return this.profiles.get(id);
  }

  public findByPhone(phone: string): UserProfile | undefined {
    const clean = phone.replace(/\D/g, '');
    for (const p of this.profiles.values()) {
      if (p.phone.replace(/\D/g, '') === clean) {
        return p;
      }
    }
    return undefined;
  }

  public findForJid(jid: string): UserProfile | undefined {
    const cleanJid = jid.toLowerCase();
    for (const p of this.profiles.values()) {
      if (p.assignedJids && p.assignedJids.some((j) => cleanJid.includes(j.toLowerCase()))) {
        return p;
      }
    }
    return undefined;
  }

  public createOrUpdate(profile: Omit<UserProfile, 'createdAt'> & { id?: string }): UserProfile {
    const id = profile.id || `usr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
    const existing = this.profiles.get(id);
    const updated: UserProfile = {
      ...existing,
      ...profile,
      id,
      createdAt: existing?.createdAt || Date.now(),
      assignedJids: profile.assignedJids || existing?.assignedJids || [],
    };
    this.profiles.set(id, updated);
    this.saveProfiles();
    return updated;
  }

  public deleteProfile(id: string): boolean {
    if (this.profiles.size <= 1) {
      // Keep at least one profile
      return false;
    }
    const deleted = this.profiles.delete(id);
    if (deleted) {
      this.saveProfiles();
    }
    return deleted;
  }
}

export const userProfilesManager = new UserProfilesManager();
