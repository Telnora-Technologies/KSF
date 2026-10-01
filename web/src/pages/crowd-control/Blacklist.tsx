import React from 'react';
// Crowd Control only needs to check the blacklist, not manage it - same
// read-only screen every non-Admin/non-Monitoring role gets on phone.
import BlacklistReadOnly from '../shared/BlacklistReadOnly';

const Blacklist: React.FC = () => (
  <BlacklistReadOnly subtitle="Outsiders barred from the organization (read-only)" />
);

export default Blacklist;
