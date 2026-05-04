'use client';

import { useState, useEffect } from 'react';
import { useParams, useSearchParams } from 'next/navigation';

interface ShotData {
  id: string;
  shotNumber: string;
  shotType: string;
  angle: string | null;
  visual: any;
  audio: any;
  duration: number;
  generatedImageUrl: string | null;
  imagePrompt: string | null;
}

function getDialogue(shot: ShotData): string {
  if (!shot.audio) return '';
  if (typeof shot.audio === 'string') return shot.audio;
  return shot.audio.dialogue || '';
}

function getAction(shot: ShotData): string {
  if (!shot.audio) return '';
  if (typeof shot.audio === 'string') return '';
  return shot.audio.action || '';
}

function getVisualDesc(shot: ShotData): string {
  if (!shot.visual) return '';
  if (typeof shot.visual === 'string') return shot.visual;
  return shot.visual.description || shot.visual.content || '';
}

export default function ComicPreviewPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const projectId = params.id as string;
  const sceneId = searchParams.get('sceneId');

  const [sceneTitle, setSceneTitle] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [shots, setShots] = useState<ShotData[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!projectId) return;
    fetch(`/api/scripts/${projectId}/comic`)
      .then((r) => r.json())
      .then((data) => {
        setProjectTitle(data.title);
        if (data.chapters) {
          for (const ch of data.chapters) {
            const scene = ch.scenes?.find((s: any) => s.id === sceneId);
            if (scene) {
              setSceneTitle(scene.title);
              setShots(
                scene.shots.filter((s: ShotData) => s.generatedImageUrl)
              );
              break;
            }
          }
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [projectId, sceneId]);

  if (loading) {
    return (
      <div style={{ background: '#111', color: '#888', display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', fontFamily: 'system-ui' }}>
        Loading...
      </div>
    );
  }

  if (shots.length === 0) {
    return (
      <div style={{ background: '#111', color: '#888', display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100vh', fontFamily: 'system-ui' }}>
        No comic images found
      </div>
    );
  }

  return (
    <div style={{
      background: '#111',
      minHeight: '100vh',
      padding: '40px 0',
      fontFamily: 'system-ui, -apple-system, sans-serif',
    }}>
      {/* Title */}
      <div style={{ textAlign: 'center', marginBottom: 32 }}>
        <h1 style={{ color: '#fff', fontSize: 20, fontWeight: 600, margin: 0 }}>
          {projectTitle}
        </h1>
        <p style={{ color: '#888', fontSize: 14, marginTop: 4 }}>
          {sceneTitle}
        </p>
      </div>

      {/* Comic panels */}
      <div style={{ maxWidth: 640, margin: '0 auto', padding: '0 16px' }}>
        {shots.map((shot, idx) => {
          const dialogue = getDialogue(shot);
          const action = getAction(shot);
          const isNarration = dialogue.startsWith('（') || dialogue.startsWith('(') || dialogue.startsWith("'") || dialogue.startsWith('「');

          return (
            <div key={shot.id} style={{ marginBottom: 24 }}>
              {/* Panel */}
              <div style={{
                position: 'relative',
                background: '#000',
                borderRadius: 4,
                overflow: 'hidden',
                border: '2px solid #333',
              }}>
                {/* Shot number badge */}
                <div style={{
                  position: 'absolute',
                  top: 8,
                  left: 8,
                  background: 'rgba(0,0,0,0.7)',
                  color: '#fff',
                  fontSize: 11,
                  padding: '2px 8px',
                  borderRadius: 10,
                  zIndex: 2,
                }}>
                  {shot.shotNumber}
                </div>

                {/* Image */}
                <img
                  src={shot.generatedImageUrl!}
                  alt={`shot-${shot.shotNumber}`}
                  style={{ width: '100%', display: 'block' }}
                />

                {/* Dialogue bubble */}
                {dialogue && (
                  <div style={{
                    position: 'absolute',
                    bottom: dialogue.length > 30 ? 12 : 20,
                    left: '50%',
                    transform: 'translateX(-50%)',
                    maxWidth: '80%',
                    zIndex: 2,
                  }}>
                    <div style={{
                      background: isNarration ? 'rgba(255,248,220,0.95)' : 'rgba(255,255,255,0.95)',
                      color: '#111',
                      fontSize: 14,
                      lineHeight: 1.5,
                      padding: '8px 14px',
                      borderRadius: 12,
                      border: isNarration ? '1.5px solid #d4a017' : '1.5px solid #ccc',
                      fontStyle: isNarration ? 'italic' : 'normal',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
                      textAlign: 'center',
                    }}>
                      {dialogue}
                    </div>
                  </div>
                )}
              </div>

              {/* Action / narration below panel */}
              {action && (
                <div style={{
                  marginTop: 6,
                  padding: '6px 12px',
                  background: '#1a1a1a',
                  borderRadius: 4,
                  color: '#aaa',
                  fontSize: 12,
                  lineHeight: 1.6,
                  borderLeft: '3px solid #444',
                }}>
                  {action}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div style={{ textAlign: 'center', padding: '40px 0 20px', color: '#555', fontSize: 12 }}>
        — End —
      </div>
    </div>
  );
}
