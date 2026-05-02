/**
 * 百度AIGC图片生成 - 类型定义
 */

export interface BaiduImageGenerateParams {
  query: string;
  querycate?: string;
  width?: number;
  height?: number;
  quality?: number;
  modelId?: number;
}

export interface ImageGenerateOptions {
  width?: number;
  height?: number;
  quality?: number;
  prompt?: string;
}

export interface ImageGenerateResult {
  success: boolean;
  images: string[];
  query: string;
  timestamp: number;
  duration: number;
  error?: string;
}

export interface BaiduTaskResponse {
  status: number;
  taskid: number;
  token: string;
  timestamp: number;
  msg?: string;
}

export interface BaiduQueryResponse {
  isGenerate: boolean;
  picArr: Array<{
    src: string;
    width?: number;
    height?: number;
  }>;
  taskid?: number;
  status?: number;
}

export const BAIDU_IMAGE_PRESETS = {
  aspectRatios: [
    { label: '1:1 (512×512)', width: 512, height: 512 },
    { label: '16:9 (768×480)', width: 768, height: 480 },
    { label: '4:3 (640×480)', width: 640, height: 480 },
    { label: '3:4 (480×640)', width: 480, height: 640 },
    { label: '9:16 (480×768)', width: 480, height: 768 },
  ],
  qualities: [
    { value: 0, label: '标准质量（快速）' },
    { value: 1, label: '高质量（较慢）' },
  ],
  supportedWidths: [480, 512, 768, 1024],
  supportedHeights: [480, 512, 640, 768, 1024],
} as const;
