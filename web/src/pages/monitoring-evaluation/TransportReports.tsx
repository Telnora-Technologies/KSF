import React from 'react';
import OperationsLog from '../transport/OperationsLog';

// Covers M&E's 'transportReports' allowed screen. On the phone app,
// monitoring_evaluation's /transportReports route renders the exact same
// OperationsLogScreen transport roles use (frontend/app/(app)/transportReports.tsx
// -> src/features/transport/screens/OperationsLogScreen.tsx) - it's already a
// read-only activity log with no edit/create/delete controls at all, so the
// web equivalent is reused as-is rather than duplicated.
const TransportReports: React.FC = () => (
  <div className="p-6">
    <OperationsLog />
  </div>
);

export default TransportReports;
