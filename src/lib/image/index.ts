/**
 * 图片生成工具
 *
 * 统一入口，以后新增生图引擎只需在此扩展。
 *
 * 用法:
 *   import { generateImage, batchGenerateImages } from '@/lib/image';
 *
 *   // 单张生成
 *   const result = await generateImage('一只可爱的猫咪');
 *   console.log(result.images); // ['https://...']
 *
 *   // 指定尺寸和质量
 *   const result = await generateImage('赛博朋克城市', {
 *     width: 768, height: 480, quality: 1,
 *   });
 *
 *   // 批量生成
 *   const results = await batchGenerateImages(['猫咪', '狗狗', '兔子']);
 */

import { baiduImageGenerator } from './baidu-image-generator';
import type { ImageGenerateOptions, ImageGenerateResult } from './types';

export { baiduImageGenerator, BaiduImageGenerator } from './baidu-image-generator';
export { BAIDU_IMAGE_PRESETS } from './types';
export type { ImageGenerateOptions, ImageGenerateResult } from './types';

export type ImageEngine = 'baidu';

/**
 * 生成图片（默认使用百度引擎）
 */
export async function generateImage(
  query: string,
  options?: ImageGenerateOptions,
  engine: ImageEngine = 'baidu'
): Promise<ImageGenerateResult> {
  switch (engine) {
    case 'baidu':
      return baiduImageGenerator.generate(query, options);
    default:
      return {
        success: false,
        images: [],
        query,
        timestamp: Date.now(),
        duration: 0,
        error: `不支持的引擎: ${engine}`,
      };
  }
}

/**
 * 批量生成图片
 */
export async function batchGenerateImages(
  queries: string[],
  options?: ImageGenerateOptions,
  engine: ImageEngine = 'baidu'
): Promise<ImageGenerateResult[]> {
  switch (engine) {
    case 'baidu':
      return baiduImageGenerator.batchGenerate(queries, options);
    default:
      return queries.map((query) => ({
        success: false,
        images: [],
        query,
        timestamp: Date.now(),
        duration: 0,
        error: `不支持的引擎: ${engine}`,
      }));
  }
}
