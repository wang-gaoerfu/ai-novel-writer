'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, ChevronLeft, ChevronRight, BookOpen } from 'lucide-react';

interface ShotData {
  id: string;
  shotNumber: string;
  shotType: string;
  audio: any;
  status: string;
  generatedImageUrl: string | null;
}

interface SceneData {
  id: string;
  sceneNumber: number;
  title: string;
  shots: ShotData[];
}

interface ChapterData {
  chapterTitle: string;
  scenes: SceneData[];
}

interface PageItem {
  type: 'panel';
  chapterTitle: string;
  sceneNumber: number;
  sceneTitle: string;
  shotNumber: string;
  imageUrl: string;
  dialogue: string;
  isNarration: boolean;
  action: string;
}

function getDialogue(audio: any): string {
  if (!audio) return '';
  if (typeof audio === 'string') return audio;
  return audio.dialogue || '';
}

function getAction(audio: any): string {
  if (!audio) return '';
  if (typeof audio === 'string') return '';
  return audio.action || '';
}

export default function ComicReaderPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params.id as string;

  const [title, setTitle] = useState('');
  const [pages, setPages] = useState<PageItem[]>([]);
  const [isComplete, setIsComplete] = useState(false);
  const [loading, setLoading] = useState(true);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    if (!projectId) return;
    fetch(`/api/scripts/${projectId}/comic`)
      .then((r) => r.json())
      .then((data) => {
        setTitle(data.title);
        if (data.chapters) {
          const items: PageItem[] = [];
          let totalScenes = 0;
          let completedScenes = 0;

          data.chapters.forEach((ch: ChapterData) =>
            ch.scenes.forEach((scene: SceneData) => {
              totalScenes++;
              if (scene.shots.some((sh) => sh.status === 'generated')) completedScenes++;
              scene.shots.forEach((shot: ShotData) => {
                if (!shot.generatedImageUrl) return;
                const dialogue = getDialogue(shot.audio);
                items.push({
                  type: 'panel',
                  chapterTitle: ch.chapterTitle,
                  sceneNumber: scene.sceneNumber,
                  sceneTitle: scene.title,
                  shotNumber: shot.shotNumber,
                  imageUrl: shot.generatedImageUrl,
                  dialogue,
                  isNarration: dialogue.startsWith('（') || dialogue.startsWith('(') || dialogue.startsWith("'") || dialogue.startsWith('「'),
                  action: getAction(shot.audio),
                });
              });
            })
          );

          setPages(items);
          setIsComplete(completedScenes === totalScenes && totalScenes > 0);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [projectId]);

  // Total pages = panels + 1 ending page
  const totalPages = pages.length > 0 ? pages.length + 1 : 0;
  const isLastPage = current === pages.length;
  const hasPrev = current > 0;
  const hasNext = current < pages.length;

  const goPrev = useCallback(() => setCurrent((c) => Math.max(0, c - 1)), []);
  const goNext = useCallback(() => setCurrent((c) => Math.min(pages.length, c + 1)), [pages.length]);

  // Keyboard navigation
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); goPrev(); }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === ' ') { e.preventDefault(); goNext(); }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [goPrev, goNext]);

  if (loading) {
    return (
      <div className="h-screen bg-[#111] flex items-center justify-center text-gray-500">
        <BookOpen className="h-8 w-8 animate-pulse" />
      </div>
    );
  }

  if (pages.length === 0) {
    return (
      <div className="h-screen bg-[#111] flex flex-col items-center justify-center text-gray-500 gap-4">
        <BookOpen className="h-12 w-12 opacity-30" />
        <p className="text-sm">暂无漫画内容</p>
        <button onClick={() => router.back()} className="text-sm text-gray-400 hover:text-white underline">
          返回
        </button>
      </div>
    );
  }

  const page = pages[current];

  return (
    <div className="h-screen bg-[#111] flex flex-col select-none">
      {/* Top nav */}
      <header className="shrink-0 border-b border-gray-800 bg-[#111] z-50">
        <div className="flex items-center justify-between px-4 h-11">
          <div className="flex items-center gap-3">
            <button
              onClick={() => router.back()}
              className="text-gray-400 hover:text-white transition-colors flex items-center gap-1 text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              返回
            </button>
            <span className="text-gray-700">|</span>
            <h1 className="text-sm text-gray-300 truncate max-w-[200px]">{title}</h1>
          </div>
          <span className="text-xs text-gray-500 tabular-nums">
            {isLastPage ? 'End' : `${current + 1}`} / {pages.length}
          </span>
        </div>
      </header>

      {/* Page content */}
      <div className="flex-1 flex flex-col items-center justify-center overflow-hidden relative">
        {isLastPage ? (
          /* Ending page */
          <div className="text-center px-6">
            <div className="text-gray-300 text-lg mb-3">{title}</div>
            <div className="text-gray-500 text-sm mb-8">
              {isComplete ? '全篇已完结' : '敬请期待后续'}
            </div>
            <div className="text-gray-600 text-xs">{pages.length} 格 · 感谢阅读</div>
          </div>
        ) : (
          /* Panel page */
          <div className="w-full max-w-2xl mx-auto px-4 flex flex-col items-center">
            {/* Chapter & scene info */}
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs text-gray-500">{page.chapterTitle}</span>
              <span className="text-gray-700">·</span>
              <span className="text-xs text-gray-500">
                场景{page.sceneNumber} {page.sceneTitle}
              </span>
            </div>

            {/* Image with overlay */}
            <div className="w-full relative rounded overflow-hidden border border-gray-800 bg-black">
              <div className="absolute top-2 left-2 z-10 bg-black/60 text-gray-300 text-[11px] px-2 py-0.5 rounded-full">
                {page.shotNumber}
              </div>
              <img src={page.imageUrl} alt="" className="w-full" />
              {page.dialogue && (
                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 max-w-[85%] z-10">
                  <div
                    className={`px-3 py-2 rounded-xl text-sm leading-relaxed shadow-lg text-center ${
                      page.isNarration
                        ? 'bg-amber-50/95 text-gray-800 border border-amber-300 italic'
                        : 'bg-white/95 text-gray-900 border border-gray-200'
                    }`}
                  >
                    {page.dialogue}
                  </div>
                </div>
              )}
            </div>

            {/* Action text */}
            {page.action && (
              <div className="w-full mt-2 px-3 py-1.5 bg-gray-900/80 rounded text-xs text-gray-500 leading-relaxed border-l-2 border-gray-700">
                {page.action}
              </div>
            )}
          </div>
        )}

        {/* Left / Right tap areas */}
        {hasPrev && (
          <button
            onClick={goPrev}
            className="absolute left-0 top-0 w-1/3 h-full cursor-pointer z-10"
            aria-label="上一页"
          />
        )}
        {hasNext && (
          <button
            onClick={goNext}
            className="absolute right-0 top-0 w-1/3 h-full cursor-pointer z-10"
            aria-label="下一页"
          />
        )}
      </div>

      {/* Bottom nav */}
      <footer className="shrink-0 border-t border-gray-800 bg-[#111]">
        <div className="flex items-center justify-center gap-6 h-12 max-w-2xl mx-auto">
          <button
            onClick={goPrev}
            disabled={!hasPrev}
            className="text-gray-400 hover:text-white disabled:text-gray-700 disabled:cursor-not-allowed transition-colors flex items-center gap-1 text-sm"
          >
            <ChevronLeft className="h-5 w-5" />
            上一页
          </button>

          {/* Progress dots (show max 15) */}
          <div className="flex items-center gap-1 overflow-hidden">
            {pages.map((_, i) => (
              <button
                key={i}
                onClick={() => setCurrent(i)}
                className={`w-1.5 h-1.5 rounded-full transition-colors ${
                  i === current ? 'bg-white' : 'bg-gray-700 hover:bg-gray-500'
                }`}
              />
            ))}
            {/* End dot */}
            <button
              onClick={() => setCurrent(pages.length)}
              className={`w-1.5 h-1.5 rounded-full transition-colors ${
                isLastPage ? 'bg-white' : 'bg-gray-700 hover:bg-gray-500'
              }`}
            />
          </div>

          <button
            onClick={goNext}
            disabled={!hasNext}
            className="text-gray-400 hover:text-white disabled:text-gray-700 disabled:cursor-not-allowed transition-colors flex items-center gap-1 text-sm"
          >
            下一页
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>
      </footer>
    </div>
  );
}
