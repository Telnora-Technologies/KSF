import React, { useState, useEffect } from 'react';
import {
  AlertTriangle,
  Plus,
  Filter,
  Download,
  Search,
  X,
  Grid3x3 as Grid3X3,
  List,
  Clock,
  CheckCircle,
  AlertCircle,
  Eye,
  Save,
  Loader2,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { incidentApi, adminApi, ApiIncident, ApiUser } from '../../services/api';
import Input from '../../components/ui/Input';
import IncidentDetailModal from '../../components/modals/IncidentDetailModal'; // Import the new modal
import { exportToCsv } from '../../utils/exportCsv';

// Helper to format date
const formatDate = (dateString: string) => {
  try {
    const date = new Date(dateString);
    return date.toLocaleString();
  } catch (e) {
    return dateString;
  }
};

const IncidentManagement: React.FC = () => {
  // State for the active page, default to 'All Incidents'
  const [activePage, setActivePage] = useState<string>('All Incidents');
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [selectedIncidents, setSelectedIncidents] = useState<number[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'all' | 'critical' | 'moderate' | 'minor'>('all');
  const [exporting, setExporting] = useState(false);
  // Two read-only views the backend has always supported (Admin/M&E-only
  // aggregate signals) that web never exposed at all (I-riskpatterns,
  // I-escalations).
  const [riskReport, setRiskReport] = useState<{ rising_zones: any[]; repeat_subjects: any[] } | null>(null);
  const [loadingRiskReport, setLoadingRiskReport] = useState(false);
  const [escalatedIncidents, setEscalatedIncidents] = useState<ApiIncident[]>([]);
  const [loadingEscalations, setLoadingEscalations] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [bulkActionsOpen, setBulkActionsOpen] = useState(false);

  // Data state
  const [allIncidents, setAllIncidents] = useState<ApiIncident[]>([]);
  const [filteredIncidents, setFilteredIncidents] = useState<ApiIncident[]>([]);
  const [allUsers, setAllUsers] = useState<ApiUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create Modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  
  // Detail/Edit Modal state
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [selectedIncident, setSelectedIncident] = useState<ApiIncident | null>(null);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newIncident, setNewIncident] = useState({
    description: '',
    severity: 'moderate',
    type: '',
    address: '',
    region: '',
    media_urls: '',
    assigned_to: '',
  });
  
  // State for dynamic counts
  const [incidentCounts, setIncidentCounts] = useState({
    active: 0,
    resolved: 0,
    critical: 0,
    moderate: 0,
    minor: 0,
  });

  // Fetch all incidents and users on mount
  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [incidentResponse, usersResponse] = await Promise.all([
        incidentApi.getIncidents(),
        adminApi.getAllUsers(),
      ]);

      if (incidentResponse.success && Array.isArray(incidentResponse.data)) {
        setAllIncidents(incidentResponse.data);
      } else {
        setError('Failed to fetch incidents.');
        setAllIncidents([]);
      }

      if (usersResponse.success && Array.isArray(usersResponse.data)) {
        setAllUsers(usersResponse.data);
      } else {
        setAllUsers([]);
      }
    } catch (err: any) {
      setError(err.message || 'An error occurred while fetching data.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  useEffect(() => {
    if (activePage === 'Risk Patterns') {
      setLoadingRiskReport(true);
      incidentApi.getRecurringRiskPatterns()
        .then(res => { if (res.success) setRiskReport(res.data); })
        .finally(() => setLoadingRiskReport(false));
    } else if (activePage === 'Escalations') {
      setLoadingEscalations(true);
      incidentApi.getIncidentEscalations()
        .then(res => { if (res.success) setEscalatedIncidents(res.data); })
        .finally(() => setLoadingEscalations(false));
    }
  }, [activePage]);

  const handleExport = async () => {
    setExporting(true);
    setError(null);
    try {
      const res = await incidentApi.exportIncidents(severityFilter !== 'all' ? { severity: severityFilter } : {});
      if (!res.success) throw new Error((res as any).message || 'Failed to export incidents.');
      exportToCsv('incidents', res.data.map(i => ({
        id: i.id, code: i.incident_code, type: i.type, severity: i.severity, status: i.status,
        description: i.description, location: i.incident_location?.address || '', created_at: i.created_at,
      })));
    } catch (err: any) {
      setError(err.message || 'Failed to export incidents.');
    } finally {
      setExporting(false);
    }
  };

  // Effect to filter incidents based on activePage
  useEffect(() => {
    let filtered = allIncidents;
    const lowerCasePage = activePage.toLowerCase();

    if (lowerCasePage === 'all incidents') {
      filtered = allIncidents;
    } else if (lowerCasePage === 'active') {
        // Real backend statuses only (pkg/incident/usecase): Open/In
        // Progress/Resolved/Closed - 'investigating'/'pending' were never
        // real values, so nothing could ever match them (I-filters).
        filtered = allIncidents.filter(inc => ['open', 'in progress'].includes(inc.status.toLowerCase()));
    } else if (lowerCasePage === 'resolved') {
        filtered = allIncidents.filter(inc => ['resolved', 'closed'].includes(inc.status.toLowerCase()));
    } else if (lowerCasePage === 'critical') {
        filtered = allIncidents.filter(inc => inc.severity.toLowerCase() === 'critical');
    } else if (lowerCasePage === 'moderate') {
        filtered = allIncidents.filter(inc => inc.severity.toLowerCase() === 'moderate');
    } else if (lowerCasePage === 'minor') {
        filtered = allIncidents.filter(inc => inc.severity.toLowerCase() === 'minor');
    }

    if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        filtered = filtered.filter(inc =>
            inc.type.toLowerCase().includes(q) ||
            inc.description.toLowerCase().includes(q) ||
            inc.incident_code?.toLowerCase().includes(q) ||
            inc.incident_location?.address?.toLowerCase().includes(q)
        );
    }

    if (severityFilter !== 'all') {
        filtered = filtered.filter(inc => inc.severity.toLowerCase() === severityFilter);
    }

    setFilteredIncidents(filtered);
    
    // Update counts
    setIncidentCounts({
        active: allIncidents.filter(inc => ['open', 'in progress'].includes(inc.status.toLowerCase())).length,
        resolved: allIncidents.filter(inc => ['resolved', 'closed'].includes(inc.status.toLowerCase())).length,
        critical: allIncidents.filter(inc => inc.severity.toLowerCase() === 'critical').length,
        moderate: allIncidents.filter(inc => inc.severity.toLowerCase() === 'moderate').length,
        minor: allIncidents.filter(inc => inc.severity.toLowerCase() === 'minor').length,
    });

  }, [activePage, allIncidents, searchTerm, severityFilter]);


  // Sidebar items
  const sidebarItems = [
    { title: 'All Incidents', icon: List, count: allIncidents.length },
    { title: 'Active', icon: AlertCircle, count: incidentCounts.active },
    { title: 'Resolved', icon: CheckCircle, count: incidentCounts.resolved },
    { title: 'Critical', icon: AlertTriangle, count: incidentCounts.critical, severityColor: 'bg-red-500' },
    { title: 'Moderate', icon: AlertTriangle, count: incidentCounts.moderate, severityColor: 'bg-orange-500' },
    { title: 'Minor', icon: AlertTriangle, count: incidentCounts.minor, severityColor: 'bg-green-500' },
    { title: 'Escalations', icon: AlertTriangle, count: escalatedIncidents.length },
    { title: 'Risk Patterns', icon: Eye, count: 0 },
  ];

  const getSeverityClasses = (severity: string): string => {
    switch (severity.toLowerCase()) {
      case 'critical': return 'text-red-700 bg-red-100 border-red-200';
      case 'moderate': return 'text-orange-700 bg-orange-100 border-orange-200';
      case 'minor': return 'text-green-700 bg-green-100 border-green-200';
      default: return 'text-gray-700 bg-gray-100 border-gray-200';
    }
  };

   const getStatusIcon = (status: string) => {
    switch (status.toLowerCase()) {
      case 'open': return <AlertCircle className="w-4 h-4 text-red-600" />;
      case 'in progress': return <Clock className="w-4 h-4 text-yellow-600" />;
      case 'investigating': return <Eye className="w-4 h-4 text-blue-600" />;
      case 'pending': return <Clock className="w-4 h-4 text-gray-500" />;
      case 'closed': return <CheckCircle className="w-4 h-4 text-green-600" />;
      default: return <AlertCircle className="w-4 h-4 text-gray-500" />;
    }
  };


  const toggleIncidentSelection = (incidentId: number) => {
    setSelectedIncidents(prev =>
      prev.includes(incidentId)
        ? prev.filter(id => id !== incidentId)
        : [...prev, incidentId]
    );
  };

  const deselectAll = () => {
    setSelectedIncidents([]);
  };

  const handleBulkStatusUpdate = async (status: 'Open' | 'Closed') => {
    setBulkActionsOpen(false);
    try {
      await Promise.all(selectedIncidents.map(id => incidentApi.updateIncidentStatus(id, { status })));
      await fetchData();
      setSelectedIncidents([]);
    } catch (err) {
      alert('Failed to update some incidents. Please try again.');
    }
  };
  
  const handleModalInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
      const { name, value } = e.target;
      setNewIncident(prev => ({ ...prev, [name]: value }));
  };
  
  const handleIncidentSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      setIsSubmitting(true);
      setError(null);
      
      try {
          const incidentData = {
              description: newIncident.description,
              severity: newIncident.severity as 'critical' | 'moderate' | 'minor',
              type: newIncident.type,
              incident_location: {
                  address: newIncident.address,
                  region: newIncident.region,
              },
              media_urls: newIncident.media_urls,
          };
          
          const assignedToId = newIncident.assigned_to ? Number(newIncident.assigned_to) : undefined;
          
          const response = await incidentApi.reportIncident(incidentData, assignedToId);
          
          if (response.success) {
              setIsModalOpen(false);
              setNewIncident({
                description: '',
                severity: 'moderate',
                type: '',
                address: '',
                region: '',
                media_urls: '',
                assigned_to: '',
              });
              fetchData();
          } else {
              throw new Error('Failed to report incident.');
          }
          
      } catch (err: any) {
          setError(err.message || 'An error occurred.');
      } finally {
          setIsSubmitting(false);
      }
  };

  const openDetail = (incident: ApiIncident) => {
      setSelectedIncident(incident);
      setIsDetailModalOpen(true);
  };

  const renderMainContent = () => {
      const currentPageInfo = sidebarItems.find(item => item.title === activePage);
      const HeaderIcon = currentPageInfo?.icon || AlertTriangle;
      const headerTitle = currentPageInfo?.title || "Incident Management";

      if (activePage === 'Risk Patterns') {
        return (
          <>
            <div className="flex items-center space-x-3 mb-6">
              <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><Eye className="w-5 h-5 text-gray-600" /></div>
              <h1 className="text-2xl font-bold text-gray-900">Recurring Risk Patterns</h1>
            </div>
            {loadingRiskReport ? (
              <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-500" /></div>
            ) : (
              <div className="space-y-6">
                <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-4">
                  <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3">Rising Zones (last 14 days)</h3>
                  {!riskReport?.rising_zones?.length ? (
                    <p className="text-sm text-gray-500 italic">No rising zones detected.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <div className="min-w-[500px] divide-y divide-gray-200">
                        {riskReport.rising_zones.map((z: any, i: number) => (
                          <div key={i} className="grid grid-cols-4 gap-4 py-2 text-sm">
                            <div className="font-medium text-gray-900">{z.region}</div>
                            <div className="text-gray-600">This week: {z.current_week_count}</div>
                            <div className="text-gray-600">Last week: {z.previous_week_count}</div>
                            <div className="text-gray-600">Total (14d): {z.total_last_14_days}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-4">
                  <h3 className="text-sm font-bold text-gray-900 uppercase tracking-wider mb-3">Repeat Subjects (last 30 days)</h3>
                  {!riskReport?.repeat_subjects?.length ? (
                    <p className="text-sm text-gray-500 italic">No repeat subjects detected.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <div className="min-w-[500px] divide-y divide-gray-200">
                        {riskReport.repeat_subjects.map((s: any, i: number) => (
                          <div key={i} className="grid grid-cols-3 gap-4 py-2 text-sm">
                            <div className="font-medium text-gray-900 capitalize">{s.subject_type}: {s.subject}</div>
                            <div className="text-gray-600">Seen {s.count} times</div>
                            <div className="text-gray-600">Incidents: {(s.incident_ids || []).join(', ')}</div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        );
      }

      if (activePage === 'Escalations') {
        return (
          <>
            <div className="flex items-center space-x-3 mb-6">
              <div className="w-8 h-8 bg-red-100 rounded-lg flex items-center justify-center"><AlertTriangle className="w-5 h-5 text-red-600" /></div>
              <h1 className="text-2xl font-bold text-gray-900">Escalated (Critical) Incidents</h1>
            </div>
            {loadingEscalations ? (
              <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin text-gray-500" /></div>
            ) : (
              <div className="bg-white rounded-lg border border-gray-200 shadow-sm divide-y divide-gray-200">
                {escalatedIncidents.length === 0 ? (
                  <p className="text-sm text-gray-500 italic p-6 text-center">No escalated incidents.</p>
                ) : escalatedIncidents.map(inc => (
                  <div key={inc.id} className="p-4 flex items-center justify-between hover:bg-gray-50 cursor-pointer" onClick={() => { setSelectedIncident(inc); setIsDetailModalOpen(true); }}>
                    <div>
                      <div className="font-medium text-gray-900">{inc.type} <span className="text-xs font-mono text-gray-500 ml-2">{inc.incident_code}</span></div>
                      <div className="text-sm text-gray-600">{inc.incident_location?.address}</div>
                    </div>
                    <div className="text-xs text-gray-500">{new Date(inc.created_at).toLocaleString()}</div>
                  </div>
                ))}
              </div>
            )}
          </>
        );
      }

      return (
             <>
                 {/* Header */}
                 <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
                 <div className="flex items-center space-x-3">
                     <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${
                            activePage === 'Critical' ? 'bg-red-100 text-red-600' :
                            activePage === 'Moderate' ? 'bg-orange-100 text-orange-600' :
                            activePage === 'Minor' ? 'bg-green-100 text-green-600' :
                            activePage === 'Active' ? 'bg-blue-100 text-blue-600' :
                            activePage === 'Resolved' ? 'bg-green-100 text-green-600' :
                            'bg-gray-100 text-gray-600'
                        }`}>
                     <HeaderIcon className="w-5 h-5" />
                     </div>
                     <h1 className="text-2xl font-bold text-gray-900">{headerTitle}</h1>
                 </div>
                 <div className="flex flex-wrap items-center gap-3">
                     <Button
                        className="bg-gray-900 hover:bg-gray-700 text-white"
                        onClick={() => setIsModalOpen(true)}
                    >
                     <Plus className="w-4 h-4 mr-2" />
                     New Incident
                     </Button>
                     <div className="relative">
                       <Button variant="outline" className="text-gray-700 border-gray-300 " onClick={() => setFilterOpen(v => !v)}>
                       <Filter className="w-4 h-4 mr-2" />
                       Filter {severityFilter !== 'all' && `(${severityFilter})`}
                       </Button>
                       {filterOpen && (
                         <div className="absolute right-0 mt-2 w-44 bg-white rounded-lg border border-gray-200 shadow-lg z-50 overflow-hidden">
                           {(['all', 'critical', 'moderate', 'minor'] as const).map(s => (
                             <button
                               key={s}
                               className={`w-full text-left px-4 py-2 text-sm capitalize hover:bg-gray-50 ${severityFilter === s ? 'text-gray-900 font-semibold' : 'text-gray-600'}`}
                               onClick={() => { setSeverityFilter(s); setFilterOpen(false); }}
                             >
                               {s === 'all' ? 'All Severities' : s}
                             </button>
                           ))}
                         </div>
                       )}
                     </div>
                     <Button
                       variant="outline"
                       className="text-gray-700 border-gray-300 "
                       disabled={exporting}
                       onClick={handleExport}
                     >
                     {exporting ? <Loader2 className="w-4 h-4 mr-2 animate-spin" /> : <Download className="w-4 h-4 mr-2" />}
                     Export
                     </Button>
                 </div>
                 </div>

                 {/* Search and Controls */}
                 <div className="flex items-center justify-between mb-6">
                 <div className="flex items-center space-x-4">
                     <div className="relative">
                     <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
                     <input
                         type="text"
                         placeholder="Search incident logs..."
                         value={searchTerm}
                         onChange={(e) => setSearchTerm(e.target.value)}
                         className="w-80 pl-10 pr-4 py-2 bg-white border border-gray-300 rounded-lg text-gray-900 placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
                     />
                     </div>
                     {selectedIncidents.length > 0 && (
                     <div className="flex items-center space-x-3">
                         <span className="text-sm text-gray-700">
                         {selectedIncidents.length} incidents selected
                         </span>
                         <Button size="sm" variant="ghost" onClick={deselectAll} className="text-gray-600 hover:text-gray-900">
                         <X className="w-4 h-4 mr-1" />
                         Deselect all
                         </Button>
                         <div className="relative">
                           <Button size="sm" className="bg-gray-800 hover:bg-gray-700 text-white" onClick={() => setBulkActionsOpen(v => !v)}>
                           Bulk Actions
                           </Button>
                           {bulkActionsOpen && (
                             <div className="absolute right-0 mt-2 w-48 bg-white rounded-lg border border-gray-200 shadow-lg z-50 overflow-hidden">
                               <button
                                 className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                                 onClick={() => handleBulkStatusUpdate('Closed')}
                               >
                                 Mark as Closed
                               </button>
                               <button
                                 className="w-full text-left px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
                                 onClick={() => handleBulkStatusUpdate('Open')}
                               >
                                 Mark as Open
                               </button>
                             </div>
                           )}
                         </div>
                     </div>
                     )}
                 </div>
                 <div className="flex items-center space-x-2">
                     <Button
                     size="sm"
                     variant={viewMode === 'list' ? 'secondary' : 'ghost'}
                     onClick={() => setViewMode('list')}
                     className={viewMode === 'list' ? 'bg-gray-200 text-gray-900' : 'text-gray-600 hover:bg-gray-100'}
                     >
                     <List className="w-4 h-4" />
                     </Button>
                     <Button
                     size="sm"
                     variant={viewMode === 'grid' ? 'secondary' : 'ghost'}
                     onClick={() => setViewMode('grid')}
                      className={viewMode === 'grid' ? 'bg-gray-200 text-gray-900' : 'text-gray-600 hover:bg-gray-100'}
                     >
                     <Grid3X3 className="w-4 h-4" />
                     </Button>
                 </div>
                 </div>
                 
                 {loading ? (
                    <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>
                 ) : error ? (
                    <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>
                 ) : (
                     <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
                      <div className={viewMode === 'list' ? 'overflow-x-auto' : ''}>
                       <div className={viewMode === 'list' ? 'min-w-[800px]' : ''}>
                        {/* Table Header (List View Only) */}
                        {viewMode === 'list' && (
                            <div className="grid grid-cols-7 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700 items-center">
                                <div className="flex items-center col-span-1">
                                    <input type="checkbox" className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"/>
                                </div>
                                <div className="col-span-2">Incident Details</div>
                                <div className="col-span-1">Severity</div>
                                <div className="col-span-1">Assigned To</div>
                                <div className="col-span-1">Reported</div>
                                <div className="col-span-1 text-right">Actions</div>
                            </div>
                        )}

                        <div className={viewMode === 'grid' ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-4' : 'divide-y divide-gray-200'}>
                            {filteredIncidents.length === 0 ? (
                                <p className="p-4 text-gray-500 col-span-full text-center">No logs matching search criteria</p>
                            ) : (
                                filteredIncidents.map((incident) => {
                                const assignee = allUsers.find(u => u.id === incident.assigned_to);
                                return (
                                <div
                                    key={incident.id}
                                    className={`p-4 transition-colors ${viewMode === 'list' ? 'grid grid-cols-7 gap-4 items-center hover:bg-gray-50' : 'bg-white border border-gray-200 rounded-lg shadow-sm hover:shadow-md'}`}
                                >
                                    <div className={`flex items-center ${viewMode === 'list' ? 'col-span-1' : 'mb-2'}`}>
                                        <input
                                            type="checkbox"
                                            checked={selectedIncidents.includes(incident.id)}
                                            onChange={() => toggleIncidentSelection(incident.id)}
                                            className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
                                        />
                                    </div>

                                    <div className={viewMode === 'list' ? 'col-span-2' : 'mb-2'}>
                                        <div className="flex items-center space-x-2 mb-1">
                                            {getStatusIcon(incident.status)}
                                            <h3 className="text-sm font-semibold text-gray-900 truncate" title={incident.description}>
                                                {incident.incident_code}
                                            </h3>
                                        </div>
                                        <p className="text-xs text-gray-600 line-clamp-2">{incident.description}</p>
                                        <div className="mt-1 text-xs text-gray-400 capitalize">{incident.type}</div>
                                    </div>

                                    <div className={viewMode === 'list' ? 'col-span-1 flex items-center' : 'mb-2'}>
                                        <div className={`px-2 py-1 rounded text-xs font-medium border inline-block uppercase ${getSeverityClasses(incident.severity)}`}>
                                            {incident.severity}
                                        </div>
                                    </div>

                                    <div className={viewMode === 'list' ? 'col-span-1 flex items-center' : 'mb-2'}>
                                        <span className={`text-xs ${assignee ? 'text-gray-900 font-medium' : 'text-gray-400 italic'}`}>
                                            {assignee ? `${assignee.firstname} ${assignee.lastname}` : 'Unassigned'}
                                        </span>
                                    </div>

                                    <div className={viewMode === 'list' ? 'col-span-1 flex items-center text-xs text-gray-500' : 'text-xs text-gray-500 mb-3'}>
                                        <div className="flex flex-col">
                                            <span>{formatDate(incident.created_at)}</span>
                                        </div>
                                    </div>

                                    <div className={`flex items-center space-x-1 ${viewMode === 'list' ? 'col-span-1 justify-end' : 'mt-2 border-t border-gray-200 pt-2'}`}>
                                        <Button 
                                            size="sm" 
                                            variant="ghost" 
                                            className="w-8 h-8 p-0 text-gray-600 hover:text-blue-600 hover:bg-blue-50" 
                                            title="View & Edit Details"
                                            onClick={() => openDetail(incident)}
                                        >
                                            <Eye className="w-4 h-4" />
                                        </Button>
                                    </div>
                                </div>
                                );
                            })
                            )}
                        </div>
                       </div>
                      </div>

                        <div className="flex items-center justify-between px-4 py-3 border-t border-gray-200">
                            <div className="text-sm text-gray-600">
                                Showing {filteredIncidents.length} of {allIncidents.length} incidents
                            </div>
                        </div>
                     </div>
                 )}
             </>
          );
  };

  return (
    <div className="flex flex-col lg:flex-row h-full bg-gray-50 overflow-hidden">
      {/* Mobile tab bar - the vertical sidebar below doesn't fit a phone width */}
      <div className="lg:hidden flex-shrink-0 border-b border-gray-200 bg-white overflow-x-auto">
        <div className="flex gap-1 p-2 min-w-max">
          {sidebarItems.map((item, index) => (
            <button
              key={index}
              onClick={() => setActivePage(item.title)}
              className={`flex items-center space-x-2 px-3 py-2 rounded-lg text-left transition-colors whitespace-nowrap ${
                activePage === item.title
                  ? 'bg-gray-100 text-gray-900 font-medium'
                  : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
              }`}
            >
              <span className="text-sm">{item.title}</span>
              {item.count !== null && (
                <span className="text-xs bg-gray-200 text-gray-600 px-2 py-0.5 rounded-full">
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      <div className="hidden lg:block w-64 bg-white border-r border-gray-200 p-4 flex-shrink-0 overflow-y-auto">
        <div className="mb-6">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">OVERVIEW</div>
          <div className="space-y-1">
            {sidebarItems.slice(0, 4).map((item, index) => (
              <button
                key={index}
                 onClick={() => setActivePage(item.title)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title
                    ? 'bg-gray-100 text-gray-900 font-medium'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <div className="flex items-center space-x-3">
                  <item.icon className="w-4 h-4" />
                  <span className="text-sm">{item.title}</span>
                </div>
                {item.count !== null && (
                  <span className="text-xs bg-gray-200 text-gray-600 px-2 py-0.5 rounded-full">
                    {item.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="mb-6">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">SEVERITY</div>
          <div className="space-y-1">
            {sidebarItems.slice(4, 7).map((item, index) => ( 
               <button
                key={index}
                onClick={() => setActivePage(item.title)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title
                    ? 'bg-gray-100 text-gray-900 font-medium'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <div className="flex items-center space-x-3">
                   <div className={`w-2 h-2 rounded-full ${item.severityColor || 'bg-gray-400'}`}></div>
                  <span className="text-sm">{item.title}</span>
                </div>
                 {item.count !== null && (
                      <span className="text-xs bg-gray-200 text-gray-600 px-2 py-0.5 rounded-full">
                        {item.count}
                      </span>
                 )}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="flex-1 p-6 overflow-y-auto">
        {renderMainContent()}
      </div>
      
      {/* New Incident Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-lg mx-auto max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Report New Incident</h3>
              <Button variant="ghost" size="sm" onClick={() => setIsModalOpen(false)}>
                <X className="w-4 h-4" />
              </Button>
            </div>
            {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
            <form onSubmit={handleIncidentSubmit} className="space-y-4">
              <Input
              className="bg-white border-gray-300 text-gray-900" label="Type (e.g., Fire, Theft)" name="type" value={newIncident.type} onChange={handleModalInputChange} required />
              <div className="grid grid-cols-2 gap-4">
                <Input
              className="bg-white border-gray-300 text-gray-900" label="Location Address" name="address" value={newIncident.address} onChange={handleModalInputChange} required />
                <Input
              className="bg-white border-gray-300 text-gray-900" label="Region (e.g., Abj)" name="region" value={newIncident.region} onChange={handleModalInputChange} required />
              </div>
              <div>
                <label htmlFor="severity" className="block text-sm font-medium text-gray-700 mb-1">Severity</label>
                <select id="severity" name="severity" value={newIncident.severity} onChange={handleModalInputChange} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm outline-none">
                  <option value="minor">Minor</option>
                  <option value="moderate">Moderate</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <div>
                <label htmlFor="assigned_to" className="block text-sm font-medium text-gray-700 mb-1">Assign To (Optional)</label>
                <select id="assigned_to" name="assigned_to" value={newIncident.assigned_to} onChange={handleModalInputChange} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm outline-none">
                  <option value="">Assign to QRF (Default)</option>
                  {allUsers.map(user => (
                    <option key={user.id} value={user.id}>{user.firstname} {user.lastname} ({user.user_name})</option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="description" className="block text-sm font-medium text-gray-700 mb-1">Description</label>
                <textarea id="description" name="description" rows={3} value={newIncident.description} onChange={handleModalInputChange} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm outline-none" required />
              </div>
              <div>
                <label htmlFor="media_urls" className="block text-sm font-medium text-gray-700 mb-1">Media (Paste base64 string)</label>
                <textarea id="media_urls" name="media_urls" rows={2} placeholder="data:image/png;base64,..." value={newIncident.media_urls} onChange={handleModalInputChange} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm outline-none" />
              </div>
              <div className="mt-6 flex justify-end space-x-3">
                <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Report Incident
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Incident Detail Modal */}
      {isDetailModalOpen && selectedIncident && (
        <IncidentDetailModal
          incident={selectedIncident}
          onClose={() => setIsDetailModalOpen(false)}
          onUpdate={() => {
            fetchData();
            setIsDetailModalOpen(false);
          }}
        />
      )}
    </div>
  );
};

export default IncidentManagement;