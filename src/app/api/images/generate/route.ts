import { NextRequest, NextResponse } from 'next/server';
import { generateImage } from '@/lib/image';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { query, width, height, quality } = body;

    if (!query?.trim()) {
      return NextResponse.json({ error: 'query 不能为空' }, { status: 400 });
    }

    const result = await generateImage(query, {
      width: width ?? 512,
      height: height ?? 512,
      quality: quality ?? 0,
    });

    if (!result.success) {
      return NextResponse.json({ error: result.error }, { status: 500 });
    }

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '生成失败' },
      { status: 500 }
    );
  }
}
