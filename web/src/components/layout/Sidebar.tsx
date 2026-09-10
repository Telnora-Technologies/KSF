import React from 'react';
import { 
  AlertTriangle, 
  Zap, 
  Tag, 
  Radio, 
  Bot, 
  X,
  Shield,
  Siren,
  Camera,
  Users,
  Package,
  MessageSquare,
  Phone,
  Megaphone
} from 'lucide-react';
import { cn } from '../../utils/cn';
import Button from '../ui/Button';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ isOpen, onClose }) => {
  return (
    <>
      {/* Mobile backdrop */}
      {isOpen && (
        <div 
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside className={cn(
        "fixed left-0 top-0 z-50 h-full w-72 bg-gray-900 border-r border-gray-700 transform transition-transform duration-300 ease-in-out lg:relative lg:translate-x-0",
        isOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="p-6 border-b border-gray-700">
            <div className="flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 bg-primary-600 rounded-lg flex items-center justify-center">
                  <Shield className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="font-semibold text-white">Koinonia Security Force</h2>
                  <p className="text-xs text-gray-400">Command Center</p>
                </div>
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={onClose}
                className="lg:hidden"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Navigation */}
          <div className="flex-1 overflow-y-auto p-4 space-y-6">
            {/* AI Alerts */}
            <div>
              <div className="flex items-center space-x-2 mb-3">
                <Bot className="w-4 h-4 text-primary-400" />
                <h3 className="font-medium text-white">AI Alerts</h3>
              </div>
              <div className="space-y-2">
                <div className="bg-error-900/30 border border-error-700 rounded-lg p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-error-400">Level 3 - 14:45</span>
                    <Button size="sm" className="text-xs h-6 px-2 bg-error-600">
                      View Feed
                    </Button>
                  </div>
                  <p className="text-sm text-gray-300">Unattended bag detected - Gate C</p>
                </div>

                <div className="bg-warning-900/30 border border-warning-700 rounded-lg p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-xs font-medium text-warning-400">Level 2 - 14:42</span>
                    <Button size="sm" className="text-xs h-6 px-2 bg-warning-600">
                      View Feed
                    </Button>
                  </div>
                  <p className="text-sm text-gray-300">Crowd clustering - Main Entrance</p>
                </div>
              </div>
            </div>

            {/* Quick Actions */}
            <div>
              <h3 className="font-medium text-white mb-3">Quick Actions</h3>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" className="bg-error-600 hover:bg-error-700 justify-start">
                  <Siren className="w-4 h-4 mr-2" />
                  Alert QRF
                </Button>
                <Button size="sm" className="bg-primary-600 hover:bg-primary-700 justify-start">
                  <Camera className="w-4 h-4 mr-2" />
                  Capture
                </Button>
                <Button size="sm" className="bg-warning-600 hover:bg-warning-700 justify-start">
                  <Tag className="w-4 h-4 mr-2" />
                  Tag Event
                </Button>
                <Button size="sm" className="bg-success-600 hover:bg-success-700 justify-start">
                  <Megaphone className="w-4 h-4 mr-2" />
                  Broadcast
                </Button>
              </div>
            </div>

            {/* Incident Tagging */}
            <div>
              <h3 className="font-medium text-white mb-3">Incident Tagging</h3>
              <div className="space-y-2">
                <div className="flex items-center justify-between p-2 bg-gray-800 rounded">
                  <div className="flex items-center space-x-2">
                    <div className="w-2 h-2 bg-warning-500 rounded-full"></div>
                    <span className="text-sm text-gray-300">Suspicious Behavior</span>
                  </div>
                </div>
                <div className="flex items-center justify-between p-2 bg-gray-800 rounded">
                  <div className="flex items-center space-x-2">
                    <div className="w-2 h-2 bg-error-500 rounded-full"></div>
                    <span className="text-sm text-gray-300">Unattended Object</span>
                  </div>
                </div>
                <div className="flex items-center justify-between p-2 bg-gray-800 rounded">
                  <div className="flex items-center space-x-2">
                    <div className="w-2 h-2 bg-gray-500 rounded-full"></div>
                    <span className="text-sm text-gray-300">Disturbance</span>
                  </div>
                </div>
                <div className="flex items-center justify-between p-2 bg-gray-800 rounded">
                  <div className="flex items-center space-x-2">
                    <div className="w-2 h-2 bg-primary-500 rounded-full"></div>
                    <span className="text-sm text-gray-300">Unauthorized Entry</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Communications */}
            <div>
              <h3 className="font-medium text-white mb-3">Communications</h3>
              <div className="space-y-2">
                <Button className="w-full justify-start bg-primary-600 hover:bg-primary-700">
                  <Radio className="w-4 h-4 mr-2" />
                  Push to Talk - QRF
                </Button>
                <Button className="w-full justify-start bg-primary-600 hover:bg-primary-700">
                  <Phone className="w-4 h-4 mr-2" />
                  Call Admin
                </Button>
              </div>
            </div>
          </div>

          {/* AI Assistant */}
          <div className="p-4 border-t border-gray-700">
            <div className="mb-3">
              <div className="flex items-center space-x-2 mb-2">
                <Bot className="w-4 h-4 text-success-400" />
                <span className="font-medium text-white">AI Assistant</span>
              </div>
              <div className="space-y-2 text-sm text-gray-400">
                <p><span className="text-blue-400">AI:</span> System check complete. 24/25 cameras online.</p>
                <p><span className="text-green-400">You:</span> Show latest alerts</p>
                <p><span className="text-blue-400">AI:</span> 2 active alerts: Level 3 at Gate C, Level 2 at Main Entrance.</p>
              </div>
            </div>
            <div className="flex items-center space-x-2">
              <input
                type="text"
                placeholder="Ask AI..."
                className="flex-1 text-sm px-3 py-2 bg-gray-800 text-gray-900 border border-gray-600 rounded-md text-white placeholder-gray-400"
              />
              <Button size="sm">
                <MessageSquare className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};

export default Sidebar;