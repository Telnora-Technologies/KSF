import React from 'react';
import { AlertCircle } from 'lucide-react';

const EntryManagement: React.FC = () => {
  return (
    <div className="p-6 space-y-6 bg-white min-h-screen">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Entry Management</h1>
        <div className="mt-2">
          <h2 className="text-lg font-medium text-gray-900">Entry Records</h2>
          <p className="text-sm text-gray-600">Monitor gate entry &amp; exit events</p>
        </div>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-lg p-8 flex flex-col items-center text-center gap-3">
        <AlertCircle className="w-10 h-10 text-amber-500" />
        <h3 className="text-base font-semibold text-gray-900">Not available yet</h3>
        <p className="text-sm text-gray-600 max-w-md">
          Entry logs (badge scan grant/deny events) aren&apos;t tracked yet — this needs backend support that hasn&apos;t been built.
          For managing who holds an active badge or VIP pass, use Badge Management or VIP Pass Management instead.
        </p>
      </div>
    </div>
  );
};

export default EntryManagement;
