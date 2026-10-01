import React from 'react';
// Read-only view for QRF - this is the organisation's record book of
// outsiders barred from the premises, not a list of app users. QRF can
// check it but never add/remove entries from here (that stays Admin/
// Monitoring-only, see web/src/pages/admin/PerformanceAnalytics.tsx).
import BlacklistReadOnly from '../shared/BlacklistReadOnly';

const QRFBlacklist: React.FC = () => (
  <BlacklistReadOnly subtitle="Outsiders barred from the organization (read-only)" />
);

export default QRFBlacklist;
