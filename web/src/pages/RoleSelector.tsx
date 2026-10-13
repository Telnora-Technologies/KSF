import React, { useState } from 'react';
import { Shield, Eye, DoorOpen, Truck, Radio, MapPin, ArrowRight, Crosshair, Users, Siren, Zap, ClipboardCheck, Info, KeyRound, Package, ScrollText, Landmark } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import Button from '../components/ui/Button';
import ChangePasswordModal from '../components/modals/ChangePasswordModal';

const RoleSelector: React.FC = () => {
  const { user, selectRole, logout, refreshRoles } = useAuth();
  const [isPasswordModalOpen, setPasswordModalOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [checkedNothing, setCheckedNothing] = useState(false);

  const handleCheckAgain = async () => {
    setChecking(true);
    setCheckedNothing(false);
    const result = await refreshRoles();
    setChecking(false);
    if (result === 'same' || result === 'error') setCheckedNothing(true);
  };

  const roles = [
    {
      id: 'admin',
      title: 'Administrator',
      description: 'Full system access and management capabilities',
      icon: Shield,
      color: 'bg-blue-600', // Role icon color - kept for visual distinction
      hoverColor: 'hover:bg-blue-700', // Button hover color - kept
      features: [
        'User Management',
        'System Configuration',
        'Training Resources',
        'Performance Analytics',
        'Incident Management',
      ],
    },
    {
      id: 'surveillance',
      title: 'Surveillance Operator',
      description: 'Monitor security cameras and respond to alerts',
      icon: Eye,
      color: 'bg-green-600', // Role icon color - kept for visual distinction
      hoverColor: 'hover:bg-green-700', // Button hover color - kept
      features: [
        'Live Camera Monitoring',
        'AI Alert Management',
        'Incident Tagging',
        'Communication Center',
        'Data Capture',
      ],
    },
    {
      id: 'access_control',
      title: 'Access Control',
      description: 'Manage building access and security permissions',
      icon: DoorOpen,
      color: 'bg-purple-600', // Role icon color - kept for visual distinction
      hoverColor: 'hover:bg-purple-700', // Button hover color - kept
      features: [
        'Entry Management',
        'Badge Administration',
        'Vehicle Access Control',
        'Lost & Found',
        'Access Analytics',
      ],
    },
    {
      id: 'crowd_control',
      title: 'Crowd Control',
      description: 'Manage crowd flow, capacity and public safety on the ground',
      icon: Users,
      color: 'bg-pink-600',
      hoverColor: 'hover:bg-pink-700',
      features: [
        'Crowd Monitoring',
        'Incident Reporting',
        'Capacity Management',
      ],
    },
    {
      id: 'traffic_unit',
      title: 'Traffic Unit',
      description: 'Direct traffic flow and manage road incidents',
      icon: Siren,
      color: 'bg-yellow-600',
      hoverColor: 'hover:bg-yellow-700',
      features: [
        'Traffic Monitoring',
        'Incident Reporting',
        'Route Management',
      ],
    },
    {
      id: 'quick_response',
      title: 'Quick Response Force',
      description: 'Respond rapidly to escalated and critical incidents',
      icon: Zap,
      color: 'bg-red-700',
      hoverColor: 'hover:bg-red-800',
      features: [
        'Incident Response',
        'Escalation Queue',
        'Real-Time Dispatch',
      ],
    },
    {
      id: 'monitoring_evaluation',
      title: 'M & E',
      description: 'Oversight and evaluation without being part of the response chain',
      icon: ClipboardCheck,
      color: 'bg-cyan-600',
      hoverColor: 'hover:bg-cyan-700',
      features: [
        'Blacklist Review',
        'Audit & Compliance',
        'Recurring Risk Patterns',
      ],
    },
    {
      id: 'inventory',
      title: 'Inventory',
      description: 'Keep what the force owns, issue it and take it back (the Guardian)',
      icon: Package,
      color: 'bg-emerald-600',
      hoverColor: 'hover:bg-emerald-700',
      features: [
        'Items & Stock',
        'Issue & Return',
        'Equipment Requests',
      ],
    },
    {
      id: 'secretariat',
      title: 'Secretariat',
      description: 'Meetings, minutes, letters and the force records (the Secretary)',
      icon: ScrollText,
      color: 'bg-sky-700',
      hoverColor: 'hover:bg-sky-800',
      features: [
        'Meetings & Minutes',
        'Actions & Letters',
        'Notices & Register',
      ],
    },
    {
      id: 'finance',
      title: 'Finance',
      description: 'Keep the money of the department faithfully: money in, payments, budgets and reports (the Faithful Steward)',
      icon: Landmark,
      color: 'bg-teal-700',
      hoverColor: 'hover:bg-teal-800',
      features: [
        'Money In & Payments',
        'Budgets & Accounts',
        'Reports',
      ],
    },
    {
      id: 'transport_lead',
      title: 'Transport Lead',
      description: 'Oversee fleet operations and transport programs',
      icon: Truck,
      color: 'bg-orange-600',
      hoverColor: 'hover:bg-orange-700',
      features: [
        'Fleet Management',
        'Route Oversight',
        'Program Management',
        'Transport Analytics',
      ],
    },
    {
      id: 'transport_dispatcher',
      title: 'Dispatcher',
      description: 'Coordinate routes and vehicle assignments',
      icon: Radio,
      color: 'bg-teal-600',
      hoverColor: 'hover:bg-teal-700',
      features: [
        'Route Assignment',
        'Live Vehicle Tracking',
        'Dispatch Communications',
      ],
    },
    {
      id: 'transport_coordinator',
      title: 'Coordinator',
      description: 'Coordinate pickups, drop-offs and program schedules',
      icon: MapPin,
      color: 'bg-indigo-600',
      hoverColor: 'hover:bg-indigo-700',
      features: [
        'Program Schedules',
        'Pickup & Drop-off Coordination',
      ],
    },
    {
      id: 'transport_conductor',
      title: 'Conductor',
      description: 'Manage passengers and vehicle operations on the ground',
      icon: Truck,
      color: 'bg-lime-600',
      hoverColor: 'hover:bg-lime-700',
      features: [
        'Passenger Management',
        'Vehicle Operations',
      ],
    },
    {
      id: 'gideon',
      title: 'Gideon',
      description: 'Command an operation: incidents, broadcasts, team and shifts',
      icon: Crosshair,
      color: 'bg-red-600',
      hoverColor: 'hover:bg-red-700',
      features: [
        'Operation Command Center',
        'Incident Oversight & Escalation',
        'Team Tracking & Broadcasts',
        'Shift Scheduling',
      ],
    },
  ];

  const availableRoles = roles.filter((role) => user?.roles.includes(role.id as any));

  const handleRoleSelect = (roleId: string) => {
    selectRole(roleId as any);
  };

  return (
    // Changed background to light gray
    <div className="min-h-screen bg-gray-100 flex items-center justify-center p-4">
      <div className="max-w-6xl w-full">
        {/* Header */}
        <div className="text-center mb-12">
          <div className="flex items-center justify-center space-x-3 mb-6">
            {/* Adjusted header icon background and text color */}
            <div className="w-12 h-12 bg-gray-200 rounded-lg flex items-center justify-center">
              <Shield className="w-6 h-6 text-gray-700" />
            </div>
            {/* Adjusted header text color */}
            <h1 className="text-3xl font-bold text-gray-900">
              KSF Command Center
            </h1>
          </div>
          {/* Adjusted subheader text colors */}
          <h2 className="text-xl text-gray-700 mb-2">Select Your Role</h2>
          <p className="text-gray-600">
            Welcome back, {user?.firstName} {user?.lastName}. Choose your
            operational role to continue.
          </p>
        </div>

        {/* Not on an active operation - mirrors the phone app's
            RoleSelectorScreen empty state instead of refusing login outright */}
        {availableRoles.length === 0 && (
          <div className="max-w-md mx-auto bg-white rounded-xl border border-gray-200 p-8 text-center space-y-4 mb-12">
            <Info className="w-8 h-8 text-gray-400 mx-auto" />
            <h3 className="text-lg font-bold text-gray-900">You&apos;re not on an active operation right now.</h3>
            <p className="text-sm text-gray-600">
              Your access returns when an admin puts you on an operation that is running.
              You can check again, or change your password below.
            </p>
            <Button
              onClick={handleCheckAgain}
              disabled={checking}
              className="bg-gray-900 hover:bg-gray-800 text-white"
            >
              {checking ? 'Checking...' : 'Check again'}
            </Button>
            {checkedNothing && (
              <p className="text-sm text-gray-500">Still not on an active operation.</p>
            )}
          </div>
        )}

        {/* Role Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
          {availableRoles.map((role) => (
            <div
              key={role.id}
              // Changed card background, border, hover border, and shadow
              className="bg-white rounded-xl border border-gray-200 p-8 hover:border-gray-300 transition-all duration-300 hover:shadow-lg group cursor-pointer"
              onClick={() => handleRoleSelect(role.id)}
            >
              {/* Role Icon styles remain the same for distinction */}
              <div
                className={`w-16 h-16 ${role.color} rounded-lg flex items-center justify-center mb-6 group-hover:scale-110 transition-transform duration-300`}
              >
                <role.icon className="w-8 h-8 text-white" />
              </div>

              {/* Role Info - adjusted text colors */}
              <div className="mb-6">
                <h3 className="text-xl font-bold text-gray-900 mb-3">
                  {role.title}
                </h3>
                <p className="text-gray-600 text-sm leading-relaxed">
                  {role.description}
                </p>
              </div>

              {/* Features List - adjusted text colors */}
              <div className="mb-8">
                <h4 className="text-sm font-medium text-gray-700 mb-3">
                  Key Features:
                </h4>
                <ul className="space-y-2">
                  {role.features.map((feature, index) => (
                    <li
                      key={index}
                      className="flex items-center text-sm text-gray-600"
                    >
                      {/* Adjusted bullet point color */}
                      <div className="w-1.5 h-1.5 bg-gray-400 rounded-full mr-3"></div>
                      {feature}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Select Button styles remain the same */}
              <Button
                className={`w-full ${role.color} ${role.hoverColor} text-white font-medium py-3 group-hover:shadow-md transition-all duration-300`}
                onClick={(e) => {
                  e.stopPropagation();
                  handleRoleSelect(role.id);
                }}
              >
                <span>Select {role.title}</span>
                <ArrowRight className="w-4 h-4 ml-2 group-hover:translate-x-1 transition-transform duration-300" />
              </Button>
            </div>
          ))}
        </div>

        {/* Footer - adjusted text colors */}
        <div className="text-center mt-12 space-y-3">
          {availableRoles.length > 0 && (
            <p className="text-gray-600 text-sm">
              Your access level: {user?.roles.join(', ').toUpperCase()}
            </p>
          )}
          <button
            onClick={() => setPasswordModalOpen(true)}
            className="flex items-center justify-center gap-1.5 text-gray-600 hover:text-gray-800 text-sm mx-auto"
          >
            <KeyRound className="w-3.5 h-3.5" /> Change password
          </button>
          <button
            onClick={() => logout()}
            className="text-gray-500 hover:text-gray-700 text-sm mt-2 underline"
          >
            Sign out and use different account
          </button>
        </div>
      </div>
      <ChangePasswordModal isOpen={isPasswordModalOpen} onClose={() => setPasswordModalOpen(false)} />
    </div>
  );
};

export default RoleSelector;