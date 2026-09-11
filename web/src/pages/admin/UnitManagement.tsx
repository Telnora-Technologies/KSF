// import React, { useState, useEffect, useMemo } from 'react';
// import {
//   Package,
//   Plus,
//   Edit,
//   Trash2,
//   Loader2,
//   Save,
//   X,
//   Network,
//   UserCheck,
//   ChevronDown,
//   ChevronRight,
//   User as UserIcon,
//   Check
// } from 'lucide-react';
// import Button from '../../components/ui/Button';
// import Input from '../../components/ui/Input';
// import {
//   unitsApi,
//   adminApi,
//   ApiUnit,
//   ApiSubUnit,
//   ApiUser,
//   ApiUserUnit,
//   ApiUserSubUnit
// } from '../../services/api';

// // --- Interfaces ---
// interface HierarchicalUnit extends ApiUnit {
//   subUnits: HierarchicalSubUnit[];
//   members: ApiUser[];
//   isOpen?: boolean;
// }

// interface HierarchicalSubUnit extends ApiSubUnit {
//   members: ApiUser[];
// }

// const UnitManagement: React.FC = () => {
//   // Page State
//   const [activePage, setActivePage] = useState<string>('Organizational Structure');
//   const [loading, setLoading] = useState(true);
//   const [error, setError] = useState<string | null>(null);
//   const [isSubmitting, setIsSubmitting] = useState(false);

//   // Data State
//   const [units, setUnits] = useState<ApiUnit[]>([]);
//   const [subUnits, setSubUnits] = useState<ApiSubUnit[]>([]);
//   const [allUsers, setAllUsers] = useState<ApiUser[]>([]);

//   // Hierarchy UI State
//   const [expandedUnitIds, setExpandedUnitIds] = useState<number[]>([]);

//   // Modal State
//   const [isModalOpen, setIsModalOpen] = useState(false);
//   const [modalType, setModalType] = useState<'createUnit' | 'editUnit' | 'createSubUnit' | 'editSubUnit' | null>(null);
//   const [currentUnit, setCurrentUnit] = useState<ApiUnit | null>(null);
//   const [currentSubUnit, setCurrentSubUnit] = useState<ApiSubUnit | null>(null);

//   // Form State
//   const [unitFormData, setUnitFormData] = useState({ name: '', description: '' });
//   const [subUnitFormData, setSubUnitFormData] = useState({ name: '', description: '', unit_id: '' });
  
//   // --- Assignment Page State ---
//   const [selectedUserId, setSelectedUserId] = useState<string>('');
//   // Local state for the user's assignments (pending save)
//   const [assignedUnitIds, setAssignedUnitIds] = useState<number[]>([]);
//   const [assignedSubUnitIds, setAssignedSubUnitIds] = useState<number[]>([]);
  
//   // Assignment Selection State
//   const [targetUnitId, setTargetUnitId] = useState<string>('');
//   const [targetSubUnitId, setTargetSubUnitId] = useState<string>('');

//   const sidebarItems = [
//     { title: 'Organizational Structure', icon: Network },
//     { title: 'Assign Units', icon: UserCheck },
//   ];

//   // Fetch Data
//   const fetchData = async () => {
//     setLoading(true);
//     setError(null);
//     try {
//       const [unitsRes, subUnitsRes, usersRes] = await Promise.all([
//         unitsApi.getAllUnits(),
//         unitsApi.getAllSubUnits(),
//         adminApi.getAllUsers(),
//       ]);

//       if (unitsRes.success) setUnits(unitsRes.data);
//       if (subUnitsRes.success) setSubUnits(subUnitsRes.data);
//       if (usersRes.success) setAllUsers(usersRes.data);
//     } catch (err: any) {
//       setError(err.message);
//     } finally {
//       setLoading(false);
//     }
//   };

//   useEffect(() => {
//     fetchData();
//   }, []);

//   // Update local assignment state when a user is selected
//   useEffect(() => {
//     if (activePage === 'Assign Units' && selectedUserId) {
//       const user = allUsers.find(u => u.id === Number(selectedUserId));
//       if (user) {
//         // Extract IDs from the nested objects
//         const currentUnitIds = Array.isArray(user.units) 
//           ? user.units.map((u: any) => u.unit_id) 
//           : (user.units as any)?.unit_id ? [(user.units as any).unit_id] : [];
//         setAssignedUnitIds(currentUnitIds);
        
//         const currentSubUnitIds = Array.isArray(user.sub_units)
//           ? user.sub_units.map((su: any) => su.sub_unit_id)
//           : (user.sub_units as any)?.sub_unit_id ? [(user.sub_units as any).sub_unit_id] : [];
//         setAssignedSubUnitIds(currentSubUnitIds);
//       }
//     } else {
//       setAssignedUnitIds([]);
//       setAssignedSubUnitIds([]);
//       setTargetUnitId('');
//       setTargetSubUnitId('');
//     }
//   }, [selectedUserId, activePage, allUsers]);

//   // --- Helpers ---
//   const getUnitName = (id: number) => units.find(u => u.id === id)?.name || 'Unknown Unit';
//   const getSubUnitName = (id: number) => subUnits.find(s => s.id === id)?.name || 'Unknown Sub-Unit';

//   // --- Hierarchy Computation (FIXED) ---
//   const hierarchicalUnits = useMemo(() => {
//     // Helper to safely check membership
//     const checkMember = (user: ApiUser, type: 'unit' | 'sub', id: number) => {
//       const collection = type === 'unit' ? user.units : user.sub_units;
//       if (!collection) return false;
      
//       if (Array.isArray(collection)) {
//         return collection.some((item: any) => 
//           type === 'unit' ? item.unit_id === id : item.sub_unit_id === id
//         );
//       } else {
//         // Handle single object case
//         return type === 'unit' 
//           ? (collection as any).unit_id === id 
//           : (collection as any).sub_unit_id === id;
//       }
//     };

//     return units.map(unit => {
//       // Find sub-units for this unit
//       const unitSubUnits = subUnits
//         .filter(su => su.unit_id === unit.id)
//         .map(su => ({
//           ...su,
//           members: allUsers.filter(u => checkMember(u, 'sub', su.id))
//         }));

//       // Find direct members of this unit (filtering users who are members of the unit itself)
//       const unitMembers = allUsers.filter(u => checkMember(u, 'unit', unit.id));

//       return {
//         ...unit,
//         subUnits: unitSubUnits,
//         members: unitMembers
//       };
//     });
//   }, [units, subUnits, allUsers]);

//   // --- Handlers ---
//   const toggleUnitExpansion = (unitId: number) => {
//     setExpandedUnitIds(prev => 
//       prev.includes(unitId) ? prev.filter(id => id !== unitId) : [...prev, unitId]
//     );
//   };

//   const openModal = (type: typeof modalType, data?: any, parentId?: number) => {
//     setError(null);
//     setModalType(type);
//     if (type === 'createUnit') {
//       setUnitFormData({ name: '', description: '' });
//     } else if (type === 'editUnit' && data) {
//       setCurrentUnit(data);
//       setUnitFormData({ name: data.name, description: data.description });
//     } else if (type === 'createSubUnit') {
//       setSubUnitFormData({ name: '', description: '', unit_id: parentId ? String(parentId) : '' });
//     } else if (type === 'editSubUnit' && data) {
//       setCurrentSubUnit(data);
//       setSubUnitFormData({ name: data.name, description: data.description, unit_id: String(data.unit_id) });
//     }
//     setIsModalOpen(true);
//   };

//   const closeModal = () => {
//     setIsModalOpen(false);
//     setModalType(null);
//     setCurrentUnit(null);
//     setCurrentSubUnit(null);
//   };

//   // --- CRUD Actions ---
//   const handleCreateUnit = async (e: React.FormEvent) => {
//     e.preventDefault();
//     setIsSubmitting(true);
//     try {
//       await unitsApi.createUnit(unitFormData);
//       await fetchData();
//       closeModal();
//     } catch (err: any) { alert(err.message); } finally { setIsSubmitting(false); }
//   };

//   const handleEditUnit = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!currentUnit) return;
//     setIsSubmitting(true);
//     try {
//       await unitsApi.editUnit({ id: currentUnit.id, ...unitFormData });
//       await fetchData();
//       closeModal();
//     } catch (err: any) { alert(err.message); } finally { setIsSubmitting(false); }
//   };

//   const handleDeleteUnit = async (unitId: number) => {
//     if (window.confirm('Delete this unit?')) {
//       try { await unitsApi.deleteUnit(unitId); await fetchData(); } catch (err: any) { alert(err.message); }
//     }
//   };

//   const handleCreateSubUnit = async (e: React.FormEvent) => {
//     e.preventDefault();
//     setIsSubmitting(true);
//     try {
//       await unitsApi.createSubUnit({
//         name: subUnitFormData.name,
//         description: subUnitFormData.description,
//         unit_id: Number(subUnitFormData.unit_id)
//       });
//       await fetchData();
//       closeModal();
//     } catch (err: any) { alert(err.message); } finally { setIsSubmitting(false); }
//   };

//   const handleEditSubUnit = async (e: React.FormEvent) => {
//     e.preventDefault();
//     if (!currentSubUnit) return;
//     setIsSubmitting(true);
//     try {
//       await unitsApi.editSubUnit({
//         id: currentSubUnit.id,
//         name: subUnitFormData.name,
//         description: subUnitFormData.description
//       });
//       await fetchData();
//       closeModal();
//     } catch (err: any) { alert(err.message); } finally { setIsSubmitting(false); }
//   };

//   const handleDeleteSubUnit = async (subUnitId: number) => {
//     if (window.confirm('Delete this sub-unit?')) {
//       try { await unitsApi.deleteSubUnit(subUnitId); await fetchData(); } catch (err: any) { alert(err.message); }
//     }
//   };

//   // --- Assignment Actions ---
  
//   const handleAddAssignment = () => {
//     if (!targetUnitId) return;
    
//     // Logic: If sub-unit selected, add sub-unit ID. If only Unit, add Unit ID.
//     if (targetSubUnitId) {
//         if (!assignedSubUnitIds.includes(Number(targetSubUnitId))) {
//             setAssignedSubUnitIds([...assignedSubUnitIds, Number(targetSubUnitId)]);
//         }
//     } else {
//         if (!assignedUnitIds.includes(Number(targetUnitId))) {
//             setAssignedUnitIds([...assignedUnitIds, Number(targetUnitId)]);
//         }
//     }
    
//     // Reset selection
//     setTargetUnitId('');
//     setTargetSubUnitId('');
//   };

//   const handleRemoveUnit = (id: number) => {
//     setAssignedUnitIds(prev => prev.filter(uid => uid !== id));
//   };

//   const handleRemoveSubUnit = (id: number) => {
//     setAssignedSubUnitIds(prev => prev.filter(sid => sid !== id));
//   };

//   const handleSaveAssignments = async () => {
//     if (!selectedUserId) return;
//     setIsSubmitting(true);
//     try {
//         await unitsApi.attachUnitToUser({ user_id: Number(selectedUserId), units: assignedUnitIds });
//         await unitsApi.attachSubUnitToUser({ user_id: Number(selectedUserId), units: assignedSubUnitIds });
//         alert("Assignments updated successfully!");
//         await fetchData(); // Refresh data to confirm sync
//     } catch (err: any) {
//         alert(err.message);
//     } finally {
//         setIsSubmitting(false);
//     }
//   };

//   // --- Render Views ---

//   const renderStructure = () => (
//     <div className="space-y-6">
//       <div className="flex justify-between items-center">
//         <div>
//            <h2 className="text-xl font-bold text-gray-900">Organizational Hierarchy</h2>
//            <p className="text-sm text-gray-500">Manage units, sub-units, and view personnel distribution</p>
//         </div>
//         <Button className="bg-gray-900 text-white" onClick={() => openModal('createUnit')}>
//           <Plus className="w-4 h-4 mr-2" /> New Unit
//         </Button>
//       </div>

//       <div className="space-y-4">
//         {hierarchicalUnits.length === 0 ? (
//            <div className="text-center py-12 bg-white rounded-lg border border-dashed border-gray-300">
//               <Package className="w-12 h-12 text-gray-300 mx-auto mb-3" />
//               <h3 className="text-lg font-medium text-gray-900">No Units Defined</h3>
//            </div>
//         ) : (
//           hierarchicalUnits.map(unit => {
//              const isExpanded = expandedUnitIds.includes(unit.id);
//              return (
//               <div key={unit.id} className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden transition-all">
//                 <div className="p-4 flex items-center justify-between bg-gray-50 border-b border-gray-100 cursor-pointer hover:bg-gray-100" onClick={() => toggleUnitExpansion(unit.id)}>
//                    <div className="flex items-center space-x-3">
//                       <button className="text-gray-500 focus:outline-none">
//                          {isExpanded ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
//                       </button>
//                       <div className="p-2 bg-blue-100 rounded-lg">
//                          <Package className="w-5 h-5 text-blue-700" />
//                       </div>
//                       <div>
//                          <h3 className="font-semibold text-gray-900">{unit.name}</h3>
//                          <p className="text-sm text-gray-500">{unit.description} • {unit.members.length} Members</p>
//                       </div>
//                    </div>
//                    <div className="flex items-center space-x-2" onClick={e => e.stopPropagation()}>
//                       <Button size="sm" variant="outline" onClick={() => openModal('createSubUnit', null, unit.id)}>
//                          <Plus className="w-3 h-3 mr-1" /> Sub-Unit
//                       </Button>
//                       <Button size="sm" variant="ghost" onClick={() => openModal('editUnit', unit)}><Edit className="w-4 h-4" /></Button>
//                       <Button size="sm" variant="ghost" className="text-red-500" onClick={() => handleDeleteUnit(unit.id)}><Trash2 className="w-4 h-4" /></Button>
//                    </div>
//                 </div>

//                 {isExpanded && (
//                   <div className="p-4 space-y-4">
//                      {/* 1. Sub-Units List */}
//                      {unit.subUnits.length > 0 && (
//                         <div className="pl-6 border-l-2 border-gray-100 space-y-3">
//                            <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Sub-Units</h4>
//                            {unit.subUnits.map(subUnit => (
//                               <div key={subUnit.id} className="bg-gray-50 rounded-md p-3 border border-gray-100">
//                                  <div className="flex justify-between items-start">
//                                     <div className="flex items-start space-x-3 w-full">
//                                        <Network className="w-4 h-4 text-purple-600 mt-1 flex-shrink-0" />
//                                        <div className="w-full">
//                                           <div className="flex justify-between w-full">
//                                               <h5 className="text-sm font-medium text-gray-900">{subUnit.name}</h5>
//                                               <div className="flex space-x-1">
//                                                 <button onClick={() => openModal('editSubUnit', subUnit)} className="p-1 text-gray-400 hover:text-blue-600"><Edit className="w-3 h-3" /></button>
//                                                 <button onClick={() => handleDeleteSubUnit(subUnit.id)} className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="w-3 h-3" /></button>
//                                               </div>
//                                           </div>
//                                           <p className="text-xs text-gray-500 mb-2">{subUnit.description}</p>
                                          
//                                           {/* Sub-Unit Members */}
//                                           {subUnit.members.length > 0 ? (
//                                              <div className="flex flex-wrap gap-2 mt-2">
//                                                 {subUnit.members.map(m => (
//                                                    <div key={m.id} className="flex items-center bg-white px-2 py-1 rounded border border-gray-200 shadow-sm">
//                                                       <div className="w-4 h-4 rounded-full bg-purple-100 flex items-center justify-center mr-1.5 text-[9px] font-bold text-purple-700">
//                                                          {m.firstname[0]}
//                                                       </div>
//                                                       <span className="text-xs text-gray-700">{m.firstname} {m.lastname}</span>
//                                                    </div>
//                                                 ))}
//                                              </div>
//                                           ) : (
//                                             <span className="text-xs text-gray-400 italic">No members assigned</span>
//                                           )}
//                                        </div>
//                                     </div>
//                                  </div>
//                               </div>
//                            ))}
//                         </div>
//                      )}

//                      {/* 2. Direct Unit Members */}
//                      <div className="pl-6 border-l-2 border-gray-100 pt-2">
//                         <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 flex items-center">
//                            <UserIcon className="w-3 h-3 mr-1" /> Direct Unit Members
//                         </h4>
//                         {unit.members.length > 0 ? (
//                            <div className="flex flex-wrap gap-2">
//                               {unit.members.map(member => (
//                                  <div key={member.id} className="flex items-center bg-blue-50 px-2 py-1 rounded border border-blue-100 shadow-sm">
//                                     <img 
//                                        src={member.photo || `https://ui-avatars.com/api/?name=${member.firstname}+${member.lastname}`} 
//                                        className="w-5 h-5 rounded-full mr-2"
//                                        alt=""
//                                     />
//                                     <div className="flex flex-col">
//                                        <span className="text-xs font-medium text-blue-900">{member.firstname} {member.lastname}</span>
//                                     </div>
//                                  </div>
//                               ))}
//                            </div>
//                         ) : (
//                            <p className="text-xs text-gray-400 italic">No direct members assigned to this unit.</p>
//                         )}
//                      </div>
//                   </div>
//                 )}
//               </div>
//              );
//           })
//         )}
//       </div>
//     </div>
//   );

//   const renderAssign = () => (
//     <div className="max-w-4xl mx-auto space-y-6">
//        <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
//           <h2 className="text-xl font-bold text-gray-900 mb-6">Manage Personnel Assignments</h2>
          
//           <div className="mb-6">
//              <label className="block text-sm font-medium text-gray-700 mb-2">Select Personnel</label>
//              <select
//                value={selectedUserId}
//                onChange={(e) => setSelectedUserId(e.target.value)}
//                className="w-full px-3 py-2 bg-white border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 outline-none"
//              >
//                <option value="">-- Select User --</option>
//                {allUsers.map(user => (
//                  <option key={user.id} value={user.id}>{user.firstname} {user.lastname} (@{user.user_name})</option>
//                ))}
//              </select>
//           </div>
//        </div>

//        {selectedUserId && (
//           <>
//             <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
//                 {/* --- Current Assignments Panel --- */}
//                 <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm h-full">
//                     <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center">
//                         <UserCheck className="w-5 h-5 mr-2 text-green-600" /> Current Access
//                     </h3>
                    
//                     <div className="space-y-6">
//                         <div>
//                             <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Assigned Units</h4>
//                             {assignedUnitIds.length === 0 ? (
//                                 <p className="text-sm text-gray-400 italic">No direct unit assignments.</p>
//                             ) : (
//                                 <div className="flex flex-wrap gap-2">
//                                     {assignedUnitIds.map(id => (
//                                         <div key={id} className="inline-flex items-center bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-full text-sm font-medium">
//                                             <Package className="w-3.5 h-3.5 mr-1.5" />
//                                             {getUnitName(id)}
//                                             <button onClick={() => handleRemoveUnit(id)} className="ml-2 hover:text-red-600 rounded-full p-0.5">
//                                                 <X className="w-3 h-3" />
//                                             </button>
//                                         </div>
//                                     ))}
//                                 </div>
//                             )}
//                         </div>

//                         <div>
//                             <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Assigned Sub-Units</h4>
//                             {assignedSubUnitIds.length === 0 ? (
//                                 <p className="text-sm text-gray-400 italic">No sub-unit assignments.</p>
//                             ) : (
//                                 <div className="flex flex-wrap gap-2">
//                                     {assignedSubUnitIds.map(id => (
//                                         <div key={id} className="inline-flex items-center bg-purple-50 text-purple-700 border border-purple-200 px-3 py-1.5 rounded-full text-sm font-medium">
//                                             <Network className="w-3.5 h-3.5 mr-1.5" />
//                                             {getSubUnitName(id)}
//                                             <button onClick={() => handleRemoveSubUnit(id)} className="ml-2 hover:text-red-600 rounded-full p-0.5">
//                                                 <X className="w-3 h-3" />
//                                             </button>
//                                         </div>
//                                     ))}
//                                 </div>
//                             )}
//                         </div>
//                     </div>
//                 </div>

//                 {/* --- Add Assignment Panel --- */}
//                 <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm h-full">
//                     <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center">
//                         <Plus className="w-5 h-5 mr-2 text-blue-600" /> Add Access
//                     </h3>
                    
//                     <div className="space-y-4">
//                         <div>
//                             <label className="block text-sm font-medium text-gray-700 mb-1">Select Unit</label>
//                             <select
//                                 value={targetUnitId}
//                                 onChange={(e) => {
//                                     setTargetUnitId(e.target.value);
//                                     setTargetSubUnitId(''); // Reset sub-unit on unit change
//                                 }}
//                                 className="w-full border border-gray-300 rounded-md px-3 py-2 focus:ring-blue-500 outline-none"
//                             >
//                                 <option value="">-- Select Unit --</option>
//                                 {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
//                             </select>
//                         </div>

//                         <div>
//                             <label className={`block text-sm font-medium mb-1 ${!targetUnitId ? 'text-gray-400' : 'text-gray-700'}`}>
//                                 Select Sub-Unit (Optional)
//                             </label>
//                             <select
//                                 value={targetSubUnitId}
//                                 onChange={(e) => setTargetSubUnitId(e.target.value)}
//                                 disabled={!targetUnitId}
//                                 className="w-full border border-gray-300 rounded-md px-3 py-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-400"
//                             >
//                                 <option value="">-- No Sub-Unit --</option>
//                                 {subUnits
//                                     .filter(s => String(s.unit_id) === targetUnitId)
//                                     .map(s => <option key={s.id} value={s.id}>{s.name}</option>)
//                                 }
//                             </select>
//                         </div>

//                         <div className="pt-2">
//                             <Button 
//                                 onClick={handleAddAssignment} 
//                                 disabled={!targetUnitId} 
//                                 className="w-full bg-gray-900 text-white hover:bg-gray-800 disabled:opacity-50"
//                             >
//                                 <Check className="w-4 h-4 mr-2" /> Add to List
//                             </Button>
//                         </div>
//                     </div>
//                 </div>
//             </div>

//             <div className="flex justify-end pt-6 border-t border-gray-200 mt-2">
//                 <Button onClick={handleSaveAssignments} disabled={isSubmitting} className="bg-green-600 hover:bg-green-700 text-white px-8">
//                     {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
//                     Save Changes
//                 </Button>
//             </div>
//           </>
//        )}
//     </div>
//   );

//   if (loading) return <div className="flex justify-center items-center h-full"><Loader2 className="w-8 h-8 animate-spin text-gray-500" /></div>;

//   return (
//     <div className="flex h-full overflow-hidden">
//       <div className="w-64 bg-white border-r border-gray-200 p-4 flex-shrink-0">
//         <div className="mb-6">
//           <div className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4 px-2">UNIT MANAGEMENT</div>
//           <div className="space-y-1">
//             {sidebarItems.map((item, index) => (
//               <button
//                 key={index}
//                 onClick={() => setActivePage(item.title)}
//                 className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
//                   activePage === item.title ? 'bg-gray-100 text-gray-900 font-medium' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
//                 }`}
//               >
//                 <item.icon className={`w-4 h-4 ${activePage === item.title ? 'text-gray-900' : 'text-gray-400'}`} />
//                 <span className="text-sm">{item.title}</span>
//               </button>
//             ))}
//           </div>
//         </div>
//       </div>
//       <div className="flex-1 p-8 bg-gray-50 overflow-y-auto">
//         {activePage === 'Organizational Structure' ? renderStructure() : renderAssign()}
//       </div>

//       {/* Modals for Create/Edit */}
//       {isModalOpen && (
//         <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={closeModal}>
//           <div className="bg-white rounded-lg p-6 w-full max-w-md" onClick={e => e.stopPropagation()}>
//             <div className="flex justify-between items-center mb-4">
//                <h3 className="text-lg font-bold text-gray-900">
//                   {modalType?.startsWith('create') ? 'Create' : 'Edit'} {modalType?.includes('Sub') ? 'Sub-Unit' : 'Unit'}
//                </h3>
//                <button onClick={closeModal}><X className="w-5 h-5 text-gray-500"/></button>
//             </div>
//             <form onSubmit={
//                modalType?.includes('Unit') && !modalType.includes('Sub') 
//                ? (modalType === 'createUnit' ? handleCreateUnit : handleEditUnit)
//                : (modalType === 'createSubUnit' ? handleCreateSubUnit : handleEditSubUnit)
//             } className="space-y-4">
//                <Input label="Name" value={modalType?.includes('Sub') ? subUnitFormData.name : unitFormData.name} onChange={e => modalType?.includes('Sub') ? setSubUnitFormData(prev => ({...prev, name: e.target.value})) : setUnitFormData(prev => ({...prev, name: e.target.value}))} required />
//                <Input label="Description" value={modalType?.includes('Sub') ? subUnitFormData.description : unitFormData.description} onChange={e => modalType?.includes('Sub') ? setSubUnitFormData(prev => ({...prev, description: e.target.value})) : setUnitFormData(prev => ({...prev, description: e.target.value}))} required />
//                {modalType?.includes('Sub') && (
//                   <div>
//                      <label className="block text-sm font-medium text-gray-700 mb-1">Parent Unit</label>
//                      <select 
//                         value={subUnitFormData.unit_id} 
//                         onChange={e => setSubUnitFormData(prev => ({...prev, unit_id: e.target.value}))}
//                         disabled={modalType === 'editSubUnit'}
//                         className="w-full border border-gray-300 rounded-md px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500"
//                         required
//                      >
//                         <option value="" disabled>Select Unit</option>
//                         {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
//                      </select>
//                   </div>
//                )}
//                <div className="flex justify-end pt-4">
//                   <Button type="submit" disabled={isSubmitting} className="bg-gray-900 text-white w-full">
//                      {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />} Save
//                   </Button>
//                </div>
//             </form>
//           </div>
//         </div>
//       )}
//     </div>
//   );
// };

// export default UnitManagement;




import React, { useState, useEffect, useMemo } from 'react';
import {
  Package,
  Plus,
  Edit,
  Trash2,
  Loader2,
  Save,
  X,
  Network,
  UserCheck,
  ChevronDown,
  ChevronRight,
  User as UserIcon,
  Check
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import {
  unitsApi,
  adminApi,
  ApiUnit,
  ApiSubUnit,
  ApiUser
} from '../../services/api';

// --- Interfaces ---
interface HierarchicalUnit extends ApiUnit {
  subUnits: HierarchicalSubUnit[];
  members: ApiUser[];
  isOpen?: boolean;
}

interface HierarchicalSubUnit extends ApiSubUnit {
  members: ApiUser[];
}

const UnitManagement: React.FC = () => {
  // Page State
  const [activePage, setActivePage] = useState<string>('Organizational Structure');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Data State
  const [units, setUnits] = useState<ApiUnit[]>([]);
  const [subUnits, setSubUnits] = useState<ApiSubUnit[]>([]);
  const [allUsers, setAllUsers] = useState<ApiUser[]>([]);

  // Hierarchy UI State
  const [expandedUnitIds, setExpandedUnitIds] = useState<number[]>([]);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalType, setModalType] = useState<'createUnit' | 'editUnit' | 'createSubUnit' | 'editSubUnit' | null>(null);
  const [currentUnit, setCurrentUnit] = useState<ApiUnit | null>(null);
  const [currentSubUnit, setCurrentSubUnit] = useState<ApiSubUnit | null>(null);

  // Form State
  const [unitFormData, setUnitFormData] = useState({ name: '', description: '', unit_type: '' });
  const [subUnitFormData, setSubUnitFormData] = useState({ name: '', description: '', unit_id: '' });
  const [unitTypes, setUnitTypes] = useState<string[]>([]);
  
  // --- Assignment Page State ---
  const [selectedUserId, setSelectedUserId] = useState<string>('');
  // Local state for the user's assignments (pending save)
  const [assignedUnitIds, setAssignedUnitIds] = useState<number[]>([]);
  const [assignedSubUnitIds, setAssignedSubUnitIds] = useState<number[]>([]);
  
  // Assignment Selection State
  const [targetUnitId, setTargetUnitId] = useState<string>('');
  const [targetSubUnitId, setTargetSubUnitId] = useState<string>('');

  const sidebarItems = [
    { title: 'Organizational Structure', icon: Network },
    { title: 'Assign Units', icon: UserCheck },
  ];

  // Fetch Data
  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [unitsRes, subUnitsRes, usersRes] = await Promise.all([
        unitsApi.getAllUnits(),
        unitsApi.getAllSubUnits(),
        adminApi.getAllUsers(),
      ]);

      if (unitsRes.success) setUnits(unitsRes.data);
      if (subUnitsRes.success) setSubUnits(subUnitsRes.data);
      if (usersRes.success) setAllUsers(usersRes.data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    unitsApi.getUnitTypes().then(res => { if (res.success) setUnitTypes(res.data); }).catch(() => {});
  }, []);

  // Update local assignment state when a user is selected
  useEffect(() => {
    if (activePage === 'Assign Units' && selectedUserId) {
      const user = allUsers.find(u => u.id === Number(selectedUserId));
      if (user) {
        // Extract IDs from the nested objects
        const currentUnitIds = Array.isArray(user.units) 
          ? user.units.map((u: any) => u.unit_id) 
          : (user.units as any)?.unit_id ? [(user.units as any).unit_id] : [];
        setAssignedUnitIds(currentUnitIds);
        
        const currentSubUnitIds = Array.isArray(user.sub_units)
          ? user.sub_units.map((su: any) => su.sub_unit_id)
          : (user.sub_units as any)?.sub_unit_id ? [(user.sub_units as any).sub_unit_id] : [];
        setAssignedSubUnitIds(currentSubUnitIds);
      }
    } else {
      setAssignedUnitIds([]);
      setAssignedSubUnitIds([]);
      setTargetUnitId('');
      setTargetSubUnitId('');
    }
  }, [selectedUserId, activePage, allUsers]);

  // --- Helpers ---
  const getUnitName = (id: number) => units.find(u => u.id === id)?.name || 'Unknown Unit';
  const getSubUnitName = (id: number) => subUnits.find(s => s.id === id)?.name || 'Unknown Sub-Unit';

  // --- Hierarchy Computation ---
  const hierarchicalUnits = useMemo(() => {
    // Helper to safely check membership
    const checkMember = (user: ApiUser, type: 'unit' | 'sub', id: number) => {
      const collection = type === 'unit' ? user.units : user.sub_units;
      if (!collection) return false;
      
      if (Array.isArray(collection)) {
        return collection.some((item: any) => 
          type === 'unit' ? item.unit_id === id : item.sub_unit_id === id
        );
      } else {
        // Handle single object case
        return type === 'unit' 
          ? (collection as any).unit_id === id 
          : (collection as any).sub_unit_id === id;
      }
    };

    return units.map(unit => {
      // Find sub-units for this unit
      const unitSubUnits = subUnits
        .filter(su => su.unit_id === unit.id)
        .map(su => ({
          ...su,
          members: allUsers.filter(u => checkMember(u, 'sub', su.id))
        }));

      // Find direct members of this unit
      const unitMembers = allUsers.filter(u => checkMember(u, 'unit', unit.id));

      return {
        ...unit,
        subUnits: unitSubUnits,
        members: unitMembers
      };
    });
  }, [units, subUnits, allUsers]);

  // --- Handlers ---
  const toggleUnitExpansion = (unitId: number) => {
    setExpandedUnitIds(prev => 
      prev.includes(unitId) ? prev.filter(id => id !== unitId) : [...prev, unitId]
    );
  };

  const openModal = (type: typeof modalType, data?: any, parentId?: number) => {
    setError(null);
    setModalType(type);
    if (type === 'createUnit') {
      setUnitFormData({ name: '', description: '', unit_type: '' });
    } else if (type === 'editUnit' && data) {
      setCurrentUnit(data);
      setUnitFormData({ name: data.name, description: data.description, unit_type: data.unit_type || '' });
    } else if (type === 'createSubUnit') {
      setSubUnitFormData({ name: '', description: '', unit_id: parentId ? String(parentId) : '' });
    } else if (type === 'editSubUnit' && data) {
      setCurrentSubUnit(data);
      setSubUnitFormData({ name: data.name, description: data.description, unit_id: String(data.unit_id) });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setModalType(null);
    setCurrentUnit(null);
    setCurrentSubUnit(null);
  };

  // --- Member Removal Actions ---
  const handleRemoveMemberFromUnit = async (userId: number, unitId: number, userName: string) => {
    if (window.confirm(`Are you sure you want to remove ${userName} from this unit?`)) {
      try {
        await unitsApi.removeUserFromUnit(userId, unitId);
        await fetchData(); // Refresh structure
      } catch (err: any) {
        alert(`Failed to remove user: ${err.message}`);
      }
    }
  };

  const handleRemoveMemberFromSubUnit = async (userId: number, unitId: number, userName: string) => {
    if (window.confirm(`Are you sure you want to remove ${userName} from this sub-unit?`)) {
      try {
        await unitsApi.removeUserFromSubUnit(userId, unitId);
        await fetchData(); // Refresh structure
      } catch (err: any) {
        alert(`Failed to remove user: ${err.message}`);
      }
    }
  };

  // --- CRUD Actions ---
  const handleCreateUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await unitsApi.createUnit(unitFormData);
      await fetchData();
      closeModal();
    } catch (err: any) { alert(err.message); } finally { setIsSubmitting(false); }
  };

  const handleEditUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUnit) return;
    setIsSubmitting(true);
    try {
      await unitsApi.editUnit({ id: currentUnit.id, ...unitFormData });
      await fetchData();
      closeModal();
    } catch (err: any) { alert(err.message); } finally { setIsSubmitting(false); }
  };

  const handleDeleteUnit = async (unitId: number) => {
    if (window.confirm('Delete this unit?')) {
      try { await unitsApi.deleteUnit(unitId); await fetchData(); } catch (err: any) { alert(err.message); }
    }
  };

  const handleCreateSubUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      await unitsApi.createSubUnit({
        name: subUnitFormData.name,
        description: subUnitFormData.description,
        unit_id: Number(subUnitFormData.unit_id)
      });
      await fetchData();
      closeModal();
    } catch (err: any) { alert(err.message); } finally { setIsSubmitting(false); }
  };

  const handleEditSubUnit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentSubUnit) return;
    setIsSubmitting(true);
    try {
      await unitsApi.editSubUnit({
        id: currentSubUnit.id,
        name: subUnitFormData.name,
        description: subUnitFormData.description
      });
      await fetchData();
      closeModal();
    } catch (err: any) { alert(err.message); } finally { setIsSubmitting(false); }
  };

  const handleDeleteSubUnit = async (subUnitId: number) => {
    if (window.confirm('Delete this sub-unit?')) {
      try { await unitsApi.deleteSubUnit(subUnitId); await fetchData(); } catch (err: any) { alert(err.message); }
    }
  };

  // --- Assignment Actions ---
  
  const handleAddAssignment = () => {
    if (!targetUnitId) return;
    
    // Logic: If sub-unit selected, add sub-unit ID. If only Unit, add Unit ID.
    if (targetSubUnitId) {
        if (!assignedSubUnitIds.includes(Number(targetSubUnitId))) {
            setAssignedSubUnitIds([...assignedSubUnitIds, Number(targetSubUnitId)]);
        }
    } else {
        if (!assignedUnitIds.includes(Number(targetUnitId))) {
            setAssignedUnitIds([...assignedUnitIds, Number(targetUnitId)]);
        }
    }
    
    // Reset selection
    setTargetUnitId('');
    setTargetSubUnitId('');
  };

  const handleRemoveUnit = (id: number) => {
    setAssignedUnitIds(prev => prev.filter(uid => uid !== id));
  };

  const handleRemoveSubUnit = (id: number) => {
    setAssignedSubUnitIds(prev => prev.filter(sid => sid !== id));
  };

  const handleSaveAssignments = async () => {
    if (!selectedUserId) return;
    setIsSubmitting(true);
    try {
        await unitsApi.attachUnitToUser({ user_id: Number(selectedUserId), units: assignedUnitIds });
        await unitsApi.attachSubUnitToUser({ user_id: Number(selectedUserId), units: assignedSubUnitIds });
        alert("Assignments updated successfully!");
        await fetchData(); // Refresh data to confirm sync
    } catch (err: any) {
        alert(err.message);
    } finally {
        setIsSubmitting(false);
    }
  };

  // --- Render Views ---

  const renderStructure = () => (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
           <h2 className="text-xl font-bold text-gray-900">Organizational Hierarchy</h2>
           <p className="text-sm text-gray-500">Manage units, sub-units, and view personnel distribution</p>
        </div>
        <Button className="bg-gray-500 text-white hover:bg-gray-900" onClick={() => openModal('createUnit')}>
          <Plus className="w-4 h-4 mr-2" /> New Unit
        </Button>
      </div>

      <div className="space-y-4">
        {hierarchicalUnits.length === 0 ? (
           <div className="text-center py-12 bg-white rounded-lg border border-dashed border-gray-300">
              <Package className="w-12 h-12 text-gray-300 mx-auto mb-3" />
              <h3 className="text-lg font-medium text-gray-900">No Units Defined</h3>
           </div>
        ) : (
          hierarchicalUnits.map(unit => {
             const isExpanded = expandedUnitIds.includes(unit.id);
             return (
              <div key={unit.id} className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden transition-all">
                <div className="p-4 flex items-center justify-between bg-gray-50 border-b border-gray-100 cursor-pointer hover:bg-gray-100" onClick={() => toggleUnitExpansion(unit.id)}>
                   <div className="flex items-center space-x-3">
                      <button className="text-gray-500 focus:outline-none">
                         {isExpanded ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
                      </button>
                      <div className="p-2 bg-blue-100 rounded-lg">
                         <Package className="w-5 h-5 text-blue-700" />
                      </div>
                      <div>
                         <div className="flex items-center gap-2">
                            <h3 className="font-semibold text-gray-900">{unit.name}</h3>
                            {unit.unit_type && (
                               <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-blue-100 text-blue-800">
                                  {unit.unit_type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}
                               </span>
                            )}
                         </div>
                         <p className="text-sm text-gray-500">{unit.description} • {unit.members.length} Members</p>
                      </div>
                   </div>
                   <div className="flex items-center space-x-2" onClick={e => e.stopPropagation()}>
                      <Button size="sm" variant="outline" className='text-gray-900' onClick={() => openModal('createSubUnit', null, unit.id)}>
                         <Plus className="w-3 h-3 mr-1" /> Sub-Unit
                      </Button>
                      <Button size="sm" variant="ghost" className='text-gray-500' onClick={() => openModal('editUnit', unit)}><Edit className="w-4 h-4" /></Button>
                      <Button size="sm" variant="ghost" className="text-red-500 hover:bg-red-500" onClick={() => handleDeleteUnit(unit.id)}><Trash2 className="w-4 h-4" /></Button>
                   </div>
                </div>

                {isExpanded && (
                  <div className="p-4 space-y-4">
                     {/* 1. Sub-Units List */}
                     {unit.subUnits.length > 0 && (
                        <div className="pl-6 border-l-2 border-gray-100 space-y-3">
                           <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2">Sub-Units</h4>
                           {unit.subUnits.map(subUnit => (
                              <div key={subUnit.id} className="bg-gray-50 rounded-md p-3 border border-gray-100">
                                 <div className="flex justify-between items-start">
                                    <div className="flex items-start space-x-3 w-full">
                                       <Network className="w-4 h-4 text-purple-600 mt-1 flex-shrink-0" />
                                       <div className="w-full">
                                          <div className="flex justify-between w-full">
                                              <h5 className="text-sm font-medium text-gray-900">{subUnit.name}</h5>
                                              <div className="flex space-x-1">
                                                <button onClick={() => openModal('editSubUnit', subUnit)} className="p-1 text-gray-400 hover:text-blue-600"><Edit className="w-3 h-3" /></button>
                                                <button onClick={() => handleDeleteSubUnit(subUnit.id)} className="p-1 text-gray-400 hover:text-red-600"><Trash2 className="w-3 h-3" /></button>
                                              </div>
                                          </div>
                                          <p className="text-xs text-gray-500 mb-2">{subUnit.description}</p>
                                          
                                          {/* Sub-Unit Members */}
                                          {subUnit.members.length > 0 ? (
                                             <div className="flex flex-wrap gap-2 mt-2">
                                                {subUnit.members.map(m => (
                                                   <div key={m.id} className="flex items-center bg-white px-2 py-1 rounded border border-gray-200 shadow-sm group">
                                                      <div className="w-4 h-4 rounded-full bg-purple-100 flex items-center justify-center mr-1.5 text-[9px] font-bold text-purple-700">
                                                         {m.firstname[0]}
                                                      </div>
                                                      <span className="text-xs text-gray-700 mr-2">{m.firstname} {m.lastname}</span>
                                                      <button 
                                                        onClick={() => handleRemoveMemberFromSubUnit(m.id, subUnit.id, `${m.firstname} ${m.lastname}`)}
                                                        className="text-gray-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity p-0.5"
                                                        title="Remove from Sub-Unit"
                                                      >
                                                        <X className="w-3 h-3" />
                                                      </button>
                                                   </div>
                                                ))}
                                             </div>
                                          ) : (
                                            <span className="text-xs text-gray-400 italic">No members assigned</span>
                                          )}
                                       </div>
                                    </div>
                                 </div>
                              </div>
                           ))}
                        </div>
                     )}

                     {/* 2. Direct Unit Members */}
                     <div className="pl-6 border-l-2 border-gray-100 pt-2">
                        <h4 className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-2 flex items-center">
                           <UserIcon className="w-3 h-3 mr-1" /> Direct Unit Members
                        </h4>
                        {unit.members.length > 0 ? (
                           <div className="flex flex-wrap gap-2">
                              {unit.members.map(member => (
                                 <div key={member.id} className="flex items-center bg-blue-50 px-2 py-1 rounded border border-blue-100 shadow-sm group">
                                    <img 
                                       src={member.photo || `https://ui-avatars.com/api/?name=${member.firstname}+${member.lastname}`} 
                                       className="w-5 h-5 rounded-full mr-2"
                                       alt=""
                                    />
                                    <div className="flex flex-col mr-2">
                                       <span className="text-xs font-medium text-blue-900">{member.firstname} {member.lastname}</span>
                                    </div>
                                    <button 
                                        onClick={() => handleRemoveMemberFromUnit(member.id, unit.id, `${member.firstname} ${member.lastname}`)}
                                        className="text-blue-400 hover:text-red-600 opacity-0 group-hover:opacity-100 transition-opacity p-0.5"
                                        title="Remove from Unit"
                                    >
                                        <X className="w-3 h-3" />
                                    </button>
                                 </div>
                              ))}
                           </div>
                        ) : (
                           <p className="text-xs text-gray-400 italic">No direct members assigned to this unit.</p>
                        )}
                     </div>
                  </div>
                )}
              </div>
             );
          })
        )}
      </div>
    </div>
  );

  const renderAssign = () => (
    <div className="max-w-4xl mx-auto space-y-6">
       <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
          <h2 className="text-xl font-bold text-gray-900 mb-6">Manage Personnel Assignments</h2>
          
          <div className="mb-6">
             <label className="block text-sm font-medium text-gray-700 mb-2">Select Personnel</label>
             <select
               value={selectedUserId}
               onChange={(e) => setSelectedUserId(e.target.value)}
               className="w-full px-3 py-2 bg-white text-gray-900 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 outline-none"
             >
               <option value="">-- Select User --</option>
               {allUsers.map(user => (
                 <option key={user.id} value={user.id}>{user.firstname} {user.lastname} (@{user.user_name})</option>
               ))}
             </select>
          </div>
       </div>

       {selectedUserId && (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* --- Current Assignments Panel --- */}
                <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm h-full">
                    <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center">
                        <UserCheck className="w-5 h-5 mr-2 text-green-600" /> Current Access
                    </h3>
                    
                    <div className="space-y-6">
                        <div>
                            <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Assigned Units</h4>
                            {assignedUnitIds.length === 0 ? (
                                <p className="text-sm text-gray-400 italic">No direct unit assignments.</p>
                            ) : (
                                <div className="flex flex-wrap gap-2">
                                    {assignedUnitIds.map(id => (
                                        <div key={id} className="inline-flex items-center bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1.5 rounded-full text-sm font-medium">
                                            <Package className="w-3.5 h-3.5 mr-1.5" />
                                            {getUnitName(id)}
                                            <button onClick={() => handleRemoveUnit(id)} className="ml-2 hover:text-red-600 rounded-full p-0.5">
                                                <X className="w-3 h-3" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        <div>
                            <h4 className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Assigned Sub-Units</h4>
                            {assignedSubUnitIds.length === 0 ? (
                                <p className="text-sm text-gray-400 italic">No sub-unit assignments.</p>
                            ) : (
                                <div className="flex flex-wrap gap-2">
                                    {assignedSubUnitIds.map(id => (
                                        <div key={id} className="inline-flex items-center bg-purple-50 text-purple-700 border border-purple-200 px-3 py-1.5 rounded-full text-sm font-medium">
                                            <Network className="w-3.5 h-3.5 mr-1.5" />
                                            {getSubUnitName(id)}
                                            <button onClick={() => handleRemoveSubUnit(id)} className="ml-2 hover:text-red-600 rounded-full p-0.5">
                                                <X className="w-3 h-3" />
                                            </button>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* --- Add Assignment Panel --- */}
                <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm h-full">
                    <h3 className="text-lg font-semibold text-gray-900 mb-4 flex items-center">
                        <Plus className="w-5 h-5 mr-2 text-blue-600" /> Add Access
                    </h3>
                    
                    <div className="space-y-4">
                        <div>
                            <label className="block text-sm font-medium text-gray-700 mb-1">Select Unit</label>
                            <select
                                value={targetUnitId}
                                onChange={(e) => {
                                    setTargetUnitId(e.target.value);
                                    setTargetSubUnitId(''); // Reset sub-unit on unit change
                                }}
                                className="w-full border border-gray-300 rounded-md px-3 py-2 focus:ring-blue-500 outline-none"
                            >
                                <option value="">-- Select Unit --</option>
                                {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                            </select>
                        </div>

                        <div>
                            <label className={`block text-sm font-medium mb-1 ${!targetUnitId ? 'text-gray-400' : 'text-gray-700'}`}>
                                Select Sub-Unit (Optional)
                            </label>
                            <select
                                value={targetSubUnitId}
                                onChange={(e) => setTargetSubUnitId(e.target.value)}
                                disabled={!targetUnitId}
                                className="w-full border border-gray-300 rounded-md px-3 py-2 focus:ring-blue-500 outline-none disabled:bg-gray-50 disabled:text-gray-400"
                            >
                                <option value="">-- No Sub-Unit --</option>
                                {subUnits
                                    .filter(s => String(s.unit_id) === targetUnitId)
                                    .map(s => <option key={s.id} value={s.id}>{s.name}</option>)
                                }
                            </select>
                        </div>

                        <div className="pt-2">
                            <Button 
                                onClick={handleAddAssignment} 
                                disabled={!targetUnitId} 
                                className="w-full bg-gray-900 text-white hover:bg-gray-800 disabled:opacity-50"
                            >
                                <Check className="w-4 h-4 mr-2" /> Add to List
                            </Button>
                        </div>
                    </div>
                </div>
            </div>

            <div className="flex justify-end pt-6 border-t border-gray-200 mt-2">
                <Button onClick={handleSaveAssignments} disabled={isSubmitting} className="bg-green-600 hover:bg-green-700 text-white px-8">
                    {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />}
                    Save Changes
                </Button>
            </div>
          </>
       )}
    </div>
  );

  if (loading) return <div className="flex justify-center items-center h-full"><Loader2 className="w-8 h-8 animate-spin text-gray-500" /></div>;

  return (
    <div className="flex h-full overflow-hidden">
      <div className="w-64 bg-white border-r border-gray-200 p-4 flex-shrink-0">
        <div className="mb-6">
          <div className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-4 px-2">UNIT MANAGEMENT</div>
          <div className="space-y-1">
            {sidebarItems.map((item, index) => (
              <button
                key={index}
                onClick={() => setActivePage(item.title)}
                className={`w-full flex items-center space-x-3 px-3 py-2.5 rounded-lg text-left transition-colors ${
                  activePage === item.title ? 'bg-gray-100 text-gray-900 font-medium' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'
                }`}
              >
                <item.icon className={`w-4 h-4 ${activePage === item.title ? 'text-gray-900' : 'text-gray-400'}`} />
                <span className="text-sm">{item.title}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <div className="flex-1 p-8 bg-gray-50 overflow-y-auto">
        {activePage === 'Organizational Structure' ? renderStructure() : renderAssign()}
      </div>

      {/* Modals for Create/Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4" onClick={closeModal}>
          <div className="bg-white rounded-lg p-6 w-full max-w-md" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
               <h3 className="text-lg font-bold text-gray-900">
                  {modalType?.startsWith('create') ? 'Create' : 'Edit'} {modalType?.includes('Sub') ? 'Sub-Unit' : 'Unit'}
               </h3>
               <button onClick={closeModal}><X className="w-5 h-5 text-gray-500"/></button>
            </div>
            <form onSubmit={
               modalType?.includes('Unit') && !modalType.includes('Sub') 
               ? (modalType === 'createUnit' ? handleCreateUnit : handleEditUnit)
               : (modalType === 'createSubUnit' ? handleCreateSubUnit : handleEditSubUnit)
            } className="space-y-4">
               <Input label="Name" value={modalType?.includes('Sub') ? subUnitFormData.name : unitFormData.name} onChange={e => modalType?.includes('Sub') ? setSubUnitFormData(prev => ({...prev, name: e.target.value})) : setUnitFormData(prev => ({...prev, name: e.target.value}))} required />
               <Input label="Description" value={modalType?.includes('Sub') ? subUnitFormData.description : unitFormData.description} onChange={e => modalType?.includes('Sub') ? setSubUnitFormData(prev => ({...prev, description: e.target.value})) : setUnitFormData(prev => ({...prev, description: e.target.value}))} required />
               {modalType?.includes('Unit') && !modalType.includes('Sub') && (
                  <div>
                     <label className="block text-sm font-medium text-gray-700 mb-1">Unit Type</label>
                     <select
                        value={unitFormData.unit_type}
                        onChange={e => setUnitFormData(prev => ({...prev, unit_type: e.target.value}))}
                        className="w-full border border-gray-300 rounded-md px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500"
                     >
                        <option value="">General (no specific function)</option>
                        {unitTypes.map(t => (
                           <option key={t} value={t}>{t.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())}</option>
                        ))}
                     </select>
                     <p className="text-xs text-gray-500 mt-1">
                        Only users holding this role can be added as a member or head of this unit.
                     </p>
                  </div>
               )}
               {modalType?.includes('Sub') && (
                  <div>
                     <label className="block text-sm font-medium text-gray-700 mb-1">Parent Unit</label>
                     <select 
                        value={subUnitFormData.unit_id} 
                        onChange={e => setSubUnitFormData(prev => ({...prev, unit_id: e.target.value}))}
                        disabled={modalType === 'editSubUnit'}
                        className="w-full border border-gray-300 rounded-md px-3 py-2 outline-none focus:ring-2 focus:ring-blue-500"
                        required
                     >
                        <option value="" disabled>Select Unit</option>
                        {units.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
                     </select>
                  </div>
               )}
               <div className="flex justify-end pt-4">
                  <Button type="submit" disabled={isSubmitting} className="bg-gray-900 text-white w-full">
                     {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Save className="w-4 h-4 mr-2" />} Save
                  </Button>
               </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default UnitManagement;