import React from 'react';
import OperationsLog from '../transport/OperationsLog';

// Covers M&E's 'transportReports' allowed screen. On the phone app,
// monitoring_evaluation's /transportReports route renders the exact same
// OperationsLogScreen transport roles use (frontend/app/(app)/transportReports.tsx
// -> src/features/transport/screens/OperationsLogScreen.tsx), so this wraps the
// same page. The phone's Alerts button opens the Transport alerts screen, which
// has no M&E web page, so it is hidden here; Message Dispatcher opens M&E chat.
const TransportReports: React.FC = () => (
  <div className="p-6">
    <OperationsLog chatPath="/m-and-e?page=chat" alertsPath={null} />
  </div>
);

export default TransportReports;
