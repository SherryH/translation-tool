import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Multi-Agent Translation System',
  description: 'Advanced PDF translation system with intelligent caching and multi-agent coordination',
  keywords: ['translation', 'PDF', 'multi-agent', 'AI', 'document processing'],
  authors: [{ name: 'Translation System Team' }],
  robots: 'noindex, nofollow', // Private tool
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}): JSX.Element {
  return (
    <html lang="en">
      <body className={inter.className}>
        <div className="min-h-screen bg-gray-50">
          <header className="bg-white shadow-sm border-b">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="flex justify-between items-center py-4">
                <h1 className="text-2xl font-bold text-gray-900">
                  Multi-Agent Translation System
                </h1>
                <div className="text-sm text-gray-500">
                  MVP1 - Development Mode
                </div>
              </div>
            </div>
          </header>
          
          <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            {children}
          </main>
          
          <footer className="bg-white border-t mt-auto">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
              <div className="text-center text-sm text-gray-500">
                Multi-Agent Translation System - Powered by Claude Code
              </div>
            </div>
          </footer>
        </div>
      </body>
    </html>
  );
}