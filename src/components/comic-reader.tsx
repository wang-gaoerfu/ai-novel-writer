'use client';

import { useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';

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

interface ComicReaderProps {
  panels: ComicPanel[];
  title: string;
  generating?: boolean;
  generatingSceneNumber?: number;
}

export function ComicReader({ panels, title, generating, generatingSceneNumber }: ComicReaderProps) {
  const completedPanels = panels.filter((p) => p.status === 'completed');
  const [currentPage, setCurrentPage] = useState(0);
  const totalPages = completedPanels.length;

  const prevPage = useCallback(() => setCurrentPage((p) => Math.max(0, p - 1)), []);
  const nextPage = useCallback(() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1)), [totalPages]);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') prevPage();
      if (e.key === 'ArrowRight') nextPage();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [prevPage, nextPage]);

  useEffect(() => {
    if (generating && completedPanels.length > 0) {
      setCurrentPage(completedPanels.length - 1);
    }
  }, [generating, completedPanels.length]);

  const panel = completedPanels[currentPage];

  const renderGeneratingList = () => (
    <div className="space-y-1 text-sm">
      {panels.map((p) => (
        <div
          key={p.sceneId}
          className={`flex items-center gap-2 py-1 px-2 rounded ${
            p.status === 'completed'
              ? 'text-green-600'
              : p.status === 'failed'
              ? 'text-red-500'
              : p.sceneNumber === generatingSceneNumber
              ? 'text-blue-600 font-medium'
              : 'text-muted-foreground'
          }`}
        >
          {p.status === 'completed' && '✓'}
          {p.status === 'failed' && '✗'}
          {(p.status === 'generating' || p.status === 'prompting') && '◉'}
          {p.status === 'pending' && '○'}
          {' '}
          第{p.sceneNumber}场景 - {p.title}
          {p.status === 'generating' && ' (生图中...)'}
          {p.status === 'prompting' && ' (生成prompt...)'}
          {p.status === 'completed' && ' (完成)'}
          {p.status === 'failed' && ' (失败)'}
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#1a1a2e] flex flex-col">
      <div className="fixed top-0 left-0 right-0 bg-gradient-to-r from-[#667eea] to-[#764ba2] px-5 py-3 flex justify-between items-center z-50 shadow-lg">
        <h1 className="text-white text-lg font-medium truncate">{title} - AI漫画</h1>
        <Button variant="secondary" size="sm" className="rounded-full">
          打包下载
        </Button>
      </div>

      <div className="flex-1 pt-20 pb-28 px-5 flex justify-center items-start">
        {totalPages === 0 && !generating ? (
          <div className="text-center text-gray-400 mt-20">
            <p className="text-lg">还没有生成漫画</p>
            <p className="text-sm mt-2">请先在项目页面点击"生成漫画"</p>
          </div>
        ) : generating && totalPages === 0 ? (
          <div className="w-full max-w-md mt-10">
            <p className="text-white text-center mb-4">正在生成漫画...</p>
            {renderGeneratingList()}
          </div>
        ) : panel ? (
          <div className="w-full max-w-[600px]">
            {panel.chapterTitle && (
              <div className="text-gray-400 text-sm mb-2 text-center">
                {panel.chapterTitle}
              </div>
            )}
            {panel.imagePath && (
              <img
                src={panel.imagePath}
                alt={`场景${panel.sceneNumber}: ${panel.title}`}
                className="w-full rounded-xl shadow-2xl"
              />
            )}
            {panel.caption && (
              <div className="mt-3 bg-black/60 text-white px-4 py-3 rounded-lg text-center">
                {panel.caption}
              </div>
            )}
            {generating && (
              <div className="mt-6 bg-white/5 rounded-lg p-4 max-h-64 overflow-y-auto">
                {renderGeneratingList()}
              </div>
            )}
            <div className="text-center text-gray-500 mt-4 text-sm">
              {currentPage + 1} / {totalPages}
            </div>
          </div>
        ) : null}
      </div>

      {totalPages > 0 && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 w-[200px] h-1 bg-white/20 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#667eea] transition-all duration-300"
            style={{ width: `${((currentPage + 1) / totalPages) * 100}%` }}
          />
        </div>
      )}

      {totalPages > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 flex gap-4 bg-white/95 px-6 py-3 rounded-full shadow-xl">
          <button
            onClick={prevPage}
            disabled={currentPage === 0}
            className="text-[#667eea] font-medium disabled:text-gray-300 disabled:cursor-not-allowed hover:underline"
          >
            ◀ 上一页
          </button>
          <span className="text-gray-400 flex items-center">
            {currentPage + 1} / {totalPages}
          </span>
          <button
            onClick={nextPage}
            disabled={currentPage >= totalPages - 1}
            className="text-[#667eea] font-medium disabled:text-gray-300 disabled:cursor-not-allowed hover:underline"
          >
            下一页 ▶
          </button>
        </div>
      )}
    </div>
  );
}
