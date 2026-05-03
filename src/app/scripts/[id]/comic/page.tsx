'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Loader2, CheckCircle2, Circle, AlertCircle, ImageIcon, Sparkles } from 'lucide-react';

interface ChapterInfo {
  chapterTitle: string | null;
  displayName: string;
  totalScenes: number;
  completedScenes: number;
  failedScenes: number;
  status: 'none' | 'generating' | 'completed' | 'partial';
}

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

export default function ComicPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params.id as string;

  const [title, setTitle] = useState('');
  const [chapters, setChapters] = useState<ChapterInfo[]>([]);
  const [panels, setPanels] = useState<ComicPanel[]>([]);
  const [loading, setLoading] = useState(true);
  const [generatingChapter, setGeneratingChapter] = useState<string | null>(null);
  const chapterRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/scripts/${projectId}/comic`);
      if (!res.ok) return;
      const data = await res.json();
      setTitle(data.title);
      setChapters(data.chapters);
      setPanels(data.panels);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const updatePanel = useCallback((sceneId: string, updates: Partial<ComicPanel>) => {
    setPanels((prev) =>
      prev.map((p) => (p.sceneId === sceneId ? { ...p, ...updates } : p))
    );
  }, []);

  const handleGenerate = useCallback(
    async (chapterTitle: string | null) => {
      if (generatingChapter !== null) return;

      setPanels((prev) =>
        prev.map((p) =>
          p.chapterTitle === chapterTitle && p.status !== 'completed'
            ? { ...p, status: 'pending' }
            : p
        )
      );

      setGeneratingChapter(chapterTitle);

      try {
        const res = await fetch(`/api/scripts/${projectId}/comic/generate-chapter`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ chapterTitle }),
        });

        if (!res.ok) {
          const err = await res.json();
          alert(err.error || '生成失败');
          setGeneratingChapter(null);
          return;
        }

        const reader = res.body?.getReader();
        if (!reader) return;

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
                const data = JSON.parse(line.slice(6));
                if (data.sceneId) {
                  updatePanel(data.sceneId, {
                    status: data.status,
                    imagePath: data.imagePath || undefined,
                    imagePrompt: data.imagePrompt || undefined,
                    caption: data.caption || undefined,
                  } as any);
                }
              } catch {
                // ignore parse errors
              }
            }
          }
        }

        await fetchData();
      } catch {
        alert('网络错误，请重试');
      } finally {
        setGeneratingChapter(null);
      }
    },
    [generatingChapter, projectId, updatePanel, fetchData]
  );

  const scrollToChapter = (chapterTitle: string | null) => {
    const key = chapterTitle || '__standalone__';
    const el = chapterRefs.current.get(key);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Sticky header with nav + chapter tabs */}
      <div className="sticky top-0 z-50 bg-white border-b shadow-sm">
        <div className="max-w-4xl mx-auto px-4 py-3 flex items-center gap-3">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => router.push(`/scripts/${projectId}`)}
          >
            <ArrowLeft className="h-4 w-4 mr-1" />
            返回
          </Button>
          <h1 className="text-base font-medium truncate">{title} · AI漫画</h1>
        </div>

        <div className="max-w-4xl mx-auto px-4 pb-3">
          <div className="flex gap-2 overflow-x-auto scrollbar-hide">
            {chapters.map((ch) => (
              <button
                key={ch.chapterTitle || '__standalone__'}
                onClick={() => scrollToChapter(ch.chapterTitle)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm whitespace-nowrap transition-colors ${
                  generatingChapter === ch.chapterTitle
                    ? 'bg-blue-100 text-blue-700 ring-2 ring-blue-300'
                    : ch.status === 'completed'
                      ? 'bg-green-100 text-green-700'
                      : ch.status === 'generating'
                        ? 'bg-yellow-100 text-yellow-700'
                        : ch.status === 'partial'
                          ? 'bg-orange-100 text-orange-700'
                          : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                }`}
              >
                {ch.status === 'completed' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" />
                ) : generatingChapter === ch.chapterTitle ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : ch.status === 'partial' ? (
                  <AlertCircle className="h-3.5 w-3.5" />
                ) : (
                  <Circle className="h-3.5 w-3.5" />
                )}
                {ch.displayName}
                <span className="text-xs opacity-70">
                  {ch.completedScenes}/{ch.totalScenes}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Long scrollable comic content */}
      <div className="max-w-2xl mx-auto px-4 py-6 space-y-8">
        {chapters.map((ch) => {
          const chapterKey = ch.chapterTitle || '__standalone__';
          const chapterPanels = panels.filter(
            (p) => p.chapterTitle === ch.chapterTitle
          );
          const isGenerating = generatingChapter === ch.chapterTitle;

          return (
            <div
              key={chapterKey}
              ref={(el) => {
                if (el) chapterRefs.current.set(chapterKey, el);
              }}
            >
              {/* Chapter divider */}
              <div className="flex items-center gap-3 mb-4 pt-4">
                <div className="h-px flex-1 bg-gray-200" />
                <h2 className="text-sm font-medium text-gray-500">
                  {ch.displayName}
                </h2>
                <div className="h-px flex-1 bg-gray-200" />
              </div>

              {/* Not generated: show generate button */}
              {ch.status === 'none' && !isGenerating && (
                <div className="flex flex-col items-center justify-center py-16 bg-white rounded-xl border border-dashed border-gray-300">
                  <ImageIcon className="h-12 w-12 text-gray-300 mb-4" />
                  <p className="text-gray-400 mb-4">
                    该章节尚未生成漫画（{ch.totalScenes} 个场景）
                  </p>
                  <Button
                    onClick={() => handleGenerate(ch.chapterTitle)}
                    disabled={generatingChapter !== null}
                  >
                    <Sparkles className="h-4 w-4 mr-2" />
                    生成本章漫画
                  </Button>
                </div>
              )}

              {/* Has content or generating: show scene cards */}
              {(ch.status !== 'none' || isGenerating) && (
                <div className="space-y-4">
                  {chapterPanels.map((panel) => (
                    <div key={panel.sceneId} className="bg-white rounded-xl overflow-hidden shadow-sm border">
                      <div className="px-4 pt-3 pb-1">
                        <span className="text-xs text-gray-400">
                          场景 {panel.sceneNumber} · {panel.title}
                        </span>
                      </div>

                      {panel.status === 'completed' && panel.imagePath ? (
                        <div className="px-3 pb-1">
                          <img
                            src={panel.imagePath}
                            alt={panel.title}
                            className="w-full rounded-lg"
                            loading="lazy"
                          />
                        </div>
                      ) : panel.status === 'prompting' ? (
                        <div className="px-3 py-12 flex flex-col items-center text-gray-400">
                          <Loader2 className="h-6 w-6 animate-spin mb-2" />
                          <span className="text-sm">正在生成提示词...</span>
                        </div>
                      ) : panel.status === 'generating' ? (
                        <div className="px-3 py-12 flex flex-col items-center text-gray-400">
                          <Loader2 className="h-6 w-6 animate-spin mb-2" />
                          <span className="text-sm">正在绘制漫画...</span>
                        </div>
                      ) : panel.status === 'failed' ? (
                        <div className="px-3 py-8 flex flex-col items-center text-red-400">
                          <AlertCircle className="h-6 w-6 mb-2" />
                          <span className="text-sm">生成失败</span>
                        </div>
                      ) : (
                        <div className="px-3 py-8 flex flex-col items-center text-gray-300">
                          <Circle className="h-6 w-6 mb-2" />
                          <span className="text-sm">等待生成</span>
                        </div>
                      )}

                      {panel.caption && (
                        <div className="px-4 py-3 border-t bg-gray-50">
                          <p className="text-sm text-gray-600">
                            {panel.caption}
                          </p>
                        </div>
                      )}
                    </div>
                  ))}

                  {isGenerating && (
                    <div className="text-center py-3">
                      <span className="text-sm text-blue-500">
                        正在生成中...
                      </span>
                    </div>
                  )}

                  {(ch.status === 'completed' || ch.status === 'partial') && !isGenerating && (
                    <div className="text-center py-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleGenerate(ch.chapterTitle)}
                        disabled={generatingChapter !== null}
                      >
                        <Sparkles className="h-3.5 w-3.5 mr-1.5" />
                        {ch.status === 'completed' ? '重新生成' : '继续生成'}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}

        <div className="h-20" />
      </div>
    </div>
  );
}
