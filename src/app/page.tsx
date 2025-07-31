import { Metadata } from 'next';
import TranslationDashboard from '@/components/TranslationDashboard';

export const metadata: Metadata = {
  title: 'Translation Dashboard - Multi-Agent Translation System',
  description: 'Upload and translate PDF documents using our intelligent multi-agent system',
};

export default function HomePage(): JSX.Element {
  return (
    <div className="space-y-8">
      {/* Welcome Section */}
      <div className="card">
        <h2 className="text-3xl font-bold text-gray-900 mb-4">
          Welcome to the Multi-Agent Translation System
        </h2>
        <p className="text-lg text-gray-600 mb-4">
          Advanced PDF translation powered by intelligent agents with cost-optimized caching
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-6">
          <div className="text-center">
            <div className="text-2xl font-bold text-blue-600">🤖</div>
            <h3 className="font-semibold text-gray-900 mt-2">Multi-Agent</h3>
            <p className="text-sm text-gray-600">5 specialized agents working in coordination</p>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-green-600">💰</div>
            <h3 className="font-semibold text-gray-900 mt-2">Cost Optimized</h3>
            <p className="text-sm text-gray-600">&lt;$10/month with 60%+ cache hit rate</p>
          </div>
          <div className="text-center">
            <div className="text-2xl font-bold text-purple-600">⚡</div>
            <h3 className="font-semibold text-gray-900 mt-2">Fast Processing</h3>
            <p className="text-sm text-gray-600">&lt;5 minutes for 30-page documents</p>
          </div>
        </div>
      </div>

      {/* System Status */}
      <div className="card">
        <h3 className="text-xl font-semibold text-gray-900 mb-4">System Status</h3>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="metric-card">
            <div className="metric-value text-green-600">Online</div>
            <div className="metric-label">System Status</div>
          </div>
          <div className="metric-card">
            <div className="metric-value">5/5</div>
            <div className="metric-label">Agents Ready</div>
          </div>
          <div className="metric-card">
            <div className="metric-value">0%</div>
            <div className="metric-label">Budget Used</div>
          </div>
          <div className="metric-card">
            <div className="metric-value">0</div>
            <div className="metric-label">Documents Processed</div>
          </div>
        </div>
      </div>

      {/* Translation Dashboard */}
      <TranslationDashboard />

      {/* Feature Overview */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="card">
          <h3 className="text-xl font-semibold text-gray-900 mb-4">Supported Languages</h3>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span>English ↔ Traditional Chinese</span>
              <span className="status-indicator status-completed">Active</span>
            </div>
            <div className="flex items-center justify-between">
              <span>English ↔ Arabic</span>
              <span className="status-indicator status-pending">Coming Soon</span>
            </div>
            <div className="flex items-center justify-between">
              <span>English ↔ Turkish</span>
              <span className="status-indicator status-pending">Coming Soon</span>
            </div>
          </div>
        </div>

        <div className="card">
          <h3 className="text-xl font-semibold text-gray-900 mb-4">Agent Status</h3>
          <div className="space-y-2">
            <div className="agent-status agent-idle">
              <div className="w-2 h-2 bg-gray-400 rounded-full"></div>
              <span>PDF Processing Agent</span>
            </div>
            <div className="agent-status agent-idle">
              <div className="w-2 h-2 bg-gray-400 rounded-full"></div>
              <span>Translation Memory Agent</span>
            </div>
            <div className="agent-status agent-idle">
              <div className="w-2 h-2 bg-gray-400 rounded-full"></div>
              <span>Translation Coordinator</span>
            </div>
            <div className="agent-status agent-idle">
              <div className="w-2 h-2 bg-gray-400 rounded-full"></div>
              <span>Quality Assurance Agent</span>
            </div>
            <div className="agent-status agent-idle">
              <div className="w-2 h-2 bg-gray-400 rounded-full"></div>
              <span>Document Assembly Agent</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}