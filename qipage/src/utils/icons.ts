import { decodeIcon } from './icon-discovery';

/** Use the same bounded decoder for official icons and local uploads. */
export async function processIconFile(file: File): Promise<string> {
  if (file.size > 2 * 1024 * 1024) throw new Error('图标文件大小不能超过 2MB');
  if (!['image/png', 'image/jpeg', 'image/svg+xml', 'image/webp'].includes(file.type)) {
    throw new Error('仅支持 PNG、JPG、SVG 或 WebP 图标');
  }
  const result = await decodeIcon(file, AbortSignal.timeout(6000));
  return result.dataUrl;
}
