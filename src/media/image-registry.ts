import fs from 'node:fs';
import path from 'node:path';

export interface IdentityImageMetadataRecord {
  filename: string;
  accountId?: string;
  personName?: string;
  personPhone?: string;
  targetJid?: string;
  caption?: string;
  uploadedAt?: number;
  isBuiltIn?: boolean;
}

export interface IdentityImageInfo {
  filename: string;
  relativePath: string;
  absolutePath: string;
  sizeBytes: number;
  mimeType: string;
  accountId?: string;
  personName: string;
  personPhone?: string;
  targetJid?: string;
  caption?: string;
  uploadedAt: number;
  isBuiltIn: boolean;
}

const BUILTIN_FILENAMES = new Set(['image-01.jpg', 'image-02.jpg', 'image-03.jpg']);

/**
 * Detects real image MIME type from file magic bytes rather than trusting extension alone.
 * (Handles PNG/WebP files saved with a .jpg extension.)
 */
export function detectImageMimeType(buf: Buffer, fallbackPath?: string): string {
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  if (buf.length >= 6 && buf.subarray(0, 3).toString('ascii') === 'GIF') {
    return 'image/gif';
  }

  const ext = fallbackPath ? path.extname(fallbackPath).toLowerCase() : '';
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.gif') return 'image/gif';
  return 'image/jpeg';
}

function hasMagicImageBytes(buf: Buffer): boolean {
  if (buf.length < 4) return false;
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return true; // PNG
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return true; // JPEG
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return true; // WEBP
  }
  if (buf.length >= 6 && buf.subarray(0, 3).toString('ascii') === 'GIF') {
    return true; // GIF
  }
  return false;
}

function mimeToExt(mime: string): string {
  if (mime === 'image/png') return '.png';
  if (mime === 'image/webp') return '.webp';
  if (mime === 'image/gif') return '.gif';
  return '.jpg';
}

export class IdentityImageRegistry {
  private baseDir: string;
  private metaFilePath: string;
  private lastSelectedImage: string | null = null;
  private supportedExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
  private metadata = new Map<string, IdentityImageMetadataRecord>();

  constructor(customDir?: string) {
    this.baseDir = customDir
      ? path.resolve(process.cwd(), customDir)
      : path.resolve(process.cwd(), 'assets', 'agent', 'identity-images');
    this.metaFilePath = customDir
      ? path.join(this.baseDir, 'identity_images_meta.json')
      : path.resolve(process.cwd(), 'data', 'identity_images_meta.json');
    this.loadMetadata();
  }

  private loadMetadata(): void {
    try {
      if (!fs.existsSync(this.metaFilePath)) return;
      const raw = fs.readFileSync(this.metaFilePath, 'utf8');
      if (!raw.trim()) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const rec of parsed) {
          if (rec && typeof rec.filename === 'string') {
            this.metadata.set(rec.filename, rec);
          }
        }
      }
    } catch {
      // Non-fatal fallback
    }
  }

  private saveMetadata(): void {
    try {
      const dir = path.dirname(this.metaFilePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const list = Array.from(this.metadata.values());
      fs.writeFileSync(this.metaFilePath, JSON.stringify(list, null, 2), 'utf8');
    } catch {
      // Ignore read-only fs errors
    }
  }

  private detectFileMime(absPath: string): string {
    try {
      const fd = fs.openSync(absPath, 'r');
      const header = Buffer.alloc(16);
      const bytesRead = fs.readSync(fd, header, 0, 16, 0);
      fs.closeSync(fd);
      return detectImageMimeType(header.subarray(0, bytesRead), absPath);
    } catch {
      return 'image/jpeg';
    }
  }

  /**
   * Dynamically discovers all valid image files in the directory along with per-person assignments.
   */
  public getAvailableImages(): IdentityImageInfo[] {
    if (!fs.existsSync(this.baseDir)) {
      return [];
    }

    try {
      const files = fs.readdirSync(this.baseDir);
      const images: IdentityImageInfo[] = [];

      for (const file of files) {
        const ext = path.extname(file).toLowerCase();
        if (this.supportedExtensions.has(ext)) {
          const absPath = path.join(this.baseDir, file);
          try {
            const stat = fs.statSync(absPath);
            if (stat.isFile() && stat.size > 0) {
              const meta = this.metadata.get(file);
              const isBuiltIn = meta?.isBuiltIn ?? (BUILTIN_FILENAMES.has(file) && !meta?.accountId && !meta?.personName);
              images.push({
                filename: file,
                relativePath: path.join('assets', 'agent', 'identity-images', file),
                absolutePath: absPath,
                sizeBytes: stat.size,
                mimeType: this.detectFileMime(absPath),
                accountId: meta?.accountId,
                personName: meta?.personName || (isBuiltIn ? 'Mahmud Nil (Default Sample)' : 'Shared Person'),
                personPhone: meta?.personPhone,
                targetJid: meta?.targetJid,
                caption: meta?.caption,
                uploadedAt: meta?.uploadedAt || stat.mtimeMs || Date.now(),
                isBuiltIn,
              });
            }
          } catch {
            // Ignore unreadable file
          }
        }
      }

      return images.sort((a, b) => {
        if (a.isBuiltIn !== b.isBuiltIn) return a.isBuiltIn ? 1 : -1;
        return a.filename.localeCompare(b.filename);
      });
    } catch {
      return [];
    }
  }

  /**
   * Lists images scoped for a given account / person without forcing hardcoded default owner samples onto unrelated users.
   */
  public getImagesForAccount(opts?: {
    accountId?: string;
    ownerName?: string;
    includeBuiltIn?: boolean;
  }): IdentityImageInfo[] {
    const all = this.getAvailableImages();
    if (!opts?.accountId && !opts?.ownerName) {
      return all;
    }

    const ownerLower = (opts.ownerName || '').trim().toLowerCase();
    const isMahmudOwner = ownerLower.includes('mahmud');

    return all.filter((img) => {
      if (img.isBuiltIn) {
        return Boolean(opts.includeBuiltIn || isMahmudOwner);
      }
      if (opts.accountId && img.accountId) {
        return img.accountId === opts.accountId;
      }
      return true;
    });
  }

  /**
   * Adds a user-uploaded image assigned to a specific person, contact/group JID, or account.
   */
  public addUploadedImage(input: {
    dataUrl: string;
    originalFilename?: string;
    accountId?: string;
    personName: string;
    personPhone?: string;
    targetJid?: string;
    caption?: string;
  }): IdentityImageInfo {
    const raw = (input.dataUrl || '').trim();
    const base64Match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/.exec(raw);
    const base64Payload = base64Match ? base64Match[2] : raw;
    if (!base64Payload) {
      throw new Error('Image data is required.');
    }

    const buf = Buffer.from(base64Payload.replace(/\s+/g, ''), 'base64');
    if (!buf || buf.length === 0) {
      throw new Error('Decoded image buffer is empty.');
    }
    if (buf.length > 5 * 1024 * 1024) {
      throw new Error('Image exceeds the 5 MB upload limit.');
    }
    if (!hasMagicImageBytes(buf)) {
      throw new Error('Unsupported or invalid image file. Use PNG, JPEG, WEBP, or GIF.');
    }

    const mime = detectImageMimeType(buf, input.originalFilename);
    const ext = mimeToExt(mime);
    const slug = (input.personName || 'person')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 28) || 'person';
    const filename = `img_${slug}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${ext}`;

    if (!fs.existsSync(this.baseDir)) {
      fs.mkdirSync(this.baseDir, { recursive: true });
    }
    const absPath = path.resolve(this.baseDir, filename);
    if (!absPath.startsWith(this.baseDir + path.sep)) {
      throw new Error('Invalid destination filename.');
    }
    fs.writeFileSync(absPath, buf);

    const record: IdentityImageMetadataRecord = {
      filename,
      accountId: input.accountId?.trim() || undefined,
      personName: (input.personName || 'Shared Person').trim().slice(0, 80),
      personPhone: input.personPhone?.trim().slice(0, 40) || undefined,
      targetJid: input.targetJid?.trim().slice(0, 128) || undefined,
      caption: input.caption?.trim().slice(0, 200) || undefined,
      uploadedAt: Date.now(),
      isBuiltIn: false,
    };
    this.metadata.set(filename, record);
    this.saveMetadata();

    return {
      filename,
      relativePath: path.join('assets', 'agent', 'identity-images', filename),
      absolutePath: absPath,
      sizeBytes: buf.length,
      mimeType: mime,
      accountId: record.accountId,
      personName: record.personName || 'Shared Person',
      personPhone: record.personPhone,
      targetJid: record.targetJid,
      caption: record.caption,
      uploadedAt: record.uploadedAt || Date.now(),
      isBuiltIn: false,
    };
  }

  public updateImageAssignment(
    filename: string,
    patch: {
      personName?: string;
      personPhone?: string;
      targetJid?: string;
      caption?: string;
      accountId?: string;
    }
  ): IdentityImageInfo | null {
    const file = this.getImageFile(filename);
    if (!file) return null;
    const existing = this.metadata.get(filename) || { filename, isBuiltIn: BUILTIN_FILENAMES.has(filename) };
    const updated: IdentityImageMetadataRecord = {
      ...existing,
      filename,
      personName:
        patch.personName !== undefined
          ? patch.personName.trim().slice(0, 80) || existing.personName || 'Shared Person'
          : existing.personName,
      personPhone:
        patch.personPhone !== undefined ? patch.personPhone.trim().slice(0, 40) || undefined : existing.personPhone,
      targetJid:
        patch.targetJid !== undefined ? patch.targetJid.trim().slice(0, 128) || undefined : existing.targetJid,
      caption:
        patch.caption !== undefined ? patch.caption.trim().slice(0, 200) || undefined : existing.caption,
      accountId:
        patch.accountId !== undefined ? patch.accountId.trim() || undefined : existing.accountId,
      uploadedAt: existing.uploadedAt || Date.now(),
      isBuiltIn: false,
    };
    this.metadata.set(filename, updated);
    this.saveMetadata();
    return this.getAvailableImages().find((i) => i.filename === filename) || null;
  }

  public removeUploadedImage(filename: string): boolean {
    const safeName = path.basename(filename);
    if (!safeName || safeName !== filename) return false;
    if (BUILTIN_FILENAMES.has(safeName) && !this.metadata.has(safeName)) {
      return false;
    }

    const absPath = path.resolve(this.baseDir, safeName);
    if (!absPath.startsWith(this.baseDir + path.sep)) return false;

    let existed = false;
    if (fs.existsSync(absPath) && !BUILTIN_FILENAMES.has(safeName)) {
      fs.unlinkSync(absPath);
      existed = true;
    }
    if (this.metadata.delete(safeName)) {
      this.saveMetadata();
      existed = true;
    }
    return existed;
  }

  public getImageCount(): number {
    return this.getAvailableImages().length;
  }

  /**
   * Resolves a safe image entry inside baseDir (prevents path traversal)
   */
  public getImageFile(filename: string): { absolutePath: string; mimeType: string; sizeBytes: number } | null {
    const safeName = path.basename(filename);
    if (!safeName || safeName !== filename) return null;
    const ext = path.extname(safeName).toLowerCase();
    if (!this.supportedExtensions.has(ext)) return null;

    const absPath = path.resolve(this.baseDir, safeName);
    if (!absPath.startsWith(this.baseDir + path.sep) || !fs.existsSync(absPath)) {
      return null;
    }

    try {
      const stat = fs.statSync(absPath);
      if (!stat.isFile() || stat.size === 0) return null;
      return {
        absolutePath: absPath,
        mimeType: this.detectFileMime(absPath),
        sizeBytes: stat.size,
      };
    } catch {
      return null;
    }
  }

  private pickFromPool(pool: IdentityImageInfo[]): IdentityImageInfo | null {
    if (pool.length === 0) return null;
    if (pool.length === 1) {
      this.lastSelectedImage = pool[0].filename;
      return pool[0];
    }
    const nonRepeat = pool.filter((img) => img.filename !== this.lastSelectedImage);
    const chosen = nonRepeat[Math.floor(Math.random() * nonRepeat.length)] || pool[0];
    this.lastSelectedImage = chosen.filename;
    return chosen;
  }

  /**
   * Randomly selects an image avoiding consecutive duplicate if multiple exist.
   */
  public selectRandomImage(): IdentityImageInfo | null {
    return this.pickFromPool(this.getAvailableImages());
  }

  /**
   * Selects the best matching image for a person/recipient or active account without leaking hardcoded images across users.
   */
  public selectImageForPerson(opts: {
    accountId?: string;
    targetJid?: string;
    senderPhone?: string;
    personName?: string;
    ownerName?: string;
  }): IdentityImageInfo | null {
    const scoped = this.getImagesForAccount({
      accountId: opts.accountId,
      ownerName: opts.ownerName,
    });
    if (scoped.length === 0) return null;

    const cleanPhone = (opts.senderPhone || '').replace(/\D/g, '');
    const cleanPerson = (opts.personName || '').trim().toLowerCase();

    // 1. Exact recipient match (targetJid, phone, or recipient name)
    const recipientPool = scoped.filter((img) => {
      if (opts.targetJid && img.targetJid && img.targetJid.toLowerCase() === opts.targetJid.toLowerCase()) {
        return true;
      }
      if (cleanPhone && img.personPhone && img.personPhone.replace(/\D/g, '') === cleanPhone) {
        return true;
      }
      if (cleanPerson && !img.isBuiltIn && img.personName.toLowerCase() === cleanPerson) {
        return true;
      }
      return false;
    });
    if (recipientPool.length > 0) {
      return this.pickFromPool(recipientPool);
    }

    // 2. General / owner pool for this account (images not pinned to a different recipient)
    const ownerPool = scoped.filter(
      (img) => !img.targetJid && !img.personPhone && (!img.isBuiltIn || (opts.ownerName || '').toLowerCase().includes('mahmud'))
    );
    if (ownerPool.length > 0) {
      return this.pickFromPool(ownerPool);
    }

    return null;
  }

  /**
   * Returns base64 data URL with accurate magic-byte MIME type
   */
  public getImageDataUrl(filename: string): string | null {
    const file = this.getImageFile(filename);
    if (!file) return null;

    try {
      const buf = fs.readFileSync(file.absolutePath);
      const mime = detectImageMimeType(buf, file.absolutePath);
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch {
      return null;
    }
  }

  public getLastSelected(): string | null {
    return this.lastSelectedImage;
  }
}

export const imageRegistry = new IdentityImageRegistry();
