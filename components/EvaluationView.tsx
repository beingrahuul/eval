'use client';

import React, { useState, useEffect, useRef } from 'react';
import styles from './EvaluationView.module.css';
import { Search, PenTool, Award, Download } from 'lucide-react';
import { TransformWrapper, TransformComponent } from 'react-zoom-pan-pinch';
import html2canvas from 'html2canvas';

export interface EvaluatedImage {
  dataUrl: string;
  base64: string;
  mimeType: string;
  markings?: Array<{
    type: string;
    originalText: string;
    comment: string;
    confidenceScore?: number;
    yMin: number;
    xMin: number;
    yMax: number;
    xMax: number;
  }>;
}

export interface EvaluationResult {
  ocrText: string;
  researchFindings: string;
  finalScore: number;
  maxScore: number;
  feedback: string;
}

interface EvaluationViewProps {
  images: EvaluatedImage[];
  result: EvaluationResult | null;
  isLoading: boolean;
  loadingLayer: number; // 0, 1, 2, 3
}

export default function EvaluationView({ images, result, isLoading, loadingLayer }: EvaluationViewProps) {
  // Local state for dragging overrides
  const [localImages, setLocalImages] = useState<EvaluatedImage[]>(images);
  useEffect(() => { setLocalImages(images); }, [images]);

  const [dragState, setDragState] = useState<{ imgIdx: number, markIdx: number, startX: number, startY: number, startYMin: number, startXMin: number, startYMax: number, startXMax: number } | null>(null);

  const captureRefs = useRef<(HTMLDivElement | null)[]>([]);

  const handleDownload = async (imgIdx: number) => {
    const el = captureRefs.current[imgIdx];
    if (!el) return;
    const canvas = await html2canvas(el, { scale: 2, backgroundColor: '#11131a' });
    const link = document.createElement('a');
    link.download = `graded-paper-${imgIdx + 1}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  const onPointerDown = (e: React.PointerEvent, imgIdx: number, markIdx: number, yMin: number, xMin: number, yMax: number, xMax: number) => {
    e.stopPropagation(); // Prevent scale/pan
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDragState({
      imgIdx, markIdx,
      startX: e.clientX, startY: e.clientY,
      startYMin: yMin, startXMin: xMin, startYMax: yMax, startXMax: xMax
    });
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragState) return;
    e.stopPropagation();
    
    // Calculate delta. Roughly 1000 units is the canvas. Assuming standard screen width approximations:
    // 1px mouse movement roughly equals 1-2 units.
    const deltaX = (e.clientX - dragState.startX) * 1.5; 
    const deltaY = (e.clientY - dragState.startY) * 1.5;

    setLocalImages(prev => {
      const cloned = [...prev];
      const marks = cloned[dragState.imgIdx].markings;
      if (marks && marks[dragState.markIdx]) {
        marks[dragState.markIdx].xMin = Math.max(0, Math.min(1000, dragState.startXMin + deltaX));
        marks[dragState.markIdx].xMax = Math.max(0, Math.min(1000, dragState.startXMax + deltaX));
        marks[dragState.markIdx].yMin = Math.max(0, Math.min(1000, dragState.startYMin + deltaY));
        marks[dragState.markIdx].yMax = Math.max(0, Math.min(1000, dragState.startYMax + deltaY));
      }
      return cloned;
    });
  };

  const onPointerUp = (e: React.PointerEvent) => {
    if (dragState) {
      e.stopPropagation();
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
      setDragState(null);
    }
  };

  const renderMarkings = (image: EvaluatedImage, imgIdx: number) => {
    if (!image.markings || image.markings.length === 0) return null;
    return image.markings.map((mark, idx) => {
      const ymin = mark.yMin || 0;
      const xmin = mark.xMin || 0;
      const ymax = mark.yMax || 0;
      const xmax = mark.xMax || 0;

      const top = Math.max(0, (ymin / 1000) * 100 - 1);
      const left = Math.max(0, (xmin / 1000) * 100 - 1);
      const height = ((ymax - ymin) / 1000) * 100 + 2;
      const width = ((xmax - xmin) / 1000) * 100 + 2;

      let boxClass = styles.boundingBox;
      if (mark.type.toLowerCase().includes('spell')) boxClass += ` ${styles.boxSpelling}`;
      else if (mark.type.toLowerCase().includes('gram')) boxClass += ` ${styles.boxGrammar}`;
      else boxClass += ` ${styles.boxFeedback}`;

      return (
        <div
          key={`box-${imgIdx}-${idx}`}
          className={`${boxClass} nodrag`}
          style={{ top: `${top}%`, left: `${left}%`, width: `${width}%`, height: `${height}%`, cursor: dragState ? 'grabbing' : 'grab' }}
          onPointerDown={(e) => onPointerDown(e, imgIdx, idx, ymin, xmin, ymax, xmax)}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
           <div className={styles.boxTooltip}>
             <strong className={styles.tooltipType}>{mark.type.toUpperCase()}</strong>
             {mark.originalText && <><del>{mark.originalText}</del><br/></>}
             <span className={styles.tooltipComment}>{mark.comment}</span>
           </div>
        </div>
      );
    });
  };

  const renderMarginNotes = (image: EvaluatedImage) => {
    if (!image.markings || image.markings.length === 0) return <div className={styles.emptyNotes}>No markings detected.</div>;
    return image.markings.map((mark, idx) => {
      const ymin = mark.yMin || 0;
      const topOffset = (ymin / 1000) * 100;

      return (
        <div key={`note-${idx}`} className={styles.marginNoteCard} style={{ top: `${topOffset}%` }}>
          <strong className={styles.noteType}>{mark.type.toUpperCase()}</strong>
          <span className={styles.noteText}>{mark.comment}</span>
        </div>
      );
    });
  };

  const renderSvgLines = (image: EvaluatedImage) => {
    if (!image.markings || image.markings.length === 0) return null;
    return image.markings.map((mark, idx) => {
      const ymin = mark.yMin || 0;
      const xmax = mark.xMax || 0;      
      const boxRightY = (ymin / 1000) * 100;
      const boxRightX = (xmax / 1000) * 100;
      
      return (
        <path 
           key={`line-${idx}`} 
           d={`M ${boxRightX * 0.7} ${boxRightY} C ${(boxRightX * 0.7) + 5} ${boxRightY}, 65 ${boxRightY}, 70 ${boxRightY}`} 
           stroke="rgba(255,255,255,0.2)" 
           strokeWidth="0.2" 
           fill="transparent" 
           strokeDasharray="0.5 0.5"
        />
      );
    });
  };

  return (
    <div className={styles.container}>
      <div className={styles.imagesPanel}>
        <div className={styles.panelHeader}>
          <h2 className={styles.panelTitle}>
            <PenTool size={20} className={styles.iconPrimary} /> Graded Paper Workspace
          </h2>
          <span className={styles.helperText}>Drag markings to adjust</span>
        </div>
        
        <div className={styles.imageScroll}>
          {localImages.map((img, i) => (
            <div key={i} className={styles.workspaceWrapper}>
              <div className={styles.workspaceActions}>
                <button className={styles.downloadBtn} onClick={() => handleDownload(i)} title="Download Graded Image">
                  <Download size={16} /> Save Paper
                </button>
              </div>
              <div className={styles.panZoomBoundary}>
                <TransformWrapper 
                  initialScale={1} 
                  minScale={0.5} 
                  maxScale={4} 
                  centerOnInit 
                  wheel={{ step: 0.1 }}
                >
                  <TransformComponent wrapperClass={styles.transformWrapper}>
                    <div className={styles.canvasWorkspace} ref={el => { captureRefs.current[i] = el; }}>
                      <svg className={styles.svgOverlay} viewBox="0 0 100 100" preserveAspectRatio="none">
                         {renderSvgLines(img)}
                      </svg>
                      <div className={styles.paperColumn}>
                         <img src={img.dataUrl} alt={`Page ${i+1}`} className={styles.image} />
                         {renderMarkings(img, i)}
                      </div>
                      <div className={styles.marginColumn}>
                         {renderMarginNotes(img)}
                      </div>
                    </div>
                  </TransformComponent>
                </TransformWrapper>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.reportPanel}>
        <h2 className={styles.panelTitle}>
           <Award size={20} className={styles.iconSecondary} /> Evaluation Report
        </h2>
        
        {isLoading ? (
          <div className={styles.loadingContainer}>
            <div className={styles.layerSteps}>
              <div className={`${styles.layerStep} ${loadingLayer >= 1 ? styles.active : ''}`}>
                 <span className={styles.stepNum}>1</span> Extracting Text & Spell Check...
                 {loadingLayer === 1 && <span className={styles.spinner}></span>}
              </div>
              <div className={`${styles.layerStep} ${loadingLayer >= 2 ? styles.active : ''}`}>
                 <span className={styles.stepNum}>2</span> Web Researching Facts...
                 {loadingLayer === 2 && <span className={styles.spinner}></span>}
              </div>
              <div className={`${styles.layerStep} ${loadingLayer >= 3 ? styles.active : ''}`}>
                 <span className={styles.stepNum}>3</span> Finalizing Score...
                 {loadingLayer === 3 && <span className={styles.spinner}></span>}
              </div>
            </div>
          </div>
        ) : result ? (
          <div className={styles.resultContent}>
            <div className={styles.scoreCard}>
              <div className={styles.scoreCircle}>
                {result.finalScore}<span className={styles.maxScore}>/{result.maxScore}</span>
              </div>
              <p className={styles.scoreText}>Final Score</p>
            </div>

            <div className={styles.section}>
              <h3>Transcribed Text</h3>
              <div className={styles.textBlock}>
                {result.ocrText}
              </div>
            </div>

            <div className={styles.section}>
              <h3><Search size={16} /> Web Research Insights</h3>
              <div className={styles.textBlock}>
                {result.researchFindings}
              </div>
            </div>

            <div className={styles.section}>
              <h3>Grader's Feedback</h3>
              <div className={styles.feedbackBlock}>
                {result.feedback}
              </div>
            </div>
          </div>
        ) : (
          <div className={styles.emptyState}>
            Submit files to view evaluation.
          </div>
        )}
      </div>
    </div>
  );
}
