import React, { useState, useEffect } from 'react';
import {
  Camera,
  Plus,
  Settings,
  BarChart3,
  AlertTriangle,
  Users,
  Database,
  UserPlus,
  Eye,
  Shield,
  Maximize2,
  User,
  Clock,
  TrendingUp,
  Activity,
  X,
  Loader2,
  Save,
  CheckCircle,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  operationsApi,
  adminApi,
  ApiZone,
  ApiOtherUser,
} from '../../services/api';
import { ApiAlert, ApiCamera } from '../../types'; // Using types for mock data

// Helper component for Toggles
const ToggleSwitch: React.FC<{ enabled: boolean; onChange: (enabled: boolean) => void }> = ({ enabled, onChange }) => (
  <button
    type="button"
    className={`relative inline-flex h-6 w-11 flex-shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2 ${
      enabled ? 'bg-blue-600' : 'bg-gray-200'
    }`}
    onClick={() => onChange(!enabled)}
  >
    <span
      className={`inline-block h-5 w-5 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
        enabled ? 'translate-x-5' : 'translate-x-0'
      }`}
    />
  </button>
);


const FacialRecognition: React.FC = () => {
  const [activePage, setActivePage] = useState<string>('Live Camera Feed');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // API Data State
  const [zones, setZones] = useState<ApiZone[]>([]);
  const [faceDatabase, setFaceDatabase] = useState<ApiOtherUser[]>([]);
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalContent, setModalContent] = useState<'enroll' | 'createZone' | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Form State
  const [newFaceData, setNewFaceData] = useState({ name: '', identity: '', contact: '', tag: 'VIP' as 'VIP' | 'regular', photo: '' });
  const [newZoneData, setNewZoneData] = useState({ name: '', zone: '', address: '', longitude: 0, latitude: 0, is_restricted: false });

  // --- MOCK DATA FOR PLACEHOLDERS ---
  // (Used because /surveillance endpoints are 404)
  const mockStats = [
    { title: 'Active Cameras', value: '24', subtitle: '2 cameras added today', icon: Camera },
    { title: 'Faces in Database', value: '1,847', subtitle: '15 new faces enrolled', icon: Database },
    { title: 'Recognition Accuracy', value: '97.8%', subtitle: '0.3% improvement', icon: TrendingUp },
    { title: 'Alerts Today', value: '12', subtitle: '4 fewer than yesterday', icon: AlertTriangle },
  ];

  const mockCameras: ApiCamera[] = [
    { id: 'cam01', name: 'Cam 01', location: 'Main Entrance', status: 'online', lastUpdated: '1:21:17 AM' },
    { id: 'cam02', name: 'Cam 02', location: 'Gate C', status: 'online', lastUpdated: '1:21:16 AM' },
    { id: 'cam03', name: 'Cam 03', location: 'Parking A', status: 'online', lastUpdated: '1:21:15 AM' },
    { id: 'cam04', name: 'Cam 04', location: 'Offline', status: 'offline', lastUpdated: '1:15:10 AM' }
  ];

  const mockAlerts: ApiAlert[] = [
    { id: '1', level: 3, title: 'Unrecognized Person', description: 'Unrecognized person detected in restricted Zone A.', location: 'Zone A', timestamp: new Date().toISOString(), status: 'active' },
    { id: '2', level: 2, title: 'VIP Arrived', description: 'John Smith detected at Main Entrance.', location: 'Main Entrance', timestamp: new Date(Date.now() - 300000).toISOString(), status: 'active' },
  ];
  
  const mockRecentRecognitions = [
    { id: 1, name: 'John Smith', location: 'Main Entrance', time: '2 min ago', status: 'recognized' },
    { id: 2, name: 'Unknown Person', location: 'Side Entrance', time: '8 min ago', status: 'unknown' },
  ];
  // --- END OF MOCK DATA ---

  const sidebarItems = [
    { title: 'Live Camera Feed', icon: Camera },
    { title: 'Recognition Stats', icon: BarChart3 },
    { title: 'Alert Dashboard', icon: AlertTriangle },
    { title: 'Camera Settings', icon: Settings },
    { title: 'Recognition Engine', icon: Activity },
    { title: 'Security Zones', icon: Shield },
    { title: 'Face Database', icon: Database },
    { title: 'Enrollment', icon: UserPlus },
    { title: 'Recognition Log', icon: Eye },
  ];

  // Fetch data based on the active page
  useEffect(() => {
    const fetchData = async () => {
      setLoading(true);
      setError(null);
      try {
        switch (activePage) {
          case 'Live Camera Feed':
          case 'Alert Dashboard':
          case 'Recognition Stats':
          case 'Camera Settings':
          case 'Recognition Engine':
          case 'Recognition Log':
            // Per user request, these are placeholders and don't fetch data
            break; 
          case 'Security Zones':
            const zoneResponse = await operationsApi.getAllZones();
            if (zoneResponse.success) setZones(zoneResponse.data);
            else throw new Error('Failed to fetch zones');
            break;
          case 'Face Database':
            const faceResponse = await adminApi.getAllSpecialUsers();
            if (faceResponse.success) setFaceDatabase(faceResponse.data);
            else throw new Error('Failed to fetch face database');
            break;
          case 'Enrollment':
            // No data to fetch, just shows a form
            break;
        }
      } catch (err: any) {
        setError(err.message || 'Failed to load data.');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [activePage]);

  // --- API Handlers ---

  const handleZoneToggle = async (zone: ApiZone) => {
    // Optimistically update UI
    setZones(zones.map(z => z.id === zone.id ? { ...z, is_restricted: !z.is_restricted } : z));
    try {
      await operationsApi.makeZoneRestrictedOrNot(zone.id, { restrict: !zone.is_restricted });
    } catch (err: any) {
      setError(`Failed to update zone: ${err.message}`);
      // Revert UI on failure
      setZones(zones.map(z => z.id === zone.id ? { ...z, is_restricted: zone.is_restricted } : z));
    }
  };
  
  const handleZoneSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const response = await operationsApi.createZone(newZoneData);
      if (response.success) {
        setZones([...zones, response.data]);
        setIsModalOpen(false);
        setNewZoneData({ name: '', zone: '', address: '', longitude: 0, latitude: 0, is_restricted: false });
      } else {
        throw new Error('Failed to create zone.');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleEnrollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const response = await adminApi.createNonWorkforceUser(newFaceData);
      if (response.success) {
        setIsModalOpen(false);
        setNewFaceData({ name: '', identity: '', contact: '', tag: 'VIP', photo: '' });
        // Switch to face database to see the new entry
        setActivePage('Face Database');
      } else {
        throw new Error('Failed to enroll face.');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const getStatusDot = (status: string) => (status === 'recognized' ? 'bg-green-500' : 'bg-yellow-500');

  // --- Render Functions for Each Page ---

  const renderLiveCameraFeed = () => (
      <>
        {/* Header */}
        <div className="flex items-center justify-between mb-6">
          <div className="flex items-center space-x-3">
            <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><Camera className="w-5 h-5 text-gray-900" /></div>
            <h1 className="text-2xl font-bold text-gray-900">Facial Recognition Dashboard</h1>
          </div>
          <div className="flex items-center space-x-3">
            <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => { setActivePage('Enrollment'); }}>
              <Plus className="w-4 h-4 mr-2" /> Add Face
            </Button>
            <Button variant="outline" className="text-gray-700 border-gray-300 hover:bg-gray-50" onClick={() => setActivePage('Camera Settings')}>
              Settings
            </Button>
          </div>
        </div>

        {/* Stats Grid (Mock) */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
          {mockStats.map((stat, index) => (
            <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-4">
                <div className="text-sm text-gray-600">{stat.title}</div>
                <stat.icon className="w-5 h-5 text-gray-600" />
              </div>
              <div className="text-2xl font-bold text-gray-900 mb-2">{stat.value}</div>
              <div className="text-sm text-gray-600">{stat.subtitle}</div>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Live Camera Feed (Mock) */}
          <div className="lg:col-span-2 bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <div className="aspect-video bg-gray-100 rounded-lg flex items-center justify-center mb-4 border border-gray-200">
                <div className="text-center">
                    <Camera className="w-16 h-16 text-gray-400 mx-auto mb-4" />
                    <div className="text-lg font-medium text-gray-900 mb-2">Live Camera Feed</div>
                </div>
            </div>
            {/* Camera Grid (Mock) */}
            <div className="grid grid-cols-4 gap-4">
              {mockCameras.map((camera) => (
                <div key={camera.id} className="bg-gray-50 rounded-lg p-3 text-center border border-gray-200">
                  <div className="w-8 h-8 bg-gray-200 rounded mx-auto mb-2 flex items-center justify-center">
                    <Camera className="w-4 h-4 text-gray-700" />
                  </div>
                  <div className="text-sm text-gray-900">{camera.name}</div>
                  <div className={`text-xs mt-1 ${camera.status === 'online' ? 'text-green-600' : 'text-red-600'}`}>
                    {camera.status === 'online' ? 'Online' : 'Offline'}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Recognitions (Mock) */}
          <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
            <h3 className="text-lg font-semibold text-gray-900 mb-6">Recent Recognitions</h3>
            <div className="space-y-4">
              {mockRecentRecognitions.map((recognition) => (
                <div key={recognition.id} className="flex items-center space-x-3 p-3 bg-gray-50 rounded-lg">
                  <div className="relative">
                    <div className="w-10 h-10 bg-gray-200 rounded-full flex items-center justify-center"><User className="w-5 h-5 text-gray-700" /></div>
                    <div className={`absolute -bottom-1 -right-1 w-3 h-3 ${getStatusDot(recognition.status)} rounded-full border-2 border-white`}></div>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-gray-900">{recognition.name}</div>
                    <div className="text-xs text-gray-600">{recognition.location}</div>
                  </div>
                  <div className="text-xs text-gray-600">{recognition.time}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </>
    );

  const renderAlertDashboard = () => (
    <>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><AlertTriangle className="w-5 h-5 text-gray-900" /></div>
          <h1 className="text-2xl font-bold text-gray-900">Alert Dashboard</h1>
        </div>
      </div>
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <div className="space-y-4">
          {mockAlerts.map(alert => (
            <div key={alert.id} className={`p-4 rounded-lg border ${alert.level === 3 ? 'bg-red-50 border-red-200' : alert.level === 2 ? 'bg-yellow-50 border-yellow-200' : 'bg-blue-50 border-blue-200'}`}>
              <div className="flex justify-between items-center">
                <div>
                  <span className={`font-semibold ${alert.level === 3 ? 'text-red-800' : alert.level === 2 ? 'text-yellow-800' : 'text-blue-800'}`}>
                    Level {alert.level} - {alert.title}
                  </span>
                  <p className="text-sm text-gray-600">{alert.description} at {alert.location}</p>
                </div>
                <div className="text-right flex-shrink-0 ml-4">
                  <span className={`px-2 py-1 text-xs font-medium rounded-full ${alert.status === 'active' ? 'bg-red-100 text-red-800' : 'bg-gray-100 text-gray-800'}`}>{alert.status}</span>
                  <p className="text-xs text-gray-500 mt-1">{new Date(alert.timestamp).toLocaleString()}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
  
  const renderSecurityZones = () => (
    <>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><Shield className="w-5 h-5 text-gray-900" /></div>
          <h1 className="text-2xl font-bold text-gray-900">Security Zones</h1>
        </div>
        <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => { setModalContent('createZone'); setIsModalOpen(true); }}>
          <Plus className="w-4 h-4 mr-2" /> Create Zone
        </Button>
      </div>
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {zones.map(zone => (
            <div key={zone.id} className="p-4 bg-gray-50 rounded-lg border border-gray-200">
              <h3 className="font-semibold text-gray-900">{zone.name}</h3>
              <p className="text-sm text-gray-600">{zone.zone}</p>
              <div className="flex items-center justify-between mt-4 pt-4 border-t border-gray-200">
                <span className="text-sm font-medium text-gray-700">Restricted</span>
                <ToggleSwitch enabled={zone.is_restricted} onChange={() => handleZoneToggle(zone)} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
  
  const renderFaceDatabase = () => (
    <>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><Database className="w-5 h-5 text-gray-900" /></div>
          <h1 className="text-2xl font-bold text-gray-900">Face Database</h1>
        </div>
         <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => setActivePage('Enrollment')}>
          <Plus className="w-4 h-4 mr-2" /> Enroll New Face
        </Button>
      </div>
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {faceDatabase.map(person => (
            <div key={person.id} className="p-4 bg-gray-50 rounded-lg border border-gray-200 flex items-center space-x-4">
              <img src={person.photo || `https://ui-avatars.com/api/?name=${person.name.replace(' ', '+')}&background=e2e8f0&color=334155`} alt={person.name} className="w-16 h-16 rounded-full bg-gray-200 object-cover" />
              <div>
                <h3 className="font-semibold text-gray-900">{person.name}</h3>
                <p className="text-sm text-gray-600">{person.identity}</p>
                <p className="text-xs text-gray-500">{person.contact}</p>
                <span className={`mt-1 inline-block px-2 py-0.5 text-xs rounded-full ${person.tag === 'VIP' ? 'bg-yellow-100 text-yellow-800' : 'bg-gray-100 text-gray-800'}`}>{person.tag}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
  
  const renderEnrollment = () => (
    <>
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center"><UserPlus className="w-5 h-5 text-gray-900" /></div>
          <h1 className="text-2xl font-bold text-gray-900">Enroll New Face</h1>
        </div>
      </div>
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm max-w-lg mx-auto">
        <form onSubmit={handleEnrollSubmit} className="space-y-4">
          {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
          <Input label="Full Name" name="name" value={newFaceData.name} onChange={(e) => setNewFaceData({...newFaceData, name: e.target.value})} required />
          <Input label="Identity (e.g., CEO, Visitor)" name="identity" value={newFaceData.identity} onChange={(e) => setNewFaceData({...newFaceData, identity: e.target.value})} required />
          <Input label="Contact (Email or Phone)" name="contact" value={newFaceData.contact} onChange={(e) => setNewFaceData({...newFaceData, contact: e.target.value})} required />
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Tag</label>
            <select name="tag" value={newFaceData.tag} onChange={(e) => setNewFaceData({...newFaceData, tag: e.target.value as 'VIP' | 'regular'})} className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500">
              <option value="VIP">VIP</option>
              <option value="regular">Regular</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Photo (Paste base64 data URL)</label>
            <textarea
                name="photo"
                rows={3}
                value={newFaceData.photo}
                onChange={(e) => setNewFaceData({...newFaceData, photo: e.target.value})}
                placeholder="data:image/png;base64,..."
                className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
            />
          </div>
          
          <div className="pt-4 flex justify-end">
            <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
              {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Enroll Person
            </Button>
          </div>
        </form>
      </div>
    </>
  );

  const renderComingSoon = () => {
    const IconComponent = sidebarItems.find(item => item.title === activePage)?.icon || Settings;
    return (
      <div className="flex flex-col items-center justify-center h-full text-center p-6">
        <div className="w-16 h-16 bg-gray-100 rounded-lg flex items-center justify-center mb-4">
            <IconComponent className="w-8 h-8 text-gray-600" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">{activePage}</h1>
        <p className="text-lg text-gray-500 mt-2">This feature is not yet implemented.</p>
      </div>
    );
  };
  
  const renderMainContent = () => {
    if (loading) {
      return <div className="flex items-center justify-center h-full"><Loader2 className="w-8 h-8 animate-spin text-gray-500" /></div>;
    }
    if (error) {
      return <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>;
    }
    
    switch (activePage) {
      case 'Live Camera Feed': return renderLiveCameraFeed();
      case 'Alert Dashboard': return renderAlertDashboard();
      case 'Security Zones': return renderSecurityZones();
      case 'Face Database': return renderFaceDatabase();
      case 'Enrollment': return renderEnrollment();
      default: return renderComingSoon();
    }
  };
  
  const renderModals = () => (
    <>
      {/* Create Zone Modal */}
      {isModalOpen && modalContent === 'createZone' && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-lg">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Create New Zone</h3>
              <Button variant="ghost" size="sm" onClick={() => { setIsModalOpen(false); setError(null); }}><X className="w-4 h-4" /></Button>
            </div>
            {error && <div className="text-red-600 mb-4">{error}</div>}
            <form onSubmit={handleZoneSubmit} className="space-y-4">
              <Input label="Zone Name" name="name" value={newZoneData.name} onChange={(e) => setNewZoneData({...newZoneData, name: e.target.value})} required />
              <Input label="Description (e.g., Football Pitch)" name="zone" value={newZoneData.zone} onChange={(e) => setNewZoneData({...newZoneData, zone: e.target.value})} required />
              <Input label="Address" name="address" value={newZoneData.address} onChange={(e) => setNewZoneData({...newZoneData, address: e.target.value})} required />
              <div className="flex items-center space-x-2">
                <Input label="Latitude" name="latitude" type="number" value={newZoneData.latitude} onChange={(e) => setNewZoneData({...newZoneData, latitude: parseFloat(e.target.value) || 0})} />
                <Input label="Longitude" name="longitude" type="number" value={newZoneData.longitude} onChange={(e) => setNewZoneData({...newZoneData, longitude: parseFloat(e.target.value) || 0})} />
              </div>
              <label className="flex items-center space-x-2">
                <input type="checkbox" checked={newZoneData.is_restricted} onChange={(e) => setNewZoneData({...newZoneData, is_restricted: e.target.checked})} />
                <span className="text-sm text-gray-700">Mark as Restricted</span>
              </label>
              <div className="mt-6 flex justify-end space-x-3">
                <Button type="button" variant="outline" onClick={() => setIsModalOpen(false)} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Create Zone
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
      
      {/* Enrollment Modal (Handled by 'Enrollment' page) */}
    </>
  );


  return (
    <div className="flex h-full">
      {/* Sidebar */}
      <div className="w-64 bg-white border-r border-gray-200 p-4 flex-shrink-0">
        <div className="mb-6">
          <div className="text-xs font-medium text-gray-600 uppercase tracking-wider mb-3">
            MONITORING
          </div>
          <div className="space-y-1">
            {sidebarItems.slice(0, 3).map((item, index) => (
              <button
                key={index}
                onClick={() => setActivePage(item.title)} // Update active page
                className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title // Style based on activePage
                    ? 'bg-gray-100 text-gray-900'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <item.icon className="w-4 h-4" />
                <span className="text-sm">{item.title}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="mb-6">
          <div className="text-xs font-medium text-gray-600 uppercase tracking-wider mb-3">
            CONFIGURATION
          </div>
          <div className="space-y-1">
            {sidebarItems.slice(3, 6).map((item, index) => (
               <button
                key={index}
                onClick={() => setActivePage(item.title)}
                className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title
                    ? 'bg-gray-100 text-gray-900'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <item.icon className="w-4 h-4" />
                <span className="text-sm">{item.title}</span>
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="text-xs font-medium text-gray-600 uppercase tracking-wider mb-3">
            DATABASE
          </div>
          <div className="space-y-1">
            {sidebarItems.slice(6).map((item, index) => (
               <button
                key={index}
                onClick={() => setActivePage(item.title)}
                className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title
                    ? 'bg-gray-100 text-gray-900'
                    : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <item.icon className="w-4 h-4" />
                <span className="text-sm">{item.title}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="flex-1 p-6 overflow-y-auto bg-gray-50">
         {renderMainContent()} {/* Render dynamic content */}
      </div>
      
      {/* Modals */}
      {renderModals()}
    </div>
  );
};

export default FacialRecognition;