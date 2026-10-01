import React, { useState, useEffect } from 'react';
import {
  BarChart3,
  Download,
  Loader2,
  ChevronRight,
  X,
  User,
  Search,
  AlertCircle,
  Clock,
  ArrowLeft,
  Briefcase,
  AlertTriangle,
  Calendar,
  CheckCircle,
  MapPin,
  Phone,
  Mail
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { performanceApi, ApiUnitPerformanceData, ApiMemberPerformanceData } from '../../services/api';
import { exportToCsv } from '../../utils/exportCsv';

// Helper for formatting dates
const formatDate = (dateString: string) => {
  if (!dateString) return 'N/A';
  return new Date(dateString).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

const AnalyticsAccess: React.FC = () => {
  const [unitsPerformance, setUnitsPerformance] = useState<ApiUnitPerformanceData[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  
  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedUnit, setSelectedUnit] = useState<ApiUnitPerformanceData | null>(null);
  
  // Member Detail State
  const [selectedMember, setSelectedMember] = useState<ApiMemberPerformanceData | null>(null);
  const [isMemberLoading, setIsMemberLoading] = useState(false);

  const fetchPerformanceData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await performanceApi.getAllUnitsPerformance();
      if (res.success) {
        setUnitsPerformance(res.data);
      } else {
        throw new Error('Failed to load performance data');
      }
    } catch (err: any) {
      console.error(err);
      setError(err.message || "Failed to fetch data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPerformanceData();
  }, []);

  const handleViewUnitDetails = (unitId: number) => {
    const unit = unitsPerformance.find(u => u.unit_id === unitId);
    if (unit) {
        setSelectedUnit(unit);
        setSelectedMember(null); // Reset member view
        setIsModalOpen(true);
    }
  };

  const handleViewMemberDetails = async (memberId: number) => {
    setIsMemberLoading(true);
    try {
        const res = await performanceApi.getMemberPerformance(memberId);
        if (res.success) {
            setSelectedMember(res.data);
        } else {
            console.error("Failed to fetch member details");
        }
    } catch (e) {
        console.error("Error fetching member performance:", e);
    } finally {
        setIsMemberLoading(false);
    }
  };

  const handleBackToUnit = () => {
    setSelectedMember(null);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setSelectedUnit(null);
    setSelectedMember(null);
  };

  const filteredUnits = unitsPerformance.filter(u => 
    u.unit_name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const getScoreColor = (score: number) => {
    if (score >= 80) return 'text-green-600';
    if (score >= 50) return 'text-yellow-600';
    return 'text-red-600';
  };
  
  const getScoreBg = (score: number) => {
    if (score >= 80) return 'bg-green-100';
    if (score >= 50) return 'bg-yellow-100';
    return 'bg-red-100';
  };

  return (
    <div className="p-6 space-y-6 bg-gray-50 min-h-full">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center">
            <BarChart3 className="w-6 h-6 mr-3 text-blue-600" />
            Performance Analytics
          </h1>
          <p className="text-sm text-gray-600 mt-1">Monitor unit efficiency, task completion, and incident resolution.</p>
        </div>
        <div className="flex items-center space-x-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-900" />
            <input 
              type="text" 
              placeholder="Search units..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="text-gray-900 pl-10 pr-4 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-64"
            />
          </div>
          <Button
            variant="outline"
            className="bg-white text-gray-700 border-gray-900 hover:bg-gray-900"
            onClick={() => exportToCsv('unit-performance', filteredUnits.map(u => ({
              unit: u.unit_name, member_count: u.member_count, avg_score: u.average_performance_score, reported_at: u.reported_at,
            })))}
          >
            <Download className="w-4 h-4 mr-2" /> Export
          </Button>
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <div className="flex justify-center items-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-blue-600" />
          <span className="ml-3 text-gray-600 font-medium">Analyzing performance metrics...</span>
        </div>
      ) : error ? (
        <div className="p-6 bg-red-50 border border-red-200 rounded-lg text-center">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-2" />
          <h3 className="text-lg font-medium text-red-800">Error Loading Data</h3>
          <p className="text-red-600 mb-4">{error}</p>
          <Button onClick={fetchPerformanceData} className="bg-red-600 hover:bg-red-700 text-white">Try Again</Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredUnits.length > 0 ? filteredUnits.map((unit) => (
            <div key={unit.unit_id} className="bg-white rounded-xl border border-gray-200 shadow-sm hover:shadow-md transition-all duration-200 flex flex-col">
              {/* Card Header */}
              <div className="p-5 border-b border-gray-100 flex justify-between items-start">
                <div>
                  <h3 className="text-lg font-bold text-gray-900">{unit.unit_name}</h3>
                  <div className="flex items-center mt-1 text-sm text-gray-500">
                    <User className="w-3.5 h-3.5 mr-1" />
                    <span>{unit.member_count} Members</span>
                  </div>
                </div>
                <div className={`px-3 py-1 rounded-full text-sm font-bold ${getScoreBg(unit.average_performance_score)} ${getScoreColor(unit.average_performance_score)}`}>
                  {unit.average_performance_score.toFixed(1)}
                </div>
              </div>

              {/* Card Body */}
              <div className="p-5 space-y-4 flex-1">
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-3 bg-gray-50 rounded-lg">
                    <div className="text-xs text-gray-500 uppercase font-semibold mb-1">Tasks Done</div>
                    <div className="text-xl font-bold text-gray-900">{unit.summary.total_tasks_completed}</div>
                  </div>
                  <div className="p-3 bg-gray-50 rounded-lg">
                    <div className="text-xs text-gray-500 uppercase font-semibold mb-1">Incidents</div>
                    <div className="text-xl font-bold text-gray-900">{unit.summary.total_incidents_reported}</div>
                  </div>
                </div>

                <div>
                   <div className="flex justify-between items-center mb-1">
                      <span className="text-xs font-semibold text-gray-500 uppercase">Attendance Rate</span>
                      <span className="text-sm font-bold text-gray-900">{unit.summary.average_attendance_rate.toFixed(1)}%</span>
                   </div>
                   <div className="w-full bg-gray-200 rounded-full h-2">
                      <div 
                        className={`h-2 rounded-full ${unit.summary.average_attendance_rate >= 80 ? 'bg-green-500' : 'bg-blue-500'}`} 
                        style={{ width: `${Math.min(unit.summary.average_attendance_rate, 100)}%` }}
                      ></div>
                   </div>
                </div>

                <div className="pt-2">
                   <p className="text-xs text-gray-500">
                     Top Performer: <span className="text-gray-900 font-medium">{unit.summary.highest_performer || 'N/A'}</span>
                   </p>
                </div>
              </div>

              {/* Card Footer */}
              <div className="p-4 bg-gray-50 border-t border-gray-100 rounded-b-xl flex justify-between items-center">
                 <span className="text-xs text-gray-400">Updated: {new Date(unit.reported_at).toLocaleDateString()}</span>
                 <button 
                   onClick={() => handleViewUnitDetails(unit.unit_id)}
                   className="text-sm font-medium text-blue-600 hover:text-blue-800 flex items-center transition-colors"
                 >
                   View Details <ChevronRight className="w-4 h-4 ml-1" />
                 </button>
              </div>
            </div>
          )) : (
            <div className="col-span-full py-12 text-center bg-white rounded-xl border border-gray-200 border-dashed">
                <BarChart3 className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <h3 className="text-lg font-medium text-gray-900">No Performance Data</h3>
                <p className="text-gray-500">No units match your search criteria.</p>
            </div>
          )}
        </div>
      )}

      {/* Main Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={closeModal}>
           <div className="bg-white rounded-xl shadow-2xl w-full max-w-5xl h-[85vh] flex flex-col overflow-hidden" onClick={e => e.stopPropagation()}>
              
              {/* === MEMBER DETAIL VIEW === */}
              {selectedMember ? (
                <>
                  <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50">
                     <div className="flex items-center space-x-4">
                        <button onClick={handleBackToUnit} className="p-2 hover:bg-gray-200 rounded-full text-gray-600 transition-colors">
                           <ArrowLeft className="w-5 h-5" />
                        </button>
                        <div>
                           <h2 className="text-xl font-bold text-gray-900">Member Performance</h2>
                           <p className="text-sm text-gray-500">Individual metrics analysis</p>
                        </div>
                     </div>
                     <button onClick={closeModal} className="p-2 hover:bg-gray-200 rounded-full text-gray-500 transition-colors">
                        <X className="w-6 h-6" />
                     </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-6 bg-gray-50">
                      {/* Profile Card */}
                      <div className="bg-white rounded-xl border border-gray-200 p-6 mb-6 shadow-sm flex flex-col md:flex-row items-center md:items-start gap-6">
                          <img 
                            src={selectedMember.user.photo || `https://ui-avatars.com/api/?name=${selectedMember.user.firstname}+${selectedMember.user.lastname}`} 
                            alt="Profile" 
                            className="w-24 h-24 rounded-full object-cover border-4 border-gray-100"
                          />
                          <div className="flex-1 text-center md:text-left">
                              <h3 className="text-2xl font-bold text-gray-900">{selectedMember.user.firstname} {selectedMember.user.lastname}</h3>
                              <p className="text-gray-500 font-medium mb-2">@{selectedMember.user.user_name}</p>
                              <div className="flex flex-wrap justify-center md:justify-start gap-4 text-sm text-gray-600">
                                  {selectedMember.user.contact && <span className="flex items-center"><Phone className="w-4 h-4 mr-1"/> {selectedMember.user.contact}</span>}
                                  {selectedMember.user.last_login && <span className="flex items-center"><Clock className="w-4 h-4 mr-1"/> Last login: {formatDate(selectedMember.user.last_login)}</span>}
                                  {selectedMember.user.current_location && <span className="flex items-center"><MapPin className="w-4 h-4 mr-1"/> {selectedMember.user.current_location.address || 'Unknown Location'}</span>}
                              </div>
                          </div>
                          <div className="text-center">
                              <div className={`text-4xl font-bold ${getScoreColor(selectedMember.performance_score)}`}>{selectedMember.performance_score}</div>
                              <div className="text-xs uppercase font-semibold text-gray-500 mt-1">Total Score</div>
                          </div>
                      </div>

                      {/* Main Metrics Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6">
                          {/* Task Metrics */}
                          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                              <h4 className="text-sm font-bold text-gray-900 uppercase mb-4 flex items-center">
                                  <Briefcase className="w-4 h-4 mr-2 text-blue-500" /> Tasks
                              </h4>
                              <div className="space-y-4">
                                  <div className="flex justify-between items-center">
                                      <span className="text-gray-600">Completed</span>
                                      <span className="font-bold text-green-600 bg-green-50 px-2 py-0.5 rounded">{selectedMember.tasks_completed}</span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                      <span className="text-gray-600">Pending</span>
                                      <span className="font-bold text-yellow-600 bg-yellow-50 px-2 py-0.5 rounded">{selectedMember.tasks_pending}</span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                      <span className="text-gray-600">Overdue</span>
                                      <span className="font-bold text-red-600 bg-red-50 px-2 py-0.5 rounded">{selectedMember.tasks_overdue}</span>
                                  </div>
                              </div>
                          </div>

                          {/* Incident Metrics */}
                          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                              <h4 className="text-sm font-bold text-gray-900 uppercase mb-4 flex items-center">
                                  <AlertTriangle className="w-4 h-4 mr-2 text-orange-500" /> Incidents
                              </h4>
                              <div className="space-y-4">
                                  <div className="flex justify-between items-center">
                                      <span className="text-gray-600">Reported</span>
                                      <span className="font-bold text-gray-900">{selectedMember.incidents_reported}</span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                      <span className="text-gray-600">Resolved</span>
                                      <span className="font-bold text-green-600">{selectedMember.incidents_resolved}</span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                      <span className="text-gray-600">Open</span>
                                      <span className="font-bold text-red-600">{selectedMember.incidents_open}</span>
                                  </div>
                              </div>
                          </div>

                          {/* Attendance Metrics */}
                          <div className="bg-white rounded-xl border border-gray-200 p-5 shadow-sm">
                              <h4 className="text-sm font-bold text-gray-900 uppercase mb-4 flex items-center">
                                  <Clock className="w-4 h-4 mr-2 text-purple-500" /> Attendance & Response
                              </h4>
                              <div className="space-y-4">
                                  <div className="flex justify-between items-center">
                                      <span className="text-gray-600">Attendance Rate</span>
                                      <span className="font-bold text-gray-900">{selectedMember.attendance_rate.toFixed(1)}%</span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                      <span className="text-gray-600">Shifts Worked</span>
                                      <span className="font-bold text-gray-900">{selectedMember.shifts_worked}</span>
                                  </div>
                                  <div className="flex justify-between items-center">
                                      <span className="text-gray-600">Response Time</span>
                                      <span className="font-bold text-gray-900">{selectedMember.average_response_time} mins</span>
                                  </div>
                              </div>
                          </div>
                      </div>

                      {/* Status Footer */}
                      <div className="bg-white rounded-xl border border-gray-200 p-4 flex justify-between items-center text-sm">
                          <span className="text-gray-500">Member Status: <strong className="uppercase text-gray-800">{selectedMember.status}</strong></span>
                          <span className="text-gray-400">Data reported at: {formatDate(selectedMember.reported_at)}</span>
                      </div>
                  </div>
                </>
              ) : (
                /* === UNIT DETAIL VIEW === */
                selectedUnit && (
                <>
                  <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-gray-50">
                     <div>
                        <h2 className="text-xl font-bold text-gray-900">{selectedUnit.unit_name}</h2>
                        <p className="text-sm text-gray-500 flex items-center mt-1">
                          <Clock className="w-3.5 h-3.5 mr-1" /> Report generated on {formatDate(selectedUnit.reported_at)}
                        </p>
                     </div>
                     <button onClick={closeModal} className="p-2 hover:bg-gray-200 rounded-full text-gray-500 transition-colors">
                        <X className="w-6 h-6" />
                     </button>
                  </div>

                  <div className="flex-1 overflow-y-auto p-6">
                     {/* Summary Cards */}
                     <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                        <div className="bg-blue-50 p-4 rounded-xl border border-blue-100 text-center">
                            <div className="text-3xl font-bold text-blue-700">{selectedUnit.average_performance_score.toFixed(1)}</div>
                            <div className="text-xs font-semibold text-blue-600 uppercase mt-1">Avg Performance</div>
                        </div>
                        <div className="bg-green-50 p-4 rounded-xl border border-green-100 text-center">
                            <div className="text-3xl font-bold text-green-700">{selectedUnit.summary.total_tasks_completed}</div>
                            <div className="text-xs font-semibold text-green-600 uppercase mt-1">Total Tasks</div>
                        </div>
                        <div className="bg-purple-50 p-4 rounded-xl border border-purple-100 text-center">
                            <div className="text-3xl font-bold text-purple-700">{selectedUnit.summary.total_incidents_reported}</div>
                            <div className="text-xs font-semibold text-purple-600 uppercase mt-1">Incidents</div>
                        </div>
                        <div className="bg-orange-50 p-4 rounded-xl border border-orange-100 text-center">
                            <div className="text-3xl font-bold text-orange-700">{selectedUnit.summary.average_attendance_rate.toFixed(1)}%</div>
                            <div className="text-xs font-semibold text-orange-600 uppercase mt-1">Attendance</div>
                        </div>
                     </div>

                     {/* Members Table */}
                     <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
                        <div className="px-6 py-4 border-b border-gray-200 bg-gray-50 flex justify-between items-center">
                            <h3 className="font-semibold text-gray-900">Member Performance Breakdown</h3>
                            <span className="text-sm text-gray-500">{selectedUnit.members.length} Members</span>
                        </div>
                        <div className="overflow-x-auto">
                        <table className="min-w-full divide-y divide-gray-200">
                            <thead className="bg-gray-50">
                                <tr>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Member</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Score</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Tasks</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Incidents</th>
                                    <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                                    <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase">Action</th>
                                </tr>
                            </thead>
                            <tbody className="bg-white divide-y divide-gray-200">
                                {selectedUnit.members.map((member) => (
                                    <tr 
                                      key={member.user_id} 
                                      className="hover:bg-gray-50 transition-colors cursor-pointer"
                                      onClick={() => handleViewMemberDetails(member.user_id)}
                                    >
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <div className="flex items-center">
                                                <div className="flex-shrink-0 h-10 w-10">
                                                    {member.user?.photo ? (
                                                      <img className="h-10 w-10 rounded-full object-cover border border-gray-200" src={member.user.photo} alt="" />
                                                    ) : (
                                                      <div className="h-10 w-10 rounded-full bg-gray-200 flex items-center justify-center text-gray-500"><User className="w-5 h-5"/></div>
                                                    )}
                                                </div>
                                                <div className="ml-4">
                                                    <div className="text-sm font-medium text-gray-900">{member.user?.firstname} {member.user?.lastname}</div>
                                                    <div className="text-xs text-gray-500">@{member.user?.user_name}</div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium ${
                                                member.performance_score >= 80 ? 'bg-green-100 text-green-800' :
                                                member.performance_score >= 50 ? 'bg-yellow-100 text-yellow-800' : 'bg-red-100 text-red-800'
                                            }`}>
                                                {member.performance_score}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                            {member.tasks_completed} / {member.tasks_completed + member.tasks_pending + member.tasks_overdue}
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                                            {member.incidents_reported} <span className="text-xs text-gray-400">({member.incidents_open} open)</span>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap">
                                            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-gray-100 text-gray-800 capitalize">
                                                {member.status}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                                            {isMemberLoading ? <Loader2 className="w-4 h-4 animate-spin text-blue-600 inline"/> : <ChevronRight className="w-5 h-5 text-gray-400 inline" />}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        </div>
                     </div>
                  </div>
                </>
                )
              )}
           </div>
        </div>
      )}
    </div>
  );
};

export default AnalyticsAccess;