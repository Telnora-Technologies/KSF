import React from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';

// Building blocks that mirror the phone's shared dashboard components
// (AppHeader, StatCard, DashboardSection, ActionGrid, ActionRow) so every
// role's web dashboard is made of the same pieces as its phone screen.

export const PageHeader: React.FC<{ title: string; subtitle: string; Icon: LucideIcon }> = ({ title, subtitle, Icon }) => (
  <div className="flex items-center gap-4">
    <span className="w-12 h-12 rounded-full bg-indigo-100 flex items-center justify-center flex-shrink-0">
      <Icon className="w-6 h-6 text-indigo-600" />
    </span>
    <div>
      <h1 className="text-2xl font-bold text-gray-900">{title}</h1>
      <p className="text-xs font-semibold tracking-widest text-gray-500 uppercase">{subtitle}</p>
    </div>
  </div>
);

export const StatBox: React.FC<{ value: string | number; label: string; color: string }> = ({ value, label, color }) => (
  <div className="rounded-xl text-white p-5 text-center shadow-sm" style={{ backgroundColor: color }}>
    <div className="text-4xl font-extrabold">{value}</div>
    <div className="text-sm font-bold mt-1">{label}</div>
  </div>
);

export const StatRow: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className={`grid gap-3 ${React.Children.count(children) === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>{children}</div>
);

export const Section: React.FC<{ title: string; action?: React.ReactNode; children: React.ReactNode }> = ({ title, action, children }) => (
  <section className="space-y-3">
    <div className="flex items-baseline justify-between">
      <h2 className="text-xl font-extrabold text-gray-900">{title}</h2>
      {action}
    </div>
    {children}
  </section>
);

export interface TileItem {
  title: string;
  subtitle: string;
  Icon: LucideIcon;
  color: string;
  onClick: () => void;
  tour?: string; // data-tour marker for the interactive tutor
}

export const TileGrid: React.FC<{ items: TileItem[] }> = ({ items }) => (
  <div className="grid grid-cols-2 gap-4">
    {items.map(({ title, subtitle, Icon, color, onClick, tour }) => (
      <button key={title} onClick={onClick} data-tour={tour} aria-label={`${title} - ${subtitle}`}
        className="text-left bg-white rounded-2xl border border-gray-200 p-5 shadow-sm hover:shadow-md hover:border-gray-300 transition">
        <span className="w-12 h-12 rounded-xl flex items-center justify-center mb-4" style={{ backgroundColor: color }}>
          <Icon className="w-6 h-6 text-white" />
        </span>
        <span className="block text-base font-bold text-gray-900">{title}</span>
        <span className="block text-sm text-gray-500 mt-0.5">{subtitle}</span>
      </button>
    ))}
  </div>
);

export const RowList: React.FC<{ items: TileItem[] }> = ({ items }) => (
  <div className="space-y-3">
    {items.map(({ title, subtitle, Icon, color, onClick, tour }) => (
      <button key={title} onClick={onClick} data-tour={tour} aria-label={`${title} - ${subtitle}`}
        className="w-full flex items-center gap-4 text-left bg-white rounded-2xl border border-gray-200 p-4 shadow-sm hover:shadow-md hover:border-gray-300 transition">
        <span className="w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0" style={{ backgroundColor: color }}>
          <Icon className="w-6 h-6 text-white" />
        </span>
        <span className="flex-1 min-w-0">
          <span className="block text-base font-bold text-gray-900">{title}</span>
          <span className="block text-sm text-gray-500">{subtitle}</span>
        </span>
        <ChevronRight className="w-5 h-5 text-gray-400 flex-shrink-0" />
      </button>
    ))}
  </div>
);

export const COLORS = {
  info: '#3B82F6',
  success: '#10B981',
  warning: '#F59E0B',
  error: '#EF4444',
  violet: '#8B5CF6',
  slate: '#64748B',
};
export const STAT = { info: '#2563EB', success: '#0C7A52', warning: '#B45309', error: '#9B2C2C' };