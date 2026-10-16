import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import RoleSelector from './pages/RoleSelector';
import AdminLayout from './pages/admin/AdminLayout';
import AccessControlLayout from './pages/access-control/AccessControlLayout';
import SurveillanceLayout from './pages/surveillance/SurveillanceLayout';
import TransportLayout from './pages/transport/TransportLayout';
import CoordinatorDashboard from './pages/transport/CoordinatorDashboard';
import GideonLayout from './pages/gideon/GideonLayout';
import CrowdControlLayout from './pages/crowd-control/CrowdControlLayout';
import TrafficUnitLayout from './pages/traffic-unit/TrafficUnitLayout';
import QuickResponseLayout from './pages/quick-response/QuickResponseLayout';
import MonitoringEvaluationLayout from './pages/monitoring-evaluation/MonitoringEvaluationLayout';
import InventoryLayout from './pages/inventory/InventoryLayout';
import SecretariatLayout from './pages/secretariat/SecretariatLayout';
import FinanceLayout from './pages/finance/FinanceLayout';
import ConductorLayout from './pages/conductor/ConductorLayout';
import TutorOverlay from './components/tutor/TutorOverlay';
import ConfirmPayment from './pages/public/ConfirmPayment';

function App() {
  return (
    <Router>
      <AuthProvider>
        <div className="min-h-screen bg-gray-900">
          <Routes>
            {/* PUBLIC, no sign-in: the page a payee opens from the link the Steward sent (outside every protected route) */}
            <Route path="/confirm/:token" element={<ConfirmPayment />} />
            <Route path="/login" element={<Login />} />
            <Route path="/role-selector" element={<RoleSelector />} />
            
            {/* Surveillance Dashboard */}
            <Route 
              path="/surveillance" 
              element={
                <ProtectedRoute requiredRole="surveillance">
                  <SurveillanceLayout />
                </ProtectedRoute>
              } 
            />
            
            {/* Admin Dashboard */}
            <Route 
              path="/admin" 
              element={
                <ProtectedRoute requiredRole="admin">
                  <AdminLayout />
                </ProtectedRoute>
              } 
            />
            
            {/* Access Control Dashboard */}
            <Route 
              path="/access-control" 
              element={
                <ProtectedRoute requiredRole="access_control">
                  <AccessControlLayout />
                </ProtectedRoute>
              } 
            />
            
            {/* Transport Dashboard - For Transport Lead and Dispatcher */}
            <Route 
              path="/transport" 
              element={
                <ProtectedRoute allowedRoles={['transport_lead', 'transport_dispatcher']}>
                  <TransportLayout />
                </ProtectedRoute>
              } 
            />
            
            {/* Coordinator Dashboard - For Transport Coordinators */}
            <Route 
              path="/coordinator" 
              element={
                <ProtectedRoute requiredRole="transport_coordinator">
                  <CoordinatorDashboard />
                </ProtectedRoute>
              } 
            />
            
            {/* Gideon Dashboard - Operation commander */}
            <Route
              path="/gideon"
              element={
                <ProtectedRoute requiredRole="gideon">
                  <GideonLayout />
                </ProtectedRoute>
              }
            />

            {/* Crowd Control Dashboard */}
            <Route
              path="/crowd-control"
              element={
                <ProtectedRoute requiredRole="crowd_control">
                  <CrowdControlLayout />
                </ProtectedRoute>
              }
            />

            {/* Traffic Unit Dashboard */}
            <Route
              path="/traffic-unit"
              element={
                <ProtectedRoute requiredRole="traffic_unit">
                  <TrafficUnitLayout />
                </ProtectedRoute>
              }
            />

            {/* Quick Response (QRF) Dashboard */}
            <Route
              path="/quick-response"
              element={
                <ProtectedRoute requiredRole="quick_response">
                  <QuickResponseLayout />
                </ProtectedRoute>
              }
            />

            {/* Monitoring & Evaluation Dashboard */}
            <Route
              path="/m-and-e"
              element={
                <ProtectedRoute requiredRole="monitoring_evaluation">
                  <MonitoringEvaluationLayout />
                </ProtectedRoute>
              }
            />

            <Route
              path="/inventory"
              element={
                <ProtectedRoute requiredRole="inventory">
                  <InventoryLayout />
                </ProtectedRoute>
              }
            />

            {/* Secretariat (the Secretary): meetings, minutes, actions, letters, notices, register, library */}
            <Route
              path="/secretariat/*"
              element={
                <ProtectedRoute requiredRole="secretariat">
                  <SecretariatLayout />
                </ProtectedRoute>
              }
            />

            {/* Finance (the Faithful Steward): only a person who holds the Finance role; the server refuses everyone else */}
            <Route
              path="/finance"
              element={
                <ProtectedRoute requiredRole="finance">
                  <FinanceLayout />
                </ProtectedRoute>
              }
            />

            {/* Transport Conductor Dashboard */}
            <Route
              path="/conductor"
              element={
                <ProtectedRoute requiredRole="transport_conductor">
                  <ConductorLayout />
                </ProtectedRoute>
              }
            />

            <Route path="/" element={<Navigate to="/login" replace />} />
          </Routes>
          {/* Interactive tutor: one overlay for every role, hidden on the login pages */}
          <TutorOverlay />
        </div>
      </AuthProvider>
    </Router>
  );
}

export default App;
