import React from 'react';
import { AlertCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface EmergencyAlertButtonProps {
  /** The current role's base route, e.g. "/traffic-unit". */
  basePath: string;
}

// Mirrors frontend/src/features/shared/components/EmergencyAlertButton.tsx -
// a personal emergency alert for any field-response role whose dashboard
// has no other way to sound one. Routes to the same shared Emergency Push
// page every other field-response role already uses.
const EmergencyAlertButton: React.FC<EmergencyAlertButtonProps> = ({ basePath }) => {
  const navigate = useNavigate();
  return (
    <button
      onClick={() => navigate(`${basePath}?page=emergency-push`)}
      className="w-full flex items-center justify-center gap-2 py-3.5 rounded-lg bg-red-600 text-white font-extrabold text-sm tracking-wide hover:bg-red-700"
    >
      <AlertCircle className="w-5 h-5" /> EMERGENCY ALERT
    </button>
  );
};

export default EmergencyAlertButton;
