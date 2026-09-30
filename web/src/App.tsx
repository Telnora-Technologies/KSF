import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import RoleSelector from './pages/RoleSelector';
import Dashboard from './pages/Dashboard';
import AdminLayout from './pages/admin/AdminLayout';
import AccessControlLayout from './pages/access-control/AccessControlLayout';
import TransportLayout from './pages/transport/TransportLayout';
import CoordinatorDashboard from './pages/transport/CoordinatorDashboard';
import GideonLayout from './pages/gideon/GideonLayout';

function App() {
  return (
    <Router>
      <AuthProvider>
        <div className="min-h-screen bg-gray-900">
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/role-selector" element={<RoleSelector />} />
            
            {/* Surveillance Dashboard */}
            <Route 
              path="/surveillance" 
              element={
                <ProtectedRoute requiredRole="surveillance">
                  <Dashboard />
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

            <Route path="/" element={<Navigate to="/login" replace />} />
          </Routes>
        </div>
      </AuthProvider>
    </Router>
  );
}

export default App;
