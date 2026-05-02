/**
 * 百度AIGC图片生成器
 *
 * 免费无需API Key，通过百度图片AIGC接口生成图片。
 * 流程：提交任务 → 轮询等待 → 返回图片URL数组
 *
 * 用法:
 *   import { baiduImageGenerator } from '@/lib/image';
 *   const urls = await baiduImageGenerator.generate('一只可爱的猫咪');
 */

import axios, { AxiosInstance } from 'axios';
import FormData from 'form-data';
import type {
  BaiduImageGenerateParams,
  BaiduTaskResponse,
  BaiduQueryResponse,
  ImageGenerateOptions,
  ImageGenerateResult,
} from './types';

export class BaiduImageGenerator {
  private static instance: BaiduImageGenerator;
  private client: AxiosInstance;

  private readonly GENERATE_URL = 'https://image.baidu.com/aigc/generate';
  private readonly QUERY_URL = 'https://image.baidu.com/aigc/query';

  private readonly DEFAULTS = {
    querycate: '8',
    width: 512,
    height: 512,
    quality: 0,
    modelId: 0,
  };

  private readonly POLL = {
    maxRetries: 30,
    interval: 2000,
    initialDelay: 3000,
  };

  private constructor() {
    this.client = axios.create({
      timeout: 30000,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
    });
  }

  static getInstance(): BaiduImageGenerator {
    if (!BaiduImageGenerator.instance) {
      BaiduImageGenerator.instance = new BaiduImageGenerator();
    }
    return BaiduImageGenerator.instance;
  }

  /**
   * 生成图片
   * @param query 提示词（支持中英文）
   * @param options 可选参数（宽高、质量等）
   * @returns 图片URL数组
   */
  async generate(query: string, options?: ImageGenerateOptions): Promise<ImageGenerateResult> {
    const start = Date.now();

    try {
      if (!query?.trim()) throw new Error('query 不能为空');

      const params = this.buildParams(query, options);

      // Step 1: 提交任务
      const task = await this.submitTask(params);
      if (task.status !== 0 || !task.taskid) {
        throw new Error(`任务提交失败: ${task.msg || '未知错误'} (status: ${task.status})`);
      }

      // Step 2: 等待初始延迟后轮询
      await this.sleep(this.POLL.initialDelay);
      const result = await this.poll(task.taskid, task.token, task.timestamp);

      if (!result?.picArr?.length) {
        throw new Error('未获取到生成的图片');
      }

      const images = result.picArr.map((p) => p.src);
      const duration = Date.now() - start;

      return { success: true, images, query, timestamp: Date.now(), duration };
    } catch (err) {
      return {
        success: false,
        images: [],
        query,
        timestamp: Date.now(),
        duration: Date.now() - start,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }

  /**
   * 批量生成（串行，避免被限流）
   */
  async batchGenerate(
    queries: string[],
    options?: ImageGenerateOptions
  ): Promise<ImageGenerateResult[]> {
    const results: ImageGenerateResult[] = [];
    for (const query of queries) {
      results.push(await this.generate(query, options));
    }
    return results;
  }

  private buildParams(query: string, options?: ImageGenerateOptions): BaiduImageGenerateParams {
    return {
      query,
      querycate: this.DEFAULTS.querycate,
      width: options?.width ?? this.DEFAULTS.width,
      height: options?.height ?? this.DEFAULTS.height,
      quality: options?.quality ?? this.DEFAULTS.quality,
      modelId: this.DEFAULTS.modelId,
    };
  }

  private async submitTask(params: BaiduImageGenerateParams): Promise<BaiduTaskResponse> {
    const form = new FormData();
    form.append('query', params.query);
    form.append('querycate', params.querycate!);
    form.append('width', String(params.width));
    form.append('height', String(params.height));
    form.append('modelParameter[quality]', String(params.quality));
    form.append('modelParameter[id]', String(params.modelId));

    const resp = await this.client.post<BaiduTaskResponse>(this.GENERATE_URL, form, {
      headers: form.getHeaders(),
    });
    return resp.data;
  }

  private async poll(
    taskid: number,
    token: string,
    timestamp: number
  ): Promise<BaiduQueryResponse | null> {
    let retries = 0;
    while (retries < this.POLL.maxRetries) {
      try {
        const url = `${this.QUERY_URL}?taskid=${taskid}&token=${token}&timestamp=${timestamp}`;
        const resp = await this.client.get<BaiduQueryResponse>(url);
        if (resp.data.isGenerate) return resp.data;
      } catch {
        // 轮询中偶发错误，继续重试
      }
      await this.sleep(this.POLL.interval);
      retries++;
    }
    throw new Error(`图片生成超时（超过 ${this.POLL.maxRetries} 次轮询）`);
  }

  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }
}

export const baiduImageGenerator = BaiduImageGenerator.getInstance();
