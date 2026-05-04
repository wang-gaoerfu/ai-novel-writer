'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import {
  ArrowLeft,
  Loader2,
  CheckCircle2,
  Circle,
  AlertCircle,
  ImageIcon,
  Sparkles,
  RefreshCw,
  ChevronRight,
  ChevronDown,
  Film,
  Clock,
  ExternalLink,
  BookOpen,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { ScrollArea } from '@/components/ui/scroll-area';

interface Shot {
  id: string;
  shotNumber: string;
  shotType: string;
  angle: string | null;
  visual: any;
  audio: any;
  duration: number;
  status: string;
  imagePrompt: string | null;
  generatedImageUrl: string | null;
  order: number;
}

interface Scene {
  id: string;
  sceneNumber: number;
  title: string;
  location: string | null;
  timeOfDay: string | null;
  mood: string | null;
  description: string | null;
  comicStatus: string;
  comicImagePath: string | null;
  comicImagePrompt: string | null;
  comicCaption: string | null;
  shots: Shot[];
}

interface Chapter {
  chapterTitle: string;
  scenes: Scene[];
}

export default function ComicPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params.id as string;

  const [title, setTitle] = useState('');
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedSceneId, setSelectedSceneId] = useState<string | null>(null);
  const [expandedChapters, setExpandedChapters] = useState<Set<string>>(new Set());
  const [generatingSceneId, setGeneratingSceneId] = useState<string | null>(null);
  const [generatingMessage, setGeneratingMessage] = useState('');
  const [liveShotImages, setLiveShotImages] = useState<Map<string, string>>(new Map());
  const [liveShotPrompts, setLiveShotPrompts] = useState<Map<string, string>>(new Map());

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/scripts/${projectId}/comic`);
      if (!res.ok) return;
      const data = await res.json();
      setTitle(data.title);
      setChapters(data.chapters);

      if (data.chapters.length > 0 && !selectedSceneId) {
        const firstChapter = data.chapters[0];
        setExpandedChapters(new Set([firstChapter.chapterTitle]));
        if (firstChapter.scenes.length > 0) {
          setSelectedSceneId(firstChapter.scenes[0].id);
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [projectId, selectedSceneId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const toggleChapter = (chapterTitle: string) => {
    setExpandedChapters((prev) => {
      const next = new Set(prev);
      if (next.has(chapterTitle)) {
        next.delete(chapterTitle);
      } else {
        next.add(chapterTitle);
      }
      return next;
    });
  };

  const updateScene = useCallback((sceneId: string, updates: Partial<Scene>) => {
    setChapters((prev) =>
      prev.map((ch) => ({
        ...ch,
        scenes: ch.scenes.map((s) =>
          s.id === sceneId ? { ...s, ...updates } : s
        ),
      }))
    );
  }, []);

  const updateShot = useCallback((shotId: string, updates: Partial<Shot>) => {
    setChapters((prev) =>
      prev.map((ch) => ({
        ...ch,
        scenes: ch.scenes.map((s) => ({
          ...s,
          shots: s.shots.map((shot) =>
            shot.id === shotId ? { ...shot, ...updates } : shot
          ),
        })),
      }))
    );
  }, []);

  const handleGenerate = async (sceneId: string) => {
    if (generatingSceneId) return;
    setGeneratingSceneId(sceneId);
    setGeneratingMessage('准备中...');
    setLiveShotImages(new Map());
    setLiveShotPrompts(new Map());

    updateScene(sceneId, { comicStatus: 'generating' });

    try {
      const res = await fetch(`/api/scripts/${projectId}/comic/generate-scene`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sceneId }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || '生成失败');
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('无法读取流');

      const decoder = new TextDecoder();
      let buffer = '';

      const processSSELines = (lines: string[]) => {
        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          try {
            const data = JSON.parse(line.slice(6));

            if (data.type === 'status') {
              setGeneratingMessage(data.message || '');
            } else if (data.type === 'prompts') {
              // Batch: all shot prompts generated
              const shots = data.shots as Array<{ shotNumber: string; imagePrompt: string; caption: string }>;
              const newPrompts = new Map<string, string>();
              shots.forEach((s) => {
                if (s.imagePrompt) newPrompts.set(s.shotNumber, s.imagePrompt);
              });
              setLiveShotPrompts(newPrompts);
            } else if (data.type === 'shot_done') {
              // Individual shot image done
              updateShot(data.shotId, {
                status: 'generated',
                imagePrompt: data.imagePrompt,
                generatedImageUrl: data.imagePath,
              });
              setLiveShotImages((prev) => {
                const next = new Map(prev);
                next.set(data.shotId, data.imagePath);
                return next;
              });
            } else if (data.type === 'shot_failed') {
              updateShot(data.shotId, { status: 'failed' });
            } else if (data.type === 'done') {
              updateScene(sceneId, { comicStatus: 'completed' });
            } else if (data.type === 'error') {
              throw new Error(data.message || '生成失败');
            }
          } catch (e) {
            if (e instanceof Error && e.message.includes('生成')) throw e;
            console.warn('[comic] SSE parse error:', e);
          }
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        processSSELines(lines);
      }

      // Process remaining buffer
      if (buffer.trim()) {
        processSSELines([buffer]);
      }

    } catch (err) {
      updateScene(sceneId, { comicStatus: 'failed' });
      alert(err instanceof Error ? err.message : '生成失败');
    } finally {
      setGeneratingSceneId(null);
      setGeneratingMessage('');
      // Refresh from DB to ensure consistency
      fetchData();
    }
  };

  const selectedScene = chapters
    .flatMap((ch) => ch.scenes)
    .find((s) => s.id === selectedSceneId) || null;

  const totalScenes = chapters.reduce((sum, ch) => sum + ch.scenes.length, 0);
  const completedScenes = chapters.reduce(
    (sum, ch) => sum + ch.scenes.filter((s) => s.comicStatus === 'completed').length,
    0
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className="h-screen bg-background flex flex-col">
      {/* Header */}
      <header className="border-b bg-background shrink-0">
        <div className="flex items-center justify-between px-4 h-14">
          <div className="flex items-center gap-3">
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
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground">
              {completedScenes}/{totalScenes} 已完成
            </span>
            {completedScenes > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => window.open(`/scripts/${projectId}/comic/reader`, '_blank')}
              >
                <BookOpen className="h-4 w-4 mr-1" />
                阅读漫画
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* 3-column layout */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left column: Chapter + Scene list */}
        <div className="w-72 border-r bg-background shrink-0">
          <ScrollArea className="h-full">
            <div className="p-2">
              {chapters.map((chapter) => {
                const isExpanded = expandedChapters.has(chapter.chapterTitle);
                const chapterCompleted = chapter.scenes.filter((s) => s.comicStatus === 'completed').length;
                const chapterTotal = chapter.scenes.length;

                return (
                  <div key={chapter.chapterTitle} className="mb-1">
                    <button
                      onClick={() => toggleChapter(chapter.chapterTitle)}
                      className="w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium hover:bg-muted/50 transition-colors"
                    >
                      {isExpanded ? (
                        <ChevronDown className="h-4 w-4 text-muted-foreground shrink-0" />
                      ) : (
                        <ChevronRight className="h-4 w-4 text-muted-foreground shrink-0" />
                      )}
                      <span className="truncate flex-1 text-left">{chapter.chapterTitle}</span>
                      <span className="text-xs text-muted-foreground shrink-0">
                        {chapterCompleted}/{chapterTotal}
                      </span>
                    </button>

                    {isExpanded && (
                      <div className="ml-2">
                        {chapter.scenes.map((scene) => {
                          const isSelected = selectedSceneId === scene.id;
                          const isGenerating = generatingSceneId === scene.id;
                          const shotDoneCount = scene.shots.filter(
                            (s) => s.status === 'generated' && s.generatedImageUrl
                          ).length;

                          return (
                            <button
                              key={scene.id}
                              onClick={() => setSelectedSceneId(scene.id)}
                              className={cn(
                                'w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm transition-colors',
                                isSelected
                                  ? 'bg-primary/10 text-primary'
                                  : 'hover:bg-muted/50'
                              )}
                            >
                              <span className="flex items-center justify-center w-5 h-5 rounded-full bg-muted text-xs shrink-0">
                                {scene.sceneNumber}
                              </span>
                              <span className="truncate flex-1 text-left">{scene.title}</span>
                              {isGenerating ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-500 shrink-0" />
                              ) : scene.comicStatus === 'completed' ? (
                                <CheckCircle2 className="h-3.5 w-3.5 text-green-500 shrink-0" />
                              ) : scene.comicStatus === 'failed' ? (
                                <AlertCircle className="h-3.5 w-3.5 text-red-500 shrink-0" />
                              ) : (
                                <Circle className="h-3.5 w-3.5 text-gray-300 shrink-0" />
                              )}
                              {shotDoneCount > 0 && (
                                <span className="text-xs text-muted-foreground shrink-0">
                                  {shotDoneCount}/{scene.shots.length}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </ScrollArea>
        </div>

        {/* Middle column: Shot list */}
        <div className="w-80 border-r bg-background shrink-0">
          <ScrollArea className="h-full">
            {selectedScene ? (
              <div className="p-4 space-y-4">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="flex items-center justify-center w-7 h-7 rounded-full bg-primary/10 text-primary text-sm font-medium">
                      {selectedScene.sceneNumber}
                    </span>
                    <h2 className="text-base font-medium">{selectedScene.title}</h2>
                  </div>
                  <div className="space-y-1.5 text-sm text-muted-foreground">
                    {selectedScene.location && <div>{selectedScene.location}</div>}
                    {selectedScene.timeOfDay && (
                      <div>{selectedScene.timeOfDay} {selectedScene.mood && `· ${selectedScene.mood}`}</div>
                    )}
                    {selectedScene.description && (
                      <p className="text-xs leading-relaxed mt-2">{selectedScene.description}</p>
                    )}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-medium text-muted-foreground mb-2 flex items-center gap-1.5">
                    <Film className="h-3.5 w-3.5" />
                    分镜 ({selectedScene.shots.length})
                  </h3>
                  <div className="space-y-2">
                    {selectedScene.shots.map((shot) => (
                      <div
                        key={shot.id}
                        className={cn(
                          'p-3 rounded-lg border bg-card',
                          shot.status === 'generated' && 'border-green-200',
                          shot.status === 'failed' && 'border-red-200',
                        )}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono bg-muted px-1.5 py-0.5 rounded">
                              {shot.shotNumber}
                            </span>
                            <span className="text-xs">{shot.shotType}</span>
                            {shot.angle && (
                              <span className="text-xs text-muted-foreground">{shot.angle}</span>
                            )}
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="text-xs text-muted-foreground flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {shot.duration}s
                            </span>
                            {shot.status === 'generated' && shot.generatedImageUrl && (
                              <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                            )}
                            {shot.status === 'failed' && (
                              <AlertCircle className="h-3.5 w-3.5 text-red-500" />
                            )}
                          </div>
                        </div>
                        {shot.visual && (
                          <p className="text-xs text-muted-foreground leading-relaxed">
                            {typeof shot.visual === 'string'
                              ? shot.visual
                              : shot.visual.description || shot.visual.content || JSON.stringify(shot.visual)}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground p-4">
                <Film className="h-10 w-10 mb-3 opacity-30" />
                <p className="text-sm">选择一个场景查看分镜</p>
              </div>
            )}
          </ScrollArea>
        </div>

        {/* Right column: Shot images */}
        <div className="flex-1 bg-muted/30">
          <ScrollArea className="h-full">
            {selectedScene ? (
              <div className="p-6 max-w-2xl mx-auto">
                {/* Generate + Preview buttons */}
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-sm font-medium">分镜漫画</h3>
                  <div className="flex items-center gap-2">
                    {selectedScene.comicStatus === 'completed' && selectedScene.shots.some(s => s.generatedImageUrl) && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => window.open(`/scripts/${projectId}/comic/preview?sceneId=${selectedScene.id}`, '_blank')}
                      >
                        <ExternalLink className="h-4 w-4 mr-1" />
                        预览
                      </Button>
                    )}
                    <Button
                      size="sm"
                      onClick={() => handleGenerate(selectedScene.id)}
                      disabled={generatingSceneId !== null}
                    >
                      {generatingSceneId === selectedScene.id ? (
                        <>
                          <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                          生成中...
                        </>
                      ) : selectedScene.comicStatus === 'completed' ? (
                        <>
                          <RefreshCw className="h-4 w-4 mr-2" />
                          重新生成
                        </>
                      ) : (
                        <>
                          <Sparkles className="h-4 w-4 mr-2" />
                          生成分镜漫画
                        </>
                      )}
                    </Button>
                  </div>
                </div>

                {/* Generating status */}
                {generatingSceneId === selectedScene.id && generatingMessage && (
                  <div className="mb-4 p-3 rounded-lg border bg-blue-50/50 border-blue-200">
                    <div className="flex items-center gap-2">
                      <Loader2 className="h-4 w-4 animate-spin text-blue-500" />
                      <span className="text-sm text-blue-700">{generatingMessage}</span>
                    </div>
                  </div>
                )}

                {/* Shot images grid */}
                <div className="space-y-4">
                  {selectedScene.shots.map((shot) => {
                    // Use live image during generation, or saved image
                    const imageUrl = liveShotImages.get(shot.id) || shot.generatedImageUrl;
                    const isThisGenerating = generatingSceneId === selectedScene.id && shot.status === 'generating';

                    return (
                      <div key={shot.id} className="rounded-xl overflow-hidden border bg-card">
                        {/* Shot header */}
                        <div className="px-4 py-2 border-b bg-muted/30 flex items-center justify-between">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono bg-background px-1.5 py-0.5 rounded">
                              {shot.shotNumber}
                            </span>
                            <span className="text-xs font-medium">{shot.shotType}</span>
                            {shot.angle && (
                              <span className="text-xs text-muted-foreground">{shot.angle}</span>
                            )}
                          </div>
                          {shot.status === 'generated' && imageUrl && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-green-500" />
                          )}
                          {shot.status === 'failed' && (
                            <AlertCircle className="h-3.5 w-3.5 text-red-500" />
                          )}
                          {isThisGenerating && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-500" />
                          )}
                        </div>

                        {/* Image with text overlay */}
                        {imageUrl ? (
                          <div className="relative">
                            <img
                              src={imageUrl}
                              alt={`分镜 ${shot.shotNumber}`}
                              className="w-full"
                            />
                            {/* Dialogue bubble overlay */}
                            {shot.audio && (typeof shot.audio === 'string' ? shot.audio : shot.audio.dialogue) && (
                              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 max-w-[85%]">
                                <div className={cn(
                                  'px-3 py-2 rounded-xl text-sm leading-relaxed shadow-lg text-center',
                                  'bg-white/95 text-gray-900 border border-gray-200',
                                )}>
                                  {typeof shot.audio === 'string' ? shot.audio : shot.audio.dialogue}
                                </div>
                              </div>
                            )}
                          </div>
                        ) : isThisGenerating ? (
                          <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                            <Loader2 className="h-6 w-6 animate-spin mb-2 text-blue-500" />
                            <span className="text-sm">正在生成分镜图片...</span>
                          </div>
                        ) : shot.status === 'failed' ? (
                          <div className="flex flex-col items-center justify-center py-12 text-red-400">
                            <AlertCircle className="h-6 w-6 mb-2" />
                            <span className="text-sm">生成失败</span>
                          </div>
                        ) : (
                          <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
                            <ImageIcon className="h-6 w-6 mb-2 opacity-30" />
                            <span className="text-sm">等待生成</span>
                          </div>
                        )}

                        {/* Action/narration text */}
                        {shot.audio && typeof shot.audio !== 'string' && shot.audio.action && (
                          <div className="px-4 py-2 border-t bg-muted/30">
                            <p className="text-xs text-muted-foreground leading-relaxed border-l-2 border-muted-foreground/30 pl-2">
                              {shot.audio.action}
                            </p>
                          </div>
                        )}

                        {/* Prompt preview */}
                        {(shot.imagePrompt || liveShotPrompts.get(shot.shotNumber)) && (
                          <details className="px-4 py-2 border-t">
                            <summary className="text-xs text-muted-foreground cursor-pointer hover:text-foreground">
                              查看提示词
                            </summary>
                            <p className="mt-1 text-xs text-muted-foreground leading-relaxed">
                              {shot.imagePrompt || liveShotPrompts.get(shot.shotNumber)}
                            </p>
                          </details>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* No shots message */}
                {selectedScene.shots.length === 0 && (
                  <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                    <Film className="h-10 w-10 mb-4 opacity-30" />
                    <p className="text-sm">该场景没有分镜数据</p>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
                <ImageIcon className="h-12 w-12 mb-3 opacity-30" />
                <p>选择场景后在此处预览漫画</p>
              </div>
            )}
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}
