'use client';

import { useState } from 'react';

interface TranslationDashboardProps {
  className?: string;
}

export default function TranslationDashboard({ className = '' }: TranslationDashboardProps): JSX.Element {
  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [processing, setProcessing] = useState(false);

  const handleDrag = (e: React.DragEvent<HTMLDivElement>): void => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      if (file.type === 'application/pdf') {
        setSelectedFile(file);
      } else {
        alert('Please select a PDF file');
      }
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>): void => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      if (file.type === 'application/pdf') {
        setSelectedFile(file);
      } else {
        alert('Please select a PDF file');
      }
    }
  };

  const handleTranslate = async (): Promise<void> => {
    if (!selectedFile) return;

    setProcessing(true);
    // TODO: Implement actual translation workflow
    // This will be connected to the agent orchestrator
    
    try {
      // Placeholder for translation process
      await new Promise(resolve => setTimeout(resolve, 2000));
      alert('Translation completed! (This is a placeholder)');
    } catch (error) {
      console.error('Translation failed:', error);
      alert('Translation failed. Please try again.');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className={`card ${className}`}>
      <h3 className="text-xl font-semibold text-gray-900 mb-6">Document Translation</h3>
      
      {/* File Upload Section */}
      <div className="space-y-6">
        <div
          className={`upload-zone ${dragActive ? 'dragover' : ''}`}
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
        >
          <div className="space-y-4">
            <div className="text-4xl text-gray-400">📄</div>
            <div>
              <p className="text-lg font-medium text-gray-900">
                Drop your PDF file here, or{' '}
                <label className="text-blue-600 hover:text-blue-700 cursor-pointer underline">
                  browse
                  <input
                    type="file"
                    accept=".pdf"
                    onChange={handleFileSelect}
                    className="hidden"
                  />
                </label>
              </p>
              <p className="text-sm text-gray-500 mt-2">
                Maximum file size: 50MB • Maximum pages: 50
              </p>
            </div>
          </div>
        </div>

        {/* Selected File Display */}
        {selectedFile && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="text-2xl">📄</div>
                <div>
                  <p className="font-medium text-gray-900">{selectedFile.name}</p>
                  <p className="text-sm text-gray-500">
                    {(selectedFile.size / 1024 / 1024).toFixed(2)} MB
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedFile(null)}
                className="text-gray-400 hover:text-gray-600"
              >
                <span className="sr-only">Remove file</span>
                ✕
              </button>
            </div>
          </div>
        )}

        {/* Translation Settings */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Source Language
            </label>
            <select className="input-field">
              <option value="en">English</option>
              <option value="zh-TW">Traditional Chinese</option>
              <option value="ar" disabled>Arabic (Coming Soon)</option>
              <option value="tr" disabled>Turkish (Coming Soon)</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Target Language
            </label>
            <select className="input-field">
              <option value="zh-TW">Traditional Chinese</option>
              <option value="en">English</option>
              <option value="ar" disabled>Arabic (Coming Soon)</option>
              <option value="tr" disabled>Turkish (Coming Soon)</option>
            </select>
          </div>
        </div>

        {/* Document Type */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Document Type
          </label>
          <select className="input-field">
            <option value="general">General</option>
            <option value="news">News Article</option>
            <option value="activity_record">Activity Record</option>
          </select>
        </div>

        {/* Translation Button */}
        <div className="flex justify-end">
          <button
            onClick={handleTranslate}
            disabled={!selectedFile || processing}
            className={`btn-primary flex items-center space-x-2 ${
              (!selectedFile || processing) ? 'opacity-50 cursor-not-allowed' : ''
            }`}
          >
            {processing && <div className="spinner"></div>}
            <span>{processing ? 'Processing...' : 'Start Translation'}</span>
          </button>
        </div>

        {/* Processing Status */}
        {processing && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <h4 className="font-medium text-blue-900 mb-3">Translation in Progress</h4>
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span>PDF Processing Agent</span>
                <span className="status-indicator status-processing">Processing</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span>Translation Memory Agent</span>
                <span className="status-indicator status-pending">Waiting</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span>Translation Coordinator</span>
                <span className="status-indicator status-pending">Waiting</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span>Quality Assurance Agent</span>
                <span className="status-indicator status-pending">Waiting</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span>Document Assembly Agent</span>
                <span className="status-indicator status-pending">Waiting</span>
              </div>
            </div>
            
            <div className="mt-4">
              <div className="progress-bar">
                <div className="progress-fill animate-pulse-slow" style={{ width: '20%' }}></div>
              </div>
              <p className="text-xs text-gray-500 mt-1">Processing phase 1 of 5...</p>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}