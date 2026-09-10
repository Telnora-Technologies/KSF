import React, { useState, useEffect } from 'react';
import {
  Briefcase,
  Users,
  Building, // Using Building for Departments
  MapPin, // Using MapPin for Regions
  Plus,
  Loader2,
  Save,
  X
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  workforceApi,
  ApiWorkforce,
  ApiDepartment,
  ApiRegion,
} from '../../services/api';

const WorkforceManagement: React.FC = () => {
  // Page State
  const [activePage, setActivePage] = useState<string>('Manage Workforce');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Data State
  const [workforceList, setWorkforceList] = useState<ApiWorkforce[]>([]);
  const [departmentsList, setDepartmentsList] = useState<ApiDepartment[]>([]);
  const [regionsList, setRegionsList] = useState<ApiRegion[]>([]);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<'createWorkforce' | 'createDepartment' | 'createRegion' | null>(null);

  // Form State
  const [workforceFormData, setWorkforceFormData] = useState({
    name: '',
    age: '',
    phone_number: '',
    department_id: '',
    workforce_state: '',
  });
  const [departmentFormData, setDepartmentFormData] = useState({ name: '', expression: '' });
  const [regionFormData, setRegionFormData] = useState({ name: '', expression: '' });

  const sidebarItems = [
    { title: 'Manage Workforce', icon: Users },
    { title: 'Manage Departments', icon: Building },
    { title: 'Manage Regions', icon: MapPin },
  ];

  // Fetch all necessary data on mount
  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [workforceRes, departmentsRes, regionsRes] = await Promise.all([
        workforceApi.getAllWorkforce(),
        workforceApi.getAllDepartments(),
        workforceApi.getAllRegions(),
      ]);

      if (workforceRes.success && Array.isArray(workforceRes.data)) {
        setWorkforceList(workforceRes.data);
      } else {
        throw new Error('Failed to fetch workforce');
      }

      if (departmentsRes.success && Array.isArray(departmentsRes.data)) {
        setDepartmentsList(departmentsRes.data);
      } else {
        throw new Error('Failed to fetch departments');
      }

      if (regionsRes.success && Array.isArray(regionsRes.data)) {
        setRegionsList(regionsRes.data);
      } else {
        throw new Error('Failed to fetch regions');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  // --- Helper Functions ---
  const getDepartmentName = (deptId: number) => {
    return departmentsList.find(d => d.id === deptId)?.name || 'N/A';
  };

  const openModal = (type: typeof modalType) => {
    setError(null);
    setModalType(type);
    if (type === 'createWorkforce') {
      setWorkforceFormData({ name: '', age: '', phone_number: '', department_id: '', workforce_state: '' });
    } else if (type === 'createDepartment') {
      setDepartmentFormData({ name: '', expression: '' });
    } else if (type === 'createRegion') {
      setRegionFormData({ name: '', expression: '' });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setModalType(null);
  };

  // --- API Handlers ---

  const handleCreateWorkforce = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await workforceApi.createWorkforce({
        ...workforceFormData,
        department_id: Number(workforceFormData.department_id),
      });
      if (res.success) {
        setWorkforceList([...workforceList, res.data]);
        closeModal();
      } else {
        throw new Error((res as any).message || "Failed to create workforce");
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await workforceApi.createDepartment(departmentFormData);
      if (res.success) {
        setDepartmentsList([...departmentsList, res.data]);
        closeModal();
      } else {
        throw new Error((res as any).message || "Failed to create department");
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCreateRegion = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await workforceApi.createRegion(regionFormData);
      if (res.success) {
        setRegionsList([...regionsList, res.data]);
        closeModal();
      } else {
        throw new Error((res as any).message || "Failed to create region");
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Render Functions for Pages ---

  const renderManageWorkforce = () => (
    <>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Manage Workforce</h1>
        <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => openModal('createWorkforce')}>
          <Plus className="w-4 h-4 mr-2" /> New Workforce
        </Button>
      </div>
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
        <div className="grid grid-cols-6 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
          <div className="col-span-2">Name</div>
          <div>Age</div>
          <div>Phone</div>
          <div>Department</div>
          <div>State</div>
        </div>
        <div className="divide-y divide-gray-200">
          {workforceList.map(item => (
            <div key={item.id} className="grid grid-cols-6 gap-4 px-4 py-3 items-center">
              <div className="col-span-2 text-sm font-medium text-gray-900">{item.name}</div>
              <div className="text-sm text-gray-600">{item.age}</div>
              <div className="text-sm text-gray-600">{item.phone_number}</div>
              <div className="text-sm text-gray-600">{getDepartmentName(item.department_id)}</div>
              <div className="text-sm text-gray-600">{item.workforce_state}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );

  const renderManageDepartments = () => (
    <>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Manage Departments</h1>
        <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => openModal('createDepartment')}>
          <Plus className="w-4 h-4 mr-2" /> New Department
        </Button>
      </div>
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
        <div className="grid grid-cols-3 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
          <div>Name</div>
          <div>Expression</div>
          <div>Creator</div>
        </div>
        <div className="divide-y divide-gray-200">
          {departmentsList.map(item => (
            <div key={item.id} className="grid grid-cols-3 gap-4 px-4 py-3 items-center">
              <div className="text-sm font-medium text-gray-900">{item.name}</div>
              <div className="text-sm text-gray-600">{item.expression}</div>
              <div className="text-sm text-gray-600">{item.creator?.user_name || 'N/A'}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );

  const renderManageRegions = () => (
    <>
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-gray-900">Manage Regions</h1>
        <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={() => openModal('createRegion')}>
          <Plus className="w-4 h-4 mr-2" /> New Region
        </Button>
      </div>
      <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
        <div className="grid grid-cols-3 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
          <div>Name</div>
          <div>Expression</div>
          <div>Creator</div>
        </div>
        <div className="divide-y divide-gray-200">
          {regionsList.map(item => (
            <div key={item.id} className="grid grid-cols-3 gap-4 px-4 py-3 items-center">
              <div className="text-sm font-medium text-gray-900">{item.name}</div>
              <div className="text-sm text-gray-600">{item.expression}</div>
              <div className="text-sm text-gray-600">{item.creator?.user_name || 'N/A'}</div>
            </div>
          ))}
        </div>
      </div>
    </>
  );

  // --- Main Render Switch ---
  
  const renderMainContent = () => {
    if (loading) {
      return <div className="flex justify-center items-center h-64"><Loader2 className="h-8 w-8 animate-spin text-gray-500" /></div>;
    }
    if (error && !isModalOpen) {
      return <div className="p-4 text-red-600 bg-red-100 border border-red-300 rounded-md">{error}</div>;
    }

    switch (activePage) {
      case 'Manage Workforce':
        return renderManageWorkforce();
      case 'Manage Departments':
        return renderManageDepartments();
      case 'Manage Regions':
        return renderManageRegions();
      default:
        return renderManageWorkforce();
    }
  };

  const renderModals = () => (
    <>
      {/* Create Workforce Modal */}
      {isModalOpen && modalType === 'createWorkforce' && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Create New Workforce</h3>
              <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
            </div>
            {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
            <form onSubmit={handleCreateWorkforce} className="space-y-4">
              <Input label="Name" name="name" value={workforceFormData.name} onChange={(e) => setWorkforceFormData({...workforceFormData, name: e.target.value})} required />
              <Input label="Age" name="age" value={workforceFormData.age} onChange={(e) => setWorkforceFormData({...workforceFormData, age: e.target.value})} required />
              <Input label="Phone Number" name="phone_number" value={workforceFormData.phone_number} onChange={(e) => setWorkforceFormData({...workforceFormData, phone_number: e.target.value})} required />
              <Input label="State (e.g., Active)" name="workforce_state" value={workforceFormData.workforce_state} onChange={(e) => setWorkforceFormData({...workforceFormData, workforce_state: e.target.value})} required />
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Department</label>
                <select 
                  name="department_id" 
                  value={workforceFormData.department_id} 
                  onChange={(e) => setWorkforceFormData({...workforceFormData, department_id: e.target.value})} 
                  required
                  className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
                >
                  <option value="" disabled>Select a department</option>
                  {departmentsList.map(dept => (<option key={dept.id} value={dept.id}>{dept.name}</option>))}
                </select>
              </div>
              <div className="mt-6 flex justify-end space-x-3">
                <Button type="button" variant="outline" onClick={closeModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Create
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Department Modal */}
      {isModalOpen && modalType === 'createDepartment' && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Create New Department</h3>
              <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
            </div>
            {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
            <form onSubmit={handleCreateDepartment} className="space-y-4">
              <Input label="Department Name" name="name" value={departmentFormData.name} onChange={(e) => setDepartmentFormData({...departmentFormData, name: e.target.value})} required />
              <Input label="Expression" name="expression" value={departmentFormData.expression} onChange={(e) => setDepartmentFormData({...departmentFormData, expression: e.target.value})} required />
              <div className="mt-6 flex justify-end space-x-3">
                <Button type="button" variant="outline" onClick={closeModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Create
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Region Modal */}
      {isModalOpen && modalType === 'createRegion' && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg p-6 w-full max-w-md mx-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-gray-900">Create New Region</h3>
              <Button variant="ghost" size="sm" onClick={closeModal}><X className="w-4 h-4" /></Button>
            </div>
            {error && <div className="p-3 mb-4 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}
            <form onSubmit={handleCreateRegion} className="space-y-4">
              <Input label="Region Name" name="name" value={regionFormData.name} onChange={(e) => setRegionFormData({...regionFormData, name: e.target.value})} required />
              <Input label="Expression" name="expression" value={regionFormData.expression} onChange={(e) => setRegionFormData({...regionFormData, expression: e.target.value})} required />
              <div className="mt-6 flex justify-end space-x-3">
                <Button type="button" variant="outline" onClick={closeModal} className="text-gray-700 border-gray-300 hover:bg-gray-50">Cancel</Button>
                <Button type="submit" className="bg-gray-900 hover:bg-gray-800 text-white" disabled={isSubmitting}>
                  {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Create
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className="flex h-full overflow-hidden">
      {/* Sidebar */}
      <div className="w-64 bg-white border-r border-gray-200 p-4 flex-shrink-0 overflow-y-auto">
        <div className="mb-6">
          <div className="text-xs font-medium text-gray-500 uppercase tracking-wider mb-3">WORKFORCE MGMT</div>
          <div className="space-y-1">
            {sidebarItems.map((item, index) => (
              <button
                key={index}
                onClick={() => setActivePage(item.title)}
                className={`w-full flex items-center space-x-3 px-3 py-2 rounded-lg text-left transition-colors ${
                  activePage === item.title
                    ? 'bg-gray-100 text-gray-900 font-medium'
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
      <div className="flex-1 p-6 bg-gray-50 overflow-y-auto">
        {renderMainContent()}
      </div>
      
      {/* Modals */}
      {renderModals()}
    </div>
  );
};

export default WorkforceManagement;