'use client';

import React, { useState, useRef } from 'react';
import { UploadCloud, File, Trash2, FileImage } from 'lucide-react';
import styles from './FileUpload.module.css';

interface FileUploadProps {
  onFilesProcessed: (images: { dataUrl: string; base64: string; mimeType: string }[]) => void;
  isLoading: boolean;
}

export default function FileUpload({ onFilesProcessed, isLoading }: FileUploadProps) {
  const [dragActive, setDragActive] = useState(false);
  const [files, setFiles] = useState<{ id: string; name: string; url: string; base64: string; mimeType: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const processFile = async (file: File) => {
    setError(null);
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      setError('Only Images and PDFs are supported.');
      return;
    }

    if (file.type === 'application/pdf') {
       // Server will handle PDF directly or we convert to images here.
       // For simplicity in marking boxes, we will convert to images.
       try {
         const images = await convertPdfToImages(file);
         setFiles((prev) => [...prev, ...images]);
       } catch (err) {
         setError('Failed to process PDF. Please try again or use images.');
       }
    } else {
      const reader = new FileReader();
      reader.onload = (e) => {
        const result = e.target?.result as string;
        const base64 = result.split(',')[1];
        setFiles((prev) => [
          ...prev,
          { id: Math.random().toString(36).substring(7), name: file.name, url: result, base64, mimeType: file.type },
        ]);
      };
      reader.readAsDataURL(file);
    }
  };

  // Basic PDF to Image Converter using pdfjs
  const convertPdfToImages = async (file: File) => {
    // Dynamic import for client side only
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = `//cdnjs.cloudflare.com/ajax/libs/pdf.js/${pdfjs.version}/pdf.worker.min.js`;

    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjs.getDocument({ data: arrayBuffer }).promise;
    const numPages = pdf.numPages;
    const images = [];

    for (let i = 1; i <= numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale: 1.5 });
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      canvas.width = viewport.width;
      canvas.height = viewport.height;

      await page.render({ canvasContext: ctx, viewport } as any).promise;
      const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
      
      images.push({
        id: Math.random().toString(36).substring(7),
        name: `${file.name} - Page ${i}`,
        url: dataUrl,
        base64: dataUrl.split(',')[1],
        mimeType: 'image/jpeg'
      });
    }
    return images;
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      Array.from(e.dataTransfer.files).forEach(processFile);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      Array.from(e.target.files).forEach(processFile);
    }
  };

  const removeFile = (id: string) => {
    setFiles(files.filter(f => f.id !== id));
  };

  const handleSubmit = () => {
    if (files.length === 0) return;
    const mapped = files.map(f => ({ dataUrl: f.url, base64: f.base64, mimeType: f.mimeType }));
    onFilesProcessed(mapped);
  };

  return (
    <div className={styles.container}>
      <div 
        className={`${styles.dropzone} ${dragActive ? styles.active : ''}`}
        onDragEnter={handleDrag}
        onDragLeave={handleDrag}
        onDragOver={handleDrag}
        onDrop={handleDrop}
        onClick={() => inputRef.current?.click()}
      >
        <UploadCloud size={48} className={styles.icon} />
        <p>Drag & Drop Answer Sheets (Images or PDF)</p>
        <span>or click to browse</span>
        <input 
          ref={inputRef} 
          type="file" 
          multiple 
          accept="image/*,application/pdf" 
          onChange={handleChange} 
          style={{ display: 'none' }} 
        />
      </div>

      {error && <div className={styles.error}>{error}</div>}

      {files.length > 0 && (
        <div className={styles.previewContainer}>
          <h3 className={styles.previewTitle}>Files Ready for Evaluation ({files.length})</h3>
          <div className={styles.fileList}>
            {files.map((file) => (
              <div key={file.id} className={styles.fileItem}>
                <div className={styles.fileIcon}>
                   <img src={file.url} alt={file.name} className={styles.thumbnail} />
                </div>
                <span className={styles.fileName}>{file.name}</span>
                <button 
                  className={styles.removeBtn} 
                  onClick={(e) => { e.stopPropagation(); removeFile(file.id); }}
                  disabled={isLoading}
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
          </div>
          <button 
            className="btn" 
            onClick={handleSubmit} 
            disabled={isLoading || files.length === 0}
            style={{ width: '100%', marginTop: '1rem' }}
          >
            {isLoading ? 'Processing with AI...' : 'Evaluate Answers'}
          </button>
        </div>
      )}
    </div>
  );
}
