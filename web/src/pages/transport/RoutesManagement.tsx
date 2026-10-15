import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Search, Edit, Trash2, AlertTriangle, CheckCircle, Calendar, Map as MapIcon, ChevronRight } from 'lucide-react';
import { transportApi, chatApi } from '../../services/api';
import { TransportRoute, TransportProgram, TransportAlert, TransportTeamGroup } from '../../types';
import { getDispatcherId } from '../../utils/transportDispatcher';
import RouteDetail from './RouteDetail';

const emptyForm = {
  name: '',
  program_id: 0,
  meeting_point_address: '',
  meeting_point_lat: 0,
  meeting_point_lng: 0,
  pickup_time_window: '',
  expected_attendance: '',
  estimated_arrival: '',
  notes: '',
};

const Badge: React.FC<{ label: string; tone: 'warning' | 'success' }> = ({ label, tone }) => (
  <span
    className={`shrink-0 px-2.5 py-1 rounded-full text-xs font-bold ${
      tone === 'warning' ? 'bg-yellow-100 text-yellow-700' : 'bg-green-100 text-green-700'
    }`}
  >
    {label}
  </span>
);

const RoutesManagement: React.FC = () => {
  const navigate = useNavigate();
  const [routes, setRoutes] = useState<TransportRoute[]>([]);
  const [programs, setPrograms] = useState<TransportProgram[]>([]);
  const [alerts, setAlerts] = useState<TransportAlert[]>([]);
  const [team, setTeam] = useState<TransportTeamGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [programId, setProgramId] = useState<number | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingRoute, setEditingRoute] = useState<TransportRoute | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(null);
  const [formData, setFormData] = useState(emptyForm);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [messagingDispatcher, setMessagingDispatcher] = useState(false);

  // Same pick as the phone: the program being shown is the pickup-active one,
  // else the first one. (Web adds a selector so another program can be chosen.)
  const activeProgram = useMemo(
    () =>
      programs.find((p) => p.id === programId) ||
      programs.find((p) => p.status === 'pickup_active') ||
      programs[0],
    [programs, programId]
  );
  const dispatcherId = getDispatcherId(team, activeProgram);

  useEffect(() => {
    const init = async () => {
      try {
        const [progRes, teamRes] = await Promise.all([
          transportApi.getAllTransportPrograms(),
          transportApi.getMyTransportTeam().catch(() => null),
        ]);
        if (progRes.success) setPrograms(progRes.data || []);
        if (teamRes?.success) setTeam(teamRes.data || []);
      } catch (error) {
        console.error('Failed to fetch programs:', error);
      } finally {
        setLoading(false);
      }
    };
    init();
  }, []);

  const fetchRoutes = async (id?: number) => {
    if (!id) {
      setRoutes([]);
      setAlerts([]);
      return;
    }
    try {
      const [routesRes, alertsRes] = await Promise.all([
        transportApi.getTransportRoutesByProgram(id),
        transportApi.getProgramAlerts(id).catch(() => null),
      ]);
      if (routesRes.success) setRoutes(routesRes.data || []);
      if (alertsRes?.success) setAlerts((alertsRes.data || []).filter((a) => !a.is_resolved));
    } catch (error) {
      console.error('Failed to fetch routes:', error);
    }
  };

  useEffect(() => {
    fetchRoutes(activeProgram?.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProgram?.id]);

  const alertsByRoute = useMemo(() => {
    const map = new Map<number, number>();
    alerts.forEach((a) => {
      const id = a.route_id || 0;
      map.set(id, (map.get(id) || 0) + 1);
    });
    return map;
  }, [alerts]);

  const openCreateModal = () => {
    setEditingRoute(null);
    setFormData({ ...emptyForm, program_id: activeProgram?.id || 0 });
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = (route: TransportRoute) => {
    setEditingRoute(route);
    setFormData({
      name: route.name,
      program_id: route.program_id,
      meeting_point_address: route.meeting_point_address,
      meeting_point_lat: route.meeting_point_lat,
      meeting_point_lng: route.meeting_point_lng,
      pickup_time_window: route.pickup_time_window,
      expected_attendance: String(route.expected_attendance ?? ''),
      estimated_arrival: route.estimated_arrival || '',
      notes: route.notes || '',
    });
    setFormError('');
    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingRoute(null);
    setFormData(emptyForm);
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.program_id) {
      setFormError('Please select a program.');
      return;
    }
    if (
      !formData.name.trim() ||
      !formData.meeting_point_address.trim() ||
      !formData.pickup_time_window.trim() ||
      !(Number(formData.expected_attendance) > 0)
    ) {
      setFormError('Please fill in all required fields.');
      return;
    }
    setFormError('');
    setSaving(true);
    try {
      const payload = {
        program_id: formData.program_id,
        name: formData.name.trim(),
        meeting_point_address: formData.meeting_point_address.trim(),
        meeting_point_lat: Number(formData.meeting_point_lat) || 0,
        meeting_point_lng: Number(formData.meeting_point_lng) || 0,
        pickup_time_window: formData.pickup_time_window.trim(),
        expected_attendance: Number(formData.expected_attendance),
        estimated_arrival: formData.estimated_arrival.trim() || undefined,
        notes: formData.notes.trim() || undefined,
      };
      if (editingRoute) {
        await transportApi.updateTransportRoute(editingRoute.id, payload);
      } else {
        await transportApi.createTransportRoute(payload);
        window.alert('Route created successfully.');
      }
      const savedProgramId = formData.program_id;
      closeModal();
      if (savedProgramId !== activeProgram?.id) setProgramId(savedProgramId);
      else fetchRoutes(savedProgramId);
    } catch (error) {
      console.error('Failed to save route:', error);
      setFormError((error as { message?: string })?.message || 'Failed to create route.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (window.confirm('Are you sure you want to delete this route?')) {
      try {
        await transportApi.deleteTransportRoute(id);
        fetchRoutes(activeProgram?.id);
      } catch (error) {
        console.error('Failed to delete route:', error);
      }
    }
  };

  // Gets (or creates) the direct chat with the dispatcher, then opens Team Chat.
  const handleMessageDispatcher = async () => {
    if (!dispatcherId) {
      navigate('/transport?page=chat');
      return;
    }
    setMessagingDispatcher(true);
    try {
      await chatApi.createDirectChat(dispatcherId);
    } catch (error) {
      console.error('Failed to open chat with dispatcher:', error);
    } finally {
      setMessagingDispatcher(false);
      navigate('/transport?page=chat');
    }
  };

  const goBroadcast = () => navigate('/transport?page=emergency-push');

  const filteredRoutes = routes.filter(
    (route) =>
      route.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      route.meeting_point_address.toLowerCase().includes(searchTerm.toLowerCase())
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary-500"></div>
      </div>
    );
  }

  if (selectedRouteId !== null) {
    return <RouteDetail routeId={selectedRouteId} onBack={() => { setSelectedRouteId(null); fetchRoutes(activeProgram?.id); }} />;
  }

  const firstRoute = routes[0];
  const firstGap = firstRoute?.capacity_gap ?? 0;
  const inputCls = 'w-full px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500';

  return (
    <div className="space-y-4 max-w-4xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Routes Management</h1>
          {activeProgram?.name && <p className="text-gray-600">{activeProgram.name}</p>}
        </div>
        {programs.length > 1 && (
          <select
            value={activeProgram?.id || ''}
            onChange={(e) => setProgramId(Number(e.target.value))}
            className="px-4 py-2 border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
          >
            {programs.map((prog) => (
              <option key={prog.id} value={prog.id}>{prog.name}</option>
            ))}
          </select>
        )}
      </div>

      {/* Program hero */}
      {activeProgram && (
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4">
          <div className="flex items-center justify-between gap-3 mb-3">
            <div className="flex flex-wrap items-center gap-2 flex-1">
              {activeProgram.status === 'pickup_active'
                ? <AlertTriangle className="w-4 h-4 text-yellow-600" />
                : <CheckCircle className="w-4 h-4 text-green-600" />}
              <span className="text-[15px] font-bold text-gray-800">{activeProgram.name}</span>
              <span className="text-xs text-gray-500">{activeProgram.pickup_window || 'Today'}</span>
            </div>
            <Badge
              label={activeProgram.status === 'pickup_active' ? 'ACTIVE' : activeProgram.status.toUpperCase()}
              tone="warning"
            />
          </div>

          <div className="flex items-center gap-2 mb-3">
            <AlertTriangle className="w-4 h-4 text-red-500" />
            <span className="flex-1 text-sm font-bold text-gray-800">Route Alerts & Tasks ({alerts.length})</span>
            <ChevronRight className="w-4 h-4 text-gray-400" />
          </div>

          {firstRoute && firstGap < 0 && (
            <div className="bg-gray-50 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="flex-1 text-sm font-bold text-gray-800">
                  {firstRoute.name} {firstRoute.meeting_point_address}
                </span>
                <Badge label="SHORTAGE" tone="warning" />
              </div>
              <p className="text-xs font-semibold text-gray-800">
                {Math.abs(firstGap)} seats short{alerts.length ? ` | ${alerts.length} alert${alerts.length > 1 ? 's' : ''}` : ''}
              </p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => navigate('/transport?page=chat')} className="px-3 py-2 bg-yellow-500 text-white rounded-lg text-[11px] font-bold">
                  Follow Up
                </button>
                <button onClick={handleMessageDispatcher} disabled={messagingDispatcher} className="px-3 py-2 bg-gray-800 text-white rounded-lg text-[11px] font-bold disabled:opacity-60">
                  Message Dispatcher
                </button>
                <button onClick={goBroadcast} className="px-3 py-2 bg-primary-500 text-white rounded-lg text-[11px] font-bold">
                  Broadcast
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Routes Overview */}
      <div data-tour="trn.routes_list" className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[17px] font-bold text-gray-800">Routes Overview</h2>
          <button
            onClick={openCreateModal}
            data-tour="trn.add_route_button"
            className="flex items-center gap-1 px-2.5 py-1.5 bg-primary-500 text-white rounded-lg text-xs font-bold hover:bg-primary-600"
          >
            <Plus className="w-4 h-4" />
            <span>Add Route</span>
          </button>
        </div>

        {routes.length > 0 && (
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
            <input
              type="text"
              placeholder="Search routes..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-primary-500"
            />
          </div>
        )}

        {!activeProgram ? (
          <div className="flex flex-col items-center gap-2 py-6">
            <Calendar className="w-7 h-7 text-gray-400" />
            <p className="text-[13px] text-gray-500 text-center">No active pickup program right now</p>
          </div>
        ) : routes.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-6">
            <MapIcon className="w-7 h-7 text-gray-400" />
            <p className="text-[13px] text-gray-500 text-center">No routes set up for this program yet</p>
          </div>
        ) : filteredRoutes.length === 0 ? (
          <p className="text-[13px] text-gray-500 text-center py-6">No routes match your search</p>
        ) : null}

        {filteredRoutes.map((route) => {
          const gap = route.capacity_gap ?? 0;
          const routeIssues = alertsByRoute.get(route.id) || 0;
          const hasShortage = gap < 0;
          const statusLabel = hasShortage ? 'SHORTAGE' : route.status === 'active' ? 'OK' : route.status.toUpperCase();
          return (
            <div key={route.id} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-4 space-y-1.5">
              <div className="flex justify-between gap-3">
                <div className="flex flex-wrap items-center gap-1.5 flex-1">
                  <CheckCircle className={`w-[15px] h-[15px] ${hasShortage ? 'text-yellow-600' : 'text-green-600'}`} />
                  <span className="text-sm font-bold text-gray-800">{route.name}</span>
                  <span className="text-xs text-gray-500">{route.meeting_point_address}</span>
                </div>
                <Badge label={statusLabel} tone={hasShortage ? 'warning' : 'success'} />
              </div>

              <p className="text-xs font-semibold text-gray-800">
                {route.expected_attendance} Expected · {hasShortage ? `${Math.abs(gap)} short on seats` : `${gap} spare seats`}
              </p>
              {routeIssues > 0 && (
                <p className="text-[11px] text-gray-500">{routeIssues} alert{routeIssues > 1 ? 's' : ''}</p>
              )}

              <div className="flex items-center justify-between gap-3 pt-1">
                <span className="flex-1 text-[11px] text-gray-500">
                  {hasShortage ? `${Math.abs(gap)} seats short` : `Status: ${route.status}`}
                </span>
                <button
                  onClick={() => openEditModal(route)}
                  className="p-2 text-gray-400 hover:text-primary-500 hover:bg-gray-50 rounded-lg"
                  title="Edit route"
                >
                  <Edit className="w-4 h-4" />
                </button>
                <button
                  onClick={() => handleDelete(route.id)}
                  className="p-2 text-gray-400 hover:text-red-500 hover:bg-gray-50 rounded-lg"
                  title="Delete route"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setSelectedRouteId(route.id)}
                  className="px-3 py-2 bg-primary-500 text-white rounded-lg text-[11px] font-bold hover:bg-primary-600"
                  aria-label={`View routes for ${route.name}`}
                >
                  View Routes
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Bottom actions */}
      <div className="flex gap-3">
        <button
          onClick={handleMessageDispatcher}
          disabled={messagingDispatcher}
          className="flex-1 py-3 bg-primary-500 text-white rounded-xl text-xs font-bold hover:bg-primary-600 disabled:opacity-60"
        >
          Message Dispatcher
        </button>
        <button
          onClick={goBroadcast}
          data-tour="trn.routes_broadcast"
          className="flex-1 py-3 bg-gray-800 text-white rounded-xl text-xs font-bold hover:bg-gray-900"
        >
          Broadcast to Routes
        </button>
      </div>

      {/* Create / Edit Route */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-full max-w-lg mx-4 max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-gray-800 mb-4">{editingRoute ? 'Edit Route' : 'Create Route'}</h2>
            <h3 className="text-base font-bold text-gray-800 mb-3">Route Details</h3>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Program *</label>
                {programs.length === 0 ? (
                  <p className="text-[13px] text-gray-500">No transport programs exist yet — create one first from Add Program.</p>
                ) : (
                  <select
                    value={formData.program_id}
                    onChange={(e) => setFormData({ ...formData, program_id: parseInt(e.target.value, 10) })}
                    className={inputCls}
                  >
                    <option value={0}>-- Choose Program --</option>
                    {programs.map((prog) => (
                      <option key={prog.id} value={prog.id}>{prog.name}</option>
                    ))}
                  </select>
                )}
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Route Name *</label>
                <input
                  type="text"
                  value={formData.name}
                  placeholder="e.g., Route 1 - North Zone"
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Meeting Point Address *</label>
                <textarea
                  value={formData.meeting_point_address}
                  placeholder="Where riders gather for pickup"
                  rows={3}
                  onChange={(e) => setFormData({ ...formData, meeting_point_address: e.target.value })}
                  className={inputCls}
                />
              </div>
              {editingRoute && (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">Latitude</label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={formData.meeting_point_lat}
                      onChange={(e) => setFormData({ ...formData, meeting_point_lat: parseFloat(e.target.value) })}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-gray-700 mb-2">Longitude</label>
                    <input
                      type="number"
                      step="any"
                      inputMode="decimal"
                      value={formData.meeting_point_lng}
                      onChange={(e) => setFormData({ ...formData, meeting_point_lng: parseFloat(e.target.value) })}
                      className={inputCls}
                    />
                  </div>
                </div>
              )}
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Pickup Time Window *</label>
                <input
                  type="text"
                  placeholder="e.g., 06:30 - 08:30"
                  value={formData.pickup_time_window}
                  onChange={(e) => setFormData({ ...formData, pickup_time_window: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Expected Attendance *</label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="e.g., 40"
                  value={formData.expected_attendance}
                  onChange={(e) => setFormData({ ...formData, expected_attendance: e.target.value.replace(/[^0-9]/g, '') })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Estimated Arrival (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g., 08:45"
                  value={formData.estimated_arrival}
                  onChange={(e) => setFormData({ ...formData, estimated_arrival: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-2">Notes (Optional)</label>
                <textarea
                  value={formData.notes}
                  placeholder="Add any special coordination notes"
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  rows={4}
                  className={inputCls}
                />
              </div>
              {formError && <p className="text-sm text-red-600">{formError}</p>}
              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="flex-1 py-3 border border-gray-200 bg-white text-gray-800 font-semibold rounded-lg hover:bg-gray-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-3 bg-primary-500 text-white font-bold rounded-lg hover:bg-primary-600 disabled:opacity-70"
                >
                  {saving ? 'Saving...' : editingRoute ? 'Update Route' : 'Create Route'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default RoutesManagement;
