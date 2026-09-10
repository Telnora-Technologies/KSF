import React, { useState, useEffect, useRef } from 'react';
import {
  LogOut, Menu, Bot,
  Siren, Camera, Tag, Megaphone,
  Play, Pause, Eye, Download, Grid3x3 as Grid3X3,
  FileText, Send, Loader2, RefreshCcw, ChevronDown, ChevronUp
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import Button from '../components/ui/Button';
import { userApi, aiApi, incidentApi, ApiTrainingMaterial, ApiIncident } from '../services/api';
import ReportIncidentModal from '../components/modals/ReportIncidentModal';
import AllResourcesModal from '../components/modals/AllResourcesModal';
import AllIncidentsModal from '../components/modals/AllIncidentsModal';
import BroadcastModal from '../components/modals/BroadcastModal';
import AIChatWidget from '../components/AIChatWidget';
import NotificationBell from '../components/notifications/NotificationBell';
import UnitSwitcher from '../components/units/UnitSwitcher';
import RoleSwitcher from '../components/layout/RoleSwitcher';

// --- PLACEHOLDER CAMERAS ---
const MOCK_CAMERAS = [
  { id: '1', name: 'Main Entrance', location: 'Gate A', status: 'online', timestamp: '14:32:01' },
  { id: '2', name: 'Lobby', location: 'Building 1', status: 'online', timestamp: '14:32:02' },
  { id: '3', name: 'Corridor A', location: 'Floor 1', status: 'online', timestamp: '14:32:01' },
  { id: '4', name: 'Parking Lot', location: 'Zone B', status: 'offline', timestamp: 'OFFLINE' },
  { id: '5', name: 'Server Room', location: 'Basement', status: 'online', timestamp: '14:32:04' },
  { id: '6', name: 'Rear Exit', location: 'Gate C', status: 'online', timestamp: '14:32:01' },
  { id: '7', name: 'Roof Access', location: 'Roof', status: 'online', timestamp: '14:32:02' },
  { id: '8', name: 'Cafeteria', location: 'Floor 2', status: 'online', timestamp: '14:32:05' },
  { id: '9', name: 'Elevator 1', location: 'Lobby', status: 'online', timestamp: '14:32:03' },
  { id: '10', name: 'Perimeter N', location: 'Fence', status: 'online', timestamp: '14:32:01' },
];

const Dashboard: React.FC = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [compactGrid, setCompactGrid] = useState(false);
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [showAiAssistant, setShowAiAssistant] = useState(false);
  const [showMoreTools, setShowMoreTools] = useState(false);
  const { logout, user } = useAuth();

  // --- Modals State ---
  const [isIncidentModalOpen, setIsIncidentModalOpen] = useState(false);
  const [incidentPrefill, setIncidentPrefill] = useState('');
  const [isResourcesModalOpen, setIsResourcesModalOpen] = useState(false);
  const [isBroadcastModalOpen, setIsBroadcastModalOpen] = useState(false);
  const [isActivityLogModalOpen, setIsActivityLogModalOpen] = useState(false);

  // --- Data State ---
  const [trainingResources, setTrainingResources] = useState<ApiTrainingMaterial[]>([]);
  const [incidents, setIncidents] = useState<ApiIncident[]>([]);
  const [isExporting, setIsExporting] = useState(false);
  
  // --- AI Chat State ---
  const [aiQuery, setAiQuery] = useState('');
  const [aiHistory, setAiHistory] = useState<{role: 'user' | 'ai', text: string}[]>([
    { role: 'ai', text: "System check complete. All systems nominal." }
  ]);
  const [aiLoading, setAiLoading] = useState(false);
  const aiScrollRef = useRef<HTMLDivElement>(null);

  // --- Fetch Resources & Incidents on Mount ---
  const fetchDashboardData = async () => {
    try {
      // Fetch Training Resources
      const resourcesRes = await userApi.getTrainingMaterials();
      if (resourcesRes.success && Array.isArray(resourcesRes.data)) {
        setTrainingResources(resourcesRes.data);
      }

      // Fetch Live Incidents
      const incidentsRes = await incidentApi.getIncidents();
      if (incidentsRes.success && Array.isArray(incidentsRes.data)) {
        // Sort by newest first
        const sortedIncidents = incidentsRes.data.sort((a, b) => 
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
        );
        setIncidents(sortedIncidents);
      }
    } catch (e) {
      console.error("Failed to load dashboard data", e);
    }
  };

  useEffect(() => {
    fetchDashboardData();
    // Optional: Poll for new incidents every 30 seconds
    const interval = setInterval(fetchDashboardData, 30000);
    return () => clearInterval(interval);
  }, []);

  // Scroll AI chat
  useEffect(() => {
    if (aiScrollRef.current) {
      aiScrollRef.current.scrollTop = aiScrollRef.current.scrollHeight;
    }
  }, [aiHistory]);

  const handleOpenIncident = (type: string = '') => {
    setIncidentPrefill(type);
    setIsIncidentModalOpen(true);
  };

  const handleAiSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!aiQuery.trim()) return;

    const userQ = aiQuery;
    setAiHistory(prev => [...prev, { role: 'user', text: userQ }]);
    setAiQuery('');
    setAiLoading(true);

    try {
      const res = await aiApi.query(userQ);
      const answer = res.success ? res.data.answer : "I couldn't process that request.";
      setAiHistory(prev => [...prev, { role: 'ai', text: answer }]);
    } catch (e) {
      setAiHistory(prev => [...prev, { role: 'ai', text: "Connection error. Please check your network." }]);
    } finally {
      setAiLoading(false);
    }
  };

  const handleExportLogs = async () => {
    setIsExporting(true);
    try {
      const res = await incidentApi.getIncidents();
      if (res.success && Array.isArray(res.data)) {
        const jsonString = `data:text/json;chatset=utf-8,${encodeURIComponent(
          JSON.stringify(res.data, null, 2)
        )}`;
        const link = document.createElement("a");
        link.href = jsonString;
        link.download = `incident_report_${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
      } else {
        alert("No logs available to export.");
      }
    } catch (e: any) {
      alert(`Export failed: ${e.message}`);
    } finally {
      setIsExporting(false);
    }
  };

  const getResourceIcon = (type: string) => {
    switch(type) {
      case 'video': return <Play className="w-4 h-4 text-green-400" />;
      case 'document': return <FileText className="w-4 h-4 text-blue-400" />;
      default: return <FileText className="w-4 h-4 text-white" />;
    }
  };

  const getSeverityStyles = (severity: string) => {
    switch(severity.toLowerCase()) {
      case 'critical': return 'bg-red-50 border-red-500 text-red-800';
      case 'moderate': return 'bg-orange-50 border-orange-500 text-orange-800';
      case 'minor': return 'bg-green-50 border-green-500 text-green-800';
      default: return 'bg-gray-50 border-gray-400 text-gray-800';
    }
  };

  return (
    <div className="h-screen bg-gray-900 flex flex-col overflow-hidden">
      {/* --- HEADER --- */}
      <header className="bg-black border-b border-gray-800 shadow-sm h-16 flex-shrink-0 z-20">
        <div className="flex items-center justify-between h-full px-6">
          <div className="flex items-center space-x-4">
            <Button variant="ghost" size="sm" onClick={() => setSidebarOpen(!sidebarOpen)} className="lg:hidden text-white">
              <Menu className="w-5 h-5" />
            </Button>
            <div className="w-8 h-8 bg-cover bg-center rounded-md" style={{ backgroundImage: 'url(/logoksf.png)' }} />
            <div>
              <h1 className="text-lg font-bold text-white tracking-wide" style={{ fontFamily: 'Poppins' }}>Koinonia Security Force</h1>
              <p className="text-xs text-gray-400 hidden sm:block">Surveillance Dashboard</p>
            </div>
          </div>
          
          <div className="flex items-center space-x-4">
            <div className="hidden md:flex items-center space-x-4 text-xs text-gray-400 font-mono">
              <span>OP: {user?.firstName} {user?.lastName}</span>
              <span>SHIFT: 14:30 - 22:30</span>
            </div>
            
            <UnitSwitcher dark />
            <RoleSwitcher dark />
            <NotificationBell dark />

            <Button onClick={logout} className="bg-red-600 hover:bg-red-700 text-white text-xs h-8">
                <LogOut className="w-3 h-3 mr-2" /> End Shift
            </Button>
          </div>
        </div>
      </header>

      {/* --- MAIN LAYOUT (Independent Scrolling Columns) --- */}
      <div className="flex-1 flex overflow-hidden relative">
        
        {/* --- LEFT SIDEBAR (Controls) --- */}
        <aside className={`w-80 bg-white border-r border-gray-300 flex-shrink-0 flex flex-col overflow-y-auto transition-transform duration-300 absolute lg:relative z-10 h-full ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
          <div className="flex flex-col min-h-full">
            {/* AI Alerts (Placeholder) */}
            <div className="border-b border-gray-200 p-4">
              <div className="flex items-center space-x-2 mb-3">
                <Bot className="w-5 h-5 text-gray-700" />
                <h3 className="font-bold text-gray-800">AI Alerts</h3>
              </div>
              <div className="space-y-2">
                <div className="bg-red-50 border-l-4 border-red-600 p-3 rounded-r">
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-bold text-red-700">Level 3</span>
                    <span className="text-gray-500">14:45</span>
                  </div>
                  <p className="text-sm text-gray-800">Unattended bag detected - Gate C</p>
                </div>
                <div className="bg-yellow-50 border-l-4 border-yellow-500 p-3 rounded-r">
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-bold text-yellow-700">Level 2</span>
                    <span className="text-gray-500">14:42</span>
                  </div>
                  <p className="text-sm text-gray-800">Crowd clustering - Main Entrance</p>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div className="border-b border-gray-200 p-4">
              <h3 className="text-sm font-bold text-gray-500 uppercase mb-3">Quick Actions</h3>
              <div className="grid grid-cols-2 gap-2">
                <button 
                    onClick={() => handleOpenIncident('QRF Alert')}
                    className="flex flex-col items-center justify-center p-3 bg-red-600 text-white rounded hover:bg-red-700 transition"
                >
                  <Siren className="w-5 h-5 mb-1" />
                  <span className="text-xs font-bold">Alert QRF</span>
                </button>
                <button 
                    onClick={() => handleOpenIncident('Surveillance Capture')}
                    className="flex flex-col items-center justify-center p-3 bg-blue-600 text-white rounded hover:bg-blue-700 transition"
                >
                  <Camera className="w-5 h-5 mb-1" />
                  <span className="text-xs font-bold">Capture</span>
                </button>
                <button
                    onClick={() => handleOpenIncident('Tagged Event')}
                    className="flex flex-col items-center justify-center p-3 bg-yellow-600 text-white rounded hover:bg-yellow-700 transition"
                >
                  <Tag className="w-5 h-5 mb-1" />
                  <span className="text-xs font-bold">Tag Event</span>
                </button>
                <button 
                    onClick={() => setIsBroadcastModalOpen(true)}
                    className="flex flex-col items-center justify-center p-3 bg-green-600 text-white rounded hover:bg-green-700 transition"
                >
                  <Megaphone className="w-5 h-5 mb-1" />
                  <span className="text-xs font-bold">Broadcast</span>
                </button>
              </div>
            </div>

            {/* Incident Tagging */}
            <div className="border-b border-gray-200 p-4">
              <h3 className="text-sm font-bold text-gray-500 uppercase mb-3">Incident Tagging</h3>
              <div className="space-y-2">
                {[
                  { label: 'Suspicious Behavior', color: 'bg-gray-700', icon: 'bg-orange-500' },
                  { label: 'Unattended Object', color: 'bg-gray-700', icon: 'bg-red-500' },
                  { label: 'Disturbance', color: 'bg-gray-700', icon: 'bg-yellow-500' },
                  { label: 'Unauthorized Entry', color: 'bg-gray-700', icon: 'bg-purple-500' },
                ].map((tag) => (
                  <button 
                    key={tag.label}
                    onClick={() => handleOpenIncident(tag.label)}
                    className="w-full flex items-center p-2 bg-gray-100 hover:bg-gray-200 rounded text-gray-800 transition"
                  >
                    <div className={`w-3 h-3 ${tag.icon} rounded-full mr-3`}></div>
                    <span className="text-sm font-medium">{tag.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Communications */}
            {/* <div className="border-b border-gray-200 p-4">
              <h3 className="text-sm font-bold text-gray-500 uppercase mb-3">Communications</h3>
              <div className="space-y-2">
                <button className="w-full flex items-center justify-center p-2 bg-blue-50 text-blue-700 border border-blue-200 rounded hover:bg-blue-100">
                  <Radio className="w-4 h-4 mr-2" />
                  <span className="text-sm font-bold">Push to Talk</span>
                </button>
                <button className="w-full flex items-center justify-center p-2 bg-purple-50 text-purple-700 border border-purple-200 rounded hover:bg-purple-100">
                  <Phone className="w-4 h-4 mr-2" />
                  <span className="text-sm font-bold">Call Admin</span>
                </button>
              </div>
            </div> */}

            {/* AI Assistant (collapsed by default to reduce clutter) */}
            <div className="mt-auto p-4 bg-gray-50 border-t border-gray-200">
                <button
                  onClick={() => setShowAiAssistant(v => !v)}
                  className="w-full flex items-center justify-between space-x-2"
                >
                  <span className="flex items-center space-x-2">
                    <Bot className="w-4 h-4 text-green-600" />
                    <span className="text-xs font-bold text-gray-700 uppercase">AI Assistant</span>
                  </span>
                  {showAiAssistant ? <ChevronUp className="w-4 h-4 text-gray-500" /> : <ChevronDown className="w-4 h-4 text-gray-500" />}
                </button>

                {showAiAssistant && (
                  <div className="mt-2">
                    <div ref={aiScrollRef} className="bg-white border border-gray-200 rounded p-2 mb-2 h-40 overflow-y-auto text-xs space-y-2">
                    {aiHistory.map((msg, idx) => (
                        <div key={idx} className={`${msg.role === 'ai' ? 'text-gray-600' : 'text-blue-600 font-medium text-right'}`}>
                        {msg.role === 'ai' && <span className="font-bold text-green-600 mr-1">AI:</span>}
                        {msg.text}
                        </div>
                    ))}
                    {aiLoading && <div className="text-gray-400 italic">Processing...</div>}
                    </div>

                    <form onSubmit={handleAiSubmit} className="flex relative">
                    <input
                        type="text"
                        value={aiQuery}
                        onChange={e => setAiQuery(e.target.value)}
                        disabled={aiLoading}
                        placeholder="Ask system data..."
                        className="flex-1 text-xs px-2 py-2 bg-white border border-gray-300 rounded-l focus:outline-none focus:border-blue-500"
                    />
                    <button type="submit" disabled={aiLoading} className="bg-blue-600 text-white px-3 rounded-r hover:bg-blue-700 disabled:opacity-50">
                        {aiLoading ? <Loader2 className="w-3 h-3 animate-spin"/> : <Send className="w-3 h-3" />}
                    </button>
                    </form>
                  </div>
                )}
            </div>
          </div>
        </aside>

        {/* --- CENTER (Camera Grid) --- */}
        <main className="flex-1 bg-gray-900 p-2 overflow-y-auto flex flex-col">
          <div className="flex justify-between items-center mb-2 px-2 flex-shrink-0">
            <h2 className="text-white text-sm font-mono uppercase tracking-wider">Live Camera Grid</h2>
            <div className="flex space-x-2">
              <button
                onClick={() => setCompactGrid(v => !v)}
                className={`text-xs px-3 py-1 rounded border flex items-center ${compactGrid ? 'bg-blue-600 text-white border-blue-600' : 'bg-gray-800 text-gray-300 border-gray-700 hover:bg-gray-700'}`}
              >
                <Grid3X3 className="w-3 h-3 mr-1" /> {compactGrid ? 'Full Grid' : '5x5 Grid'}
              </button>
              <button
                onClick={() => setPriorityOnly(v => !v)}
                className={`text-xs px-3 py-1 rounded flex items-center ${priorityOnly ? 'bg-red-600 text-white' : 'bg-blue-600 text-white hover:bg-blue-700'}`}
              >
                <Eye className="w-3 h-3 mr-1" /> {priorityOnly ? 'Showing: Attention Needed' : 'Priority'}
              </button>
            </div>
          </div>

          <div className={`grid gap-2 content-start ${compactGrid ? 'grid-cols-2 md:grid-cols-3' : 'grid-cols-2 md:grid-cols-5'}`}>
            {(priorityOnly ? MOCK_CAMERAS.filter(c => c.status === 'offline') : MOCK_CAMERAS).map((cam) => (
              <div key={cam.id} className={`relative bg-black aspect-[3/4] md:aspect-[9/16] rounded border ${cam.status === 'offline' ? 'border-red-900' : 'border-gray-800'} overflow-hidden group`}>
                {/* Mock Feed Content */}
                <div className="absolute inset-0 flex items-center justify-center">
                  {cam.status === 'offline' ? (
                    <div className="text-center">
                      <Pause className="w-8 h-8 text-gray-600 mx-auto mb-2" />
                      <span className="text-xs text-red-500 font-mono">SIGNAL LOST</span>
                    </div>
                  ) : (
                    <div className="text-gray-800 opacity-20 text-4xl font-bold select-none">{cam.id}</div>
                  )}
                </div>
                
                {/* Overlays */}
                <div className="absolute top-2 left-2 bg-black/50 px-1.5 py-0.5 rounded text-[10px] text-white font-mono flex items-center">
                  <div className={`w-1.5 h-1.5 rounded-full mr-1.5 ${cam.status === 'offline' ? 'bg-red-500' : 'bg-green-500 animate-pulse'}`}></div>
                  {cam.name}
                </div>
                <div className="absolute bottom-2 left-2 bg-black/50 px-1.5 py-0.5 rounded text-[10px] text-gray-300 font-mono">
                  {cam.timestamp}
                </div>
              </div>
            ))}
          </div>
        </main>

        {/* --- RIGHT SIDEBAR (Info) --- */}
        <aside className="w-72 bg-white border-l border-gray-300 hidden xl:flex flex-col z-10 overflow-y-auto">
          <div className="flex flex-col min-h-full">
            {/* Venue Map */}
            <div className="p-4 border-b border-gray-200">
                <h3 className="text-sm font-bold text-gray-500 uppercase mb-3">Venue Map</h3>
                <div className="aspect-video bg-gray-100 rounded border border-gray-200 relative overflow-hidden flex items-center justify-center">
                    <div className="w-3/4 h-3/4 border-2 border-gray-300 rounded flex items-center justify-center">
                        <span className="text-xs text-gray-400">Main Hall</span>
                    </div>
                    <div className="absolute top-2 right-2 w-2 h-2 bg-red-500 rounded-full animate-ping"></div>
                    <div className="absolute bottom-4 left-4 w-2 h-2 bg-green-500 rounded-full"></div>
                </div>
            </div>

            {/* Activity Log (Real Data) */}
            <div className="p-4 border-b border-gray-200">
                <div className="flex justify-between items-center mb-3">
                    <h3 className="text-sm font-bold text-gray-500 uppercase">Activity Log</h3>
                    <button 
                    onClick={fetchDashboardData} 
                    className="text-gray-400 hover:text-gray-600" 
                    title="Refresh"
                    >
                    <RefreshCcw className="w-3 h-3"/>
                    </button>
                </div>
                
                <div className="space-y-2 mb-3">
                {incidents.length === 0 ? (
                    <p className="text-xs text-gray-400 italic text-center py-4">No incidents reported recently.</p>
                ) : (
                    incidents.slice(0, 5).map((incident) => (
                    <div key={incident.id} className={`p-2 rounded border-l-2 ${getSeverityStyles(incident.severity)}`}>
                        <div className="flex justify-between text-xs mb-1">
                        <span className="font-bold opacity-80">{new Date(incident.created_at).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</span>
                        <span className="uppercase text-[10px] font-bold">{incident.severity}</span>
                        </div>
                        <p className="text-xs font-medium">{incident.type}</p>
                        <p className="text-[10px] opacity-70 truncate">{incident.description}</p>
                    </div>
                    ))
                )}
                </div>
                
                <button 
                    onClick={() => setIsActivityLogModalOpen(true)}
                    className="w-full p-2 text-xs text-blue-600 hover:bg-blue-50 rounded text-center border border-dashed border-blue-300"
                >
                See All Activities
                </button>
            </div>

            {/* Report Incident stays prominent (core action) */}
            <div className="p-4 border-b border-gray-200">
                <button
                    onClick={() => handleOpenIncident()}
                    className="w-full flex items-center justify-center p-2 bg-red-600 text-white rounded hover:bg-red-700 text-xs font-medium"
                >
                    <FileText className="w-3 h-3 mr-2" /> Report Incident
                </button>
            </div>

            {/* More Tools (Data Capture + Training & SOPs, collapsed by default) */}
            <div className="p-4">
                <button
                  onClick={() => setShowMoreTools(v => !v)}
                  className="w-full flex items-center justify-between mb-3"
                >
                  <h3 className="text-sm font-bold text-gray-500 uppercase">More Tools</h3>
                  {showMoreTools ? <ChevronUp className="w-4 h-4 text-gray-500" /> : <ChevronDown className="w-4 h-4 text-gray-500" />}
                </button>

                {showMoreTools && (
                  <>
                    <h4 className="text-xs font-bold text-gray-400 uppercase mb-2">Data Capture</h4>
                    <div className="space-y-2 mb-4">
                    <button
                        onClick={() => handleOpenIncident('Screenshot Capture')}
                        className="w-full flex items-center justify-center p-2 bg-blue-600 text-white rounded hover:bg-blue-700 text-xs font-medium"
                    >
                        <Camera className="w-3 h-3 mr-2" /> Screenshot
                    </button>
                    <button
                        onClick={() => handleOpenIncident('Video Clip Capture')}
                        className="w-full flex items-center justify-center p-2 bg-purple-600 text-white rounded hover:bg-purple-700 text-xs font-medium"
                    >
                        <Play className="w-3 h-3 mr-2" /> Video Clip (2min)
                    </button>
                    <button
                        onClick={handleExportLogs}
                        disabled={isExporting}
                        className="w-full flex items-center justify-center p-2 bg-green-600 text-white rounded hover:bg-green-700 text-xs font-medium disabled:opacity-50"
                    >
                        {isExporting ? <Loader2 className="w-3 h-3 animate-spin"/> : <Download className="w-3 h-3 mr-2" />}
                        Export Logs
                    </button>
                    </div>

                    <h4 className="text-xs font-bold text-gray-400 uppercase mb-2">Training & SOPs</h4>
                    <div className="space-y-2">
                    {trainingResources.slice(0, 3).map((res) => (
                        <button
                            key={res.id}
                            onClick={() => alert(`${res.title}\n\n${res.message}`)}
                            className="w-full flex items-center justify-start p-2 bg-gray-100 hover:bg-gray-200 rounded text-gray-800 text-xs text-left truncate"
                        >
                        <div className="w-6 flex-shrink-0">{getResourceIcon(res.type)}</div>
                        <span className="truncate">{res.title}</span>
                        </button>
                    ))}
                    <button
                        onClick={() => setIsResourcesModalOpen(true)}
                        className="w-full p-2 text-xs text-blue-600 hover:bg-blue-50 rounded text-center border border-dashed border-blue-300 mt-2"
                    >
                        See More Resources
                    </button>
                    </div>
                  </>
                )}
            </div>
          </div>
        </aside>
      </div>

      {/* --- MODALS --- */}
      {isIncidentModalOpen && (
        <ReportIncidentModal 
          onClose={() => {
            setIsIncidentModalOpen(false);
            fetchDashboardData(); 
          }} 
          prefilledType={incidentPrefill} 
        />
      )}

      {isResourcesModalOpen && (
        <AllResourcesModal 
          resources={trainingResources} 
          onClose={() => setIsResourcesModalOpen(false)} 
        />
      )}

      {isActivityLogModalOpen && (
        <AllIncidentsModal 
          incidents={incidents}
          onClose={() => setIsActivityLogModalOpen(false)}
        />
      )}

      {isBroadcastModalOpen && (
        <BroadcastModal onClose={() => setIsBroadcastModalOpen(false)} />
      )}

      {/* Optional: The Floating AI Widget can still exist for quick access */}
      <AIChatWidget />

    </div>
  );
};

export default Dashboard;