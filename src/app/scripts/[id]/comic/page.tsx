'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ComicReader } from '@/components/comic-reader';
import { Button } from '@/components/ui/button';
import { ArrowLeft } from 'lucide-react';

interface ComicPanel {
  sceneId: string;
  sceneNumber: number;
  title: string;
  chapterTitle: string | null;
  imagePath: string | null;
  imagePrompt: string | null;
  caption: string | null;
  status: string;
}

interface ComicData {
  projectId: string;
  title: string;
  comicStatus: string;
  totalScenes: number;
  completedScenes: number;
  panels: ComicPanel[];
}

export default function ComicPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params.id as string;

  const [data, setData] = useState<ComicData | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generatingSceneNumber, setGeneratingSceneNumber] = useState<number | undefined>();

  const fetchComicData = useCallback(async () => {
    const res = await fetch(`/api/scripts/${projectId}/comic`);
    if (res.ok) {
      const json = await res.json();
      setData(json);
      if (json.comicStatus !== 'generating') {
        setGenerating(false);
      }
    }
    setLoading(false);
  }, [projectId]);

  useEffect(() => {
    fetchComicData();
  }, [fetchComicData]);

  const handleGenerate = async () => {
    setGenerating(true);
    setData((prev) => prev ? { ...prev, comicStatus: 'generating' } : prev);

    const res = await fetch(`/api/scripts/${projectId}/comic/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ width: 768, height: 480 }),
    });

    if (!res.ok || !res.body) {
      setGenerating(false);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const event = JSON.parse(line.slice(6));

            if (event.sceneNumber) {
              setGeneratingSceneNumber(event.sceneNumber);
            }

            setData((prev) => {
              if (!prev) return prev;
              const panels = prev.panels.map((p) =>
                p.sceneId === event.sceneId
                  ? {
                      ...p,
                      status: event.status || p.status,
                      imagePath: event.imagePath || p.imagePath,
                      imagePrompt: event.imagePrompt || p.imagePrompt,
                      caption: event.caption || p.caption,
                    }
                  : p
              );
              return {
                ...prev,
                panels,
                completedScenes: panels.filter((p) => p.status === 'completed').length,
              };
            });
          } catch {
            // ignore parse errors
          }
        }
      }
    }

    setGenerating(false);
    setGeneratingSceneNumber(undefined);
    fetchComicData();
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <p className="text-muted-foreground">加载中...</p>
      </div>
    );
  }

  const hasImages = data?.panels.some((p) => p.status === 'completed');

  return (
    <div className="min-h-screen">
      {!hasImages && !generating ? (
        <div className="min-h-screen flex flex-col items-center justify-center gap-4">
          <h2 className="text-2xl font-bold">{data?.title}</h2>
          <p className="text-muted-foreground">
            已有 {data?.totalScenes} 个场景可以生成漫画
          </p>
          <Button
            size="lg"
            onClick={handleGenerate}
            disabled={!data || data.totalScenes === 0}
          >
            开始生成漫画
          </Button>
          <Button variant="ghost" onClick={() => router.push(`/scripts/${projectId}`)}>
            <ArrowLeft className="h-4 w-4 mr-2" />
            返回项目
          </Button>
        </div>
      ) : (
        <ComicReader
          panels={data?.panels || []}
          title={data?.title || ''}
          generating={generating}
          generatingSceneNumber={generatingSceneNumber}
        />
      )}
    </div>
  );
}
