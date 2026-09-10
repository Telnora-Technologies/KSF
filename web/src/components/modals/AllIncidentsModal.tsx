import React from 'react';
import { X, MapPin, User, Clock } from 'lucide-react';
import { ApiIncident } from '../../services/api';

interface AllIncidentsModalProps {
  incidents: ApiIncident[];
  onClose: () => void;
}

const AllIncidentsModal: React.FC<AllIncidentsModalProps> = ({ incidents, onClose }) => {
  const getSeverityStyles = (severity: string) => {
    switch (severity.toLowerCase()) {
      case 'critical': return 'bg-red-50 border-red-200 text-red-800';
      case 'moderate': return 'bg-orange-50 border-orange-200 text-orange-800';
      case 'minor': return 'bg-green-50 border-green-200 text-green-800';
      default: return 'bg-gray-50 border-gray-200 text-gray-800';
    }
  };

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-lg w-full max-w-3xl max-h-[85vh] flex flex-col">
        <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50">
          <h3 className="text-lg font-bold text-gray-900">Incident Activity Log</h3>
          <button onClick={onClose} className="text-gray-500 hover:text-gray-700">
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <div className="p-6 overflow-y-auto flex-1 space-y-4">
          {incidents.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <p>No incidents reported yet.</p>
            </div>
          ) : (
            incidents.map((incident) => (
              <div 
                key={incident.id} 
                className={`p-4 border rounded-lg ${getSeverityStyles(incident.severity)}`}
              >
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm uppercase px-2 py-0.5 bg-white/60 rounded border border-black/5">
                        {incident.severity}
                      </span>
                      <h4 className="font-bold text-sm uppercase">{incident.title || incident.type}</h4>
                      {incident.report_type && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 bg-white/60 rounded border border-black/5 uppercase tracking-wide">
                          {incident.report_type.replace(/_/g, ' ')}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center text-xs mt-1 opacity-80 gap-3">
                      <span className="flex items-center"><Clock className="w-3 h-3 mr-1"/> {new Date(incident.created_at).toLocaleString()}</span>
                      <span className="flex items-center"><MapPin className="w-3 h-3 mr-1"/> {incident.incident_location?.address || 'Unknown Location'}</span>
                    </div>
                  </div>
                  <span className="text-xs font-mono font-medium px-2 py-1 rounded bg-white/50 border border-black/5 uppercase">
                    {incident.status}
                  </span>
                </div>

                <p className="text-sm mt-2 font-medium opacity-90">{incident.description}</p>

                <div className="mt-3 pt-3 border-t border-black/5 text-xs opacity-75 flex items-center justify-between">
                  <div className="flex items-center">
                    <User className="w-3 h-3 mr-1" />
                    Reported by: {incident.creator?.user_name || 'System'}{incident.unit ? ` · ${incident.unit}` : ''}
                  </div>
                  {incident.assigned_to && <span>Assigned to ID: {incident.assigned_to}</span>}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default AllIncidentsModal;