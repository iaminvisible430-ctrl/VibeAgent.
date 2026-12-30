import fs from 'node:fs';
import path from 'node:path';

export interface IdentityImageInfo {
  filename: string;
  relativePath: string;
  absolutePath: string;
  sizeBytes: number;
  mimeType: string;
}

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

export class IdentityImageRegistry {
  private baseDir: string;
  private lastSelectedImage: string | null = null;
  private supportedExtensions = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);

  constructor(customDir?: string) {
    this.baseDir = customDir
      ? path.resolve(process.cwd(), customDir)
      : path.resolve(process.cwd(), 'assets', 'agent', 'identity-images');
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
   * Dynamically discovers all valid image files in the directory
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
              images.push({
                filename: file,
                relativePath: path.join('assets', 'agent', 'identity-images', file),
                absolutePath: absPath,
                sizeBytes: stat.size,
                mimeType: this.detectFileMime(absPath),
              });
            }
          } catch {
            // Ignore unreadable file
          }
        }
      }

      // Sort stably by filename
      return images.sort((a, b) => a.filename.localeCompare(b.filename));
    } catch {
      return [];
    }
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

  /**
   * Randomly selects an image avoiding consecutive duplicate if multiple exist
   */
  public selectRandomImage(): IdentityImageInfo | null {
    const images = this.getAvailableImages();
    if (images.length === 0) return null;
    if (images.length === 1) {
      this.lastSelectedImage = images[0].filename;
      return images[0];
    }

    // Filter out the last selected image to avoid consecutive duplicate
    const pool = images.filter((img) => img.filename !== this.lastSelectedImage);
    const chosen = pool[Math.floor(Math.random() * pool.length)] || images[0];
    this.lastSelectedImage = chosen.filename;
    return chosen;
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
