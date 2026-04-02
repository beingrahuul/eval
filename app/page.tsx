'use client';

import React, { useState } from 'react';
import FileUpload from '@/components/FileUpload';
import EvaluationView, { EvaluatedImage, EvaluationResult } from '@/components/EvaluationView';

export default function Home() {
  const [images, setImages] = useState<EvaluatedImage[]>([]);
  const [result, setResult] = useState<EvaluationResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [loadingLayer, setLoadingLayer] = useState(0);

  const startEvaluation = async (uploadedImages: { dataUrl: string; base64: string; mimeType: string }[]) => {
    // Save locally
    const initialImages = uploadedImages.map(img => ({ ...img }));
    setImages(initialImages);
    setIsLoading(true);
    setLoadingLayer(1);

    try {
      const response = await fetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ images: uploadedImages.map(img => ({ base64: img.base64, mimeType: img.mimeType })) })
      });

      if (!response.body) throw new Error('No readable stream');

      // We will read the stream to update loading layers progressively
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let done = false;
      let buffer = '';

      while (!done) {
        const { value, done: doneReading } = await reader.read();
        done = doneReading;
        if (value) {
          buffer += decoder.decode(value, { stream: true });
          
          // Parse lines (SSE or simple newline delimited JSON chunks)
          const lines = buffer.split('\n');
          buffer = lines.pop() || ''; // Keep the last incomplete fragment in buffer

          for (const line of lines) {
            if (!line.trim()) continue;
            try {
              const data = JSON.parse(line);
              if (data.layer) setLoadingLayer(data.layer);
              
              if (data.markings && Array.isArray(data.markings)) {
                setImages(prev => {
                  const newImages = prev.map(img => ({ ...img, markings: [] as any[] }));
                  data.markings.forEach((mark: any) => {
                    const idx = mark.pageIndex || 0;
                    if (newImages[idx]) {
                      newImages[idx].markings.push(mark);
                    }
                  });
                  return newImages;
                });
              }

              if (data.finalResult) {
                setResult(data.finalResult);
              }
            } catch (err) {
              console.error('JSON parse error on stream chunk', line);
            }
          }
        }
      }
    } catch (error) {
      console.error('Evaluation failed:', error);
      alert('Failed to evaluate. Please check the server logs.');
    } finally {
      setIsLoading(false);
      setLoadingLayer(0);
    }
  };

  return (
    <>
      <div className="glass-panel" style={{ marginBottom: '2rem' }}>
        <FileUpload onFilesProcessed={startEvaluation} isLoading={isLoading} />
      </div>

      {(images.length > 0 || isLoading) && (
        <EvaluationView 
          images={images} 
          result={result} 
          isLoading={isLoading} 
          loadingLayer={loadingLayer} 
        />
      )}
    </>
  );
}
