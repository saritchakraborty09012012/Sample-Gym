import { describe, expect, it } from 'vitest';
import { MAX_UPLOAD_BYTES, UPLOAD_BUCKET, sniffImage, uploadSizeProblem } from '@/lib/image-bytes';

const bytes = (...parts: number[]) => new Uint8Array(parts);

describe('sniffImage (magic bytes)', () => {
  it('detects JPEG', () => {
    expect(sniffImage(bytes(0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10))).toEqual({ mime: 'image/jpeg', ext: 'jpg' });
  });

  it('detects PNG', () => {
    expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00))).toEqual({ mime: 'image/png', ext: 'png' });
  });

  it('detects GIF87a and GIF89a', () => {
    expect(sniffImage(bytes(0x47, 0x49, 0x46, 0x38, 0x37, 0x61))).toEqual({ mime: 'image/gif', ext: 'gif' });
    expect(sniffImage(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61))).toEqual({ mime: 'image/gif', ext: 'gif' });
  });

  it('detects WebP (RIFF....WEBP)', () => {
    expect(sniffImage(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))).toEqual({ mime: 'image/webp', ext: 'webp' });
  });

  it('rejects SVG, HTML, PDF, plain text and truncated headers', () => {
    const text = (s: string) => new Uint8Array([...s].map((c) => c.charCodeAt(0)));
    expect(sniffImage(text('<svg xmlns="http://www.w3.org/2000/svg"></svg>'))).toBeNull();
    expect(sniffImage(text('<html><script>alert(1)</script></html>'))).toBeNull();
    expect(sniffImage(text('%PDF-1.7'))).toBeNull();
    expect(sniffImage(text('hello world'))).toBeNull();
    expect(sniffImage(new Uint8Array())).toBeNull();
    expect(sniffImage(bytes(0xff, 0xd8))).toBeNull();
    expect(sniffImage(bytes(0x89, 0x50, 0x4e, 0x47))).toBeNull();
    expect(sniffImage(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42))).toBeNull();
  });
});

describe('uploadSizeProblem', () => {
  it('uses the 5 MB limit and the shared site-media bucket', () => {
    expect(UPLOAD_BUCKET).toBe('site-media');
    expect(MAX_UPLOAD_BYTES).toBe(5 * 1024 * 1024);
    expect(uploadSizeProblem(0)).toMatch(/empty/i);
    expect(uploadSizeProblem(-1)).toMatch(/empty/i);
    expect(uploadSizeProblem(1)).toBeNull();
    expect(uploadSizeProblem(MAX_UPLOAD_BYTES)).toBeNull();
    expect(uploadSizeProblem(MAX_UPLOAD_BYTES + 1)).toMatch(/5 MB/);
  });
});
