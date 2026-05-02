import { NextRequest, NextResponse } from 'next/server';
import { batchGenerateImages } from '@/lib/image';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { queries, width, height, quality } = body;

    if (!Array.isArray(queries) || queries.length === 0) {
      return NextResponse.json({ error: 'queries 必须是非空数组' }, { status: 400 });
    }

    if (queries.length > 10) {
      return NextResponse.json({ error: '单次最多10个查询' }, { status: 400 });
    }

    const results = await batchGenerateImages(queries, {
      width: width ?? 512,
      height: height ?? 512,
      quality: quality ?? 0,
    });

    const successCount = results.filter((r) => r.success).length;

    return NextResponse.json({
      success: successCount > 0,
      results,
      total: results.length,
      successCount,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '批量生成失败' },
      { status: 500 }
    );
  }
}
