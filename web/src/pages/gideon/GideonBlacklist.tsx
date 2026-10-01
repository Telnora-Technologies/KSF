import React from 'react';
// Gideon only needs to check the blacklist, not manage it - same read-only
// screen every non-Admin/non-Monitoring role gets on phone
// (frontend/src/utils/rolePermissions.ts's gideon.allowedScreens includes
// 'blacklist/index' - this page was missing entirely on web until now).
import BlacklistReadOnly from '../shared/BlacklistReadOnly';

const GideonBlacklist: React.FC = () => (
  <BlacklistReadOnly subtitle="Outsiders barred from the organization (read-only)" />
);

export default GideonBlacklist;
