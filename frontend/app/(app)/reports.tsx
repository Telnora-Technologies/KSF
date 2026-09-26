import React from 'react';
import { useSelector } from 'react-redux';
import { RootState } from '../../src/state/store';
import GideonIncidentScreen from '../../src/features/gideon/screens/IncidentScreen';
import TagIncidentScreen from '../../src/features/surveillance/screens/TagIncidentScreen';
import TrafficIncidentScreen from '../../src/features/traffic_unit/screens/TrafficIncidentScreen';
import CrowdControlReportScreen from '../../src/features/crowd_control/screens/ReportIncidentScreen';
import PlaceholderScreen from '../../src/features/shared/placeholder/PlaceholderScreen';
import IncidentTaggingScreen from '../../src/features/access_control/screens/IncidentTaggingScreen';
import AdminReportsScreen from '../../src/features/admin/screens/AdminReportsScreen';

export default function ReportsScreen() {
  const selectedRole = useSelector((state: RootState) => state.auth.selectedRole);

  switch (selectedRole) {
    case 'admin':
      return <AdminReportsScreen />;
    // C13c: M&E has the same blacklist authority as Admin (see C13b) but had
    // no report-review screen at all to reach the blacklist-link action from
    // - reusing Admin's screen rather than building a second one, since it
    // already hides Admin/Gideon-only actions (note/reassign/close) from M&E.
    case 'monitoring_evaluation':
      return <AdminReportsScreen />;
    case 'gideon':
      return <GideonIncidentScreen />;
    case 'surveillance':
      return <TagIncidentScreen />;
    case 'traffic_unit':
      return <TrafficIncidentScreen />;
    case 'crowd_control':
      return <CrowdControlReportScreen />;
    case 'quick_response':
      return <CrowdControlReportScreen />;
    case 'access_control':
      return <IncidentTaggingScreen />;
    default:
      return <PlaceholderScreen />;
  }
}
