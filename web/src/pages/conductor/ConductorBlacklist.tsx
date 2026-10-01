import React from 'react';
// Conductors only need to check the blacklist, not manage it - same
// read-only screen every non-Admin/non-Monitoring role gets on phone.
import BlacklistReadOnly from '../shared/BlacklistReadOnly';

const ConductorBlacklist: React.FC = () => (
  <BlacklistReadOnly subtitle="Outsiders barred from the organization (read-only)" />
);

export default ConductorBlacklist;
