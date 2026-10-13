import React from 'react';
import SecretariatDashboard from './SecretariatDashboard';
import SecretariatMeetings from './SecretariatMeetings';
import SecretariatMinutes from './SecretariatMinutes';
import SecretariatActions from './SecretariatActions';
import SecretariatLetters from './SecretariatLetters';
import SecretariatNotices from './SecretariatNotices';
import SecretariatRegister from './SecretariatRegister';
import SecretariatLibrary from './SecretariatLibrary';
import SecretariatOperationFile from './SecretariatOperationFile';
import SecretariatAttendance from './SecretariatAttendance';
import SecretariatMatters from './SecretariatMatters';

export const SECRETARIAT_PAGES = ['dashboard', 'meetings', 'minutes', 'actions', 'letters', 'notices', 'register', 'library', 'operation-file', 'attendance', 'matters'];

// One switch for the Secretariat screens. The Secretary's own section and the Admin section both use it, so the
// Admin sees exactly the same pages (and is the one who approves letters).
const SecretariatPages: React.FC<{ page: string }> = ({ page }) => {
  switch (page) {
    case 'meetings': return <SecretariatMeetings />;
    case 'minutes': return <SecretariatMinutes />;
    case 'actions': return <SecretariatActions />;
    case 'letters': return <SecretariatLetters />;
    case 'notices': return <SecretariatNotices />;
    case 'register': return <SecretariatRegister />;
    case 'library': return <SecretariatLibrary />;
    case 'attendance': return <SecretariatAttendance />;
    case 'matters': return <SecretariatMatters />;
    case 'operation-file': return <SecretariatOperationFile />;
    default: return <SecretariatDashboard />;
  }
};

export default SecretariatPages;
