import React from 'react';
// M&E has the exact same full read+remove blacklist management rights as
// Admin for this one feature, so this page reuses Admin's blacklist
// management component directly rather than re-implementing the same data
// fetching, add/remove/check-status logic a second time.
import BlacklistManagement from '../admin/PerformanceAnalytics';

const MEBlacklist: React.FC = () => <BlacklistManagement />;

export default MEBlacklist;
