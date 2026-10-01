import React from 'react';
// Read-only record book of outsiders barred from the organization.
// Gideon's view of this is also read-only (project_blacklist_meaning /
// project_gideon_operation_only) - surveillance gets the same treatment:
// view only, no add/remove actions wired up here.
import BlacklistReadOnly from '../shared/BlacklistReadOnly';

const Blacklist: React.FC = () => (
  <BlacklistReadOnly subtitle="Outsiders barred from the organization (read-only)" />
);

export default Blacklist;
