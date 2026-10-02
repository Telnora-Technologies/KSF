import React, { useState, useEffect, useRef } from 'react';
import {
  MapPin,
  Settings,
  Maximize2,
  Smartphone,
  Wifi,
  Clock,
  TrendingUp,
  TrendingDown,
  Locate
} from 'lucide-react';
import Button from '../../components/ui/Button';
import { adminApi, userApi, ApiUser, ApiLocationHistoryEntry } from '../../services/api';

declare global {
  interface Window {
    initMap: () => void;
    google: any;
  }
}

const GPSTracking: React.FC = () => {
  const [activePage, setActivePage] = useState<string>('Live Tracking');
  const [users, setUsers] = useState<ApiUser[]>([]);
  const [currentUser, setCurrentUser] = useState<ApiUser | null>(null);
  const [historyUserId, setHistoryUserId] = useState<string>('');
  const [locationHistory, setLocationHistory] = useState<ApiLocationHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (!historyUserId) {
      setLocationHistory([]);
      return;
    }
    setLoadingHistory(true);
    adminApi.getUserLocationHistory(Number(historyUserId), 100)
      .then(res => setLocationHistory(res.success ? res.data : []))
      .catch(() => setLocationHistory([]))
      .finally(() => setLoadingHistory(false));
  }, [historyUserId]);
  const [loading, setLoading] = useState(true);
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<any>(null);

  // Statistics State
  const [stats, setStats] = useState([
    {
      title: 'Active Personnel',
      value: '0',
      change: 'Loading...',
      trend: 'up',
      icon: Smartphone
    },
    {
      title: 'Online Status',
      value: '0%',
      change: 'Loading...',
      trend: 'up',
      icon: Wifi
    }
  ]);

  // Simplified Sidebar Items
  // "Routes" used to be a third tab here but had no case handler, falling
  // through to a generic "Coming Soon" placeholder - the phone app's own
  // GPS tracking (frontend/src/features/admin/screens/TrackingScreen.tsx)
  // has no distinct Routes concept either, just the live map (Live
  // Tracking) and per-person location history (History) this page already
  // implements. Removed rather than left as a fake placeholder.
  const sidebarItems = [
    { title: 'Live Tracking', icon: MapPin },
    { title: 'History', icon: Clock },
  ];

  // Initialize Map
  const initMap = React.useCallback(() => {
    if (!mapRef.current || !window.google) return;

    // Default center (Addis Ababa)
    let defaultCenter = { lat: 9.005401, lng: 38.763611 };
    
    // If current user has location, start there
    if (currentUser?.current_location?.latitude && currentUser?.current_location?.longitude) {
        defaultCenter = {
            lat: Number(currentUser.current_location.latitude),
            lng: Number(currentUser.current_location.longitude)
        };
    }

    const mapOptions = {
        center: defaultCenter,
        zoom: 12,
        mapTypeId: 'roadmap',
        styles: [ 
            { elementType: 'geometry', stylers: [{ color: '#242f3e' }] },
            { elementType: 'labels.text.stroke', stylers: [{ color: '#242f3e' }] },
            { elementType: 'labels.text.fill', stylers: [{ color: '#746855' }] },
            { featureType: 'administrative.locality', elementType: 'labels.text.fill', stylers: [{ color: '#d59563' }] },
            { featureType: 'poi', elementType: 'labels.text.fill', stylers: [{ color: '#d59563' }] },
            { featureType: 'poi.park', elementType: 'geometry', stylers: [{ color: '#263c3f' }] },
            { featureType: 'poi.park', elementType: 'labels.text.fill', stylers: [{ color: '#6b9a76' }] },
            { featureType: 'road', elementType: 'geometry', stylers: [{ color: '#38414e' }] },
            { featureType: 'road', elementType: 'geometry.stroke', stylers: [{ color: '#212a37' }] },
            { featureType: 'road', elementType: 'labels.text.fill', stylers: [{ color: '#9ca5b3' }] },
            { featureType: 'road.highway', elementType: 'geometry', stylers: [{ color: '#746855' }] },
            { featureType: 'road.highway', elementType: 'geometry.stroke', stylers: [{ color: '#1f2835' }] },
            { featureType: 'road.highway', elementType: 'labels.text.fill', stylers: [{ color: '#f3d19c' }] },
            { featureType: 'transit', elementType: 'geometry', stylers: [{ color: '#2f3948' }] },
            { featureType: 'transit.station', elementType: 'labels.text.fill', stylers: [{ color: '#d59563' }] },
            { featureType: 'water', elementType: 'geometry', stylers: [{ color: '#17263c' }] },
            { featureType: 'water', elementType: 'labels.text.fill', stylers: [{ color: '#515c6d' }] },
            { featureType: 'water', elementType: 'labels.text.stroke', stylers: [{ color: '#17263c' }] },
        ],
    };

    const map = new window.google.maps.Map(mapRef.current, mapOptions);
    mapInstanceRef.current = map;

    const bounds = new window.google.maps.LatLngBounds();
    let markersAdded = 0;

    // Helper to add marker
    const addMarker = (user: ApiUser, isSelf = false) => {
        if (user.current_location && user.current_location.latitude && user.current_location.longitude) {
            const position = {
                lat: Number(user.current_location.latitude),
                lng: Number(user.current_location.longitude),
            };

            // Create a marker for each user
            const marker = new window.google.maps.Marker({
                position: position,
                map: map,
                title: `${user.firstname} ${user.lastname}`,
                // Simple label with first letter of first name
                label: {
                    text: isSelf ? "ME" : user.firstname.charAt(0).toUpperCase(),
                    color: "white",
                    fontWeight: "bold",
                    fontSize: "12px"
                },
                animation: window.google.maps.Animation.DROP
            });

            // Info window content
            const infoWindow = new window.google.maps.InfoWindow({
                content: `
                    <div style="color: black; padding: 8px; min-width: 150px;">
                        <h4 style="margin: 0 0 5px 0; font-weight: bold; font-size: 14px;">${user.firstname} ${user.lastname} ${isSelf ? '(You)' : ''}</h4>
                        <p style="margin: 0; font-size: 12px; color: #333;">@${user.user_name}</p>
                        <p style="margin: 5px 0 0 0; font-size: 11px; color: #666;">
                           <strong style="color: #444;">Loc:</strong> ${user.current_location.address || 'Unknown'}
                        </p>
                        <p style="margin: 2px 0 0 0; font-size: 10px; color: #888;">
                           Updated: ${new Date(user.current_location.updated_at || user.updated_at).toLocaleTimeString()}
                        </p>
                    </div>
                `,
            });

            marker.addListener('click', () => {
                infoWindow.open(map, marker);
            });

            bounds.extend(position);
            markersAdded++;
        }
    };

    // Add markers for all users found in the list
    users.forEach(user => addMarker(user, user.id === currentUser?.id));

    // Ensure map fits all markers
    if (markersAdded > 0) {
        map.fitBounds(bounds);
        // If only one marker, zoom out a bit so it's not too close
        if (markersAdded === 1) {
             const listener = window.google.maps.event.addListener(map, "idle", () => { 
                map.setZoom(15); 
                window.google.maps.event.removeListener(listener); 
            });
        }
    }
  }, [users, currentUser]);

  // Locate Me Button Handler
  const handleLocateMe = async () => {
      setLoading(true);
      try {
          const res = await userApi.getUserProfile();
          if (res.success && res.data.current_location) {
              setCurrentUser(res.data);
              if (mapInstanceRef.current) {
                  const pos = {
                      lat: Number(res.data.current_location.latitude),
                      lng: Number(res.data.current_location.longitude)
                  };
                  mapInstanceRef.current.setCenter(pos);
                  mapInstanceRef.current.setZoom(15);
              }
          } else {
              alert("Your location is not available.");
          }
      } catch (error) {
          console.error("Failed to locate user:", error);
      } finally {
          setLoading(false);
      }
  };

  // Initial Data Fetch
  useEffect(() => {
    const fetchAndInitialize = async () => {
      setLoading(true);
      try {
        const [usersResponse, profileResponse] = await Promise.all([
            adminApi.getAllUsers(),
            userApi.getUserProfile()
        ]);

        if (profileResponse.success) {
            setCurrentUser(profileResponse.data);
        }

        if (usersResponse.success && Array.isArray(usersResponse.data)) {
          const fetchedUsers: ApiUser[] = usersResponse.data;
          setUsers(fetchedUsers);

          // Calculate stats
          const onlineUsers = fetchedUsers.filter(u => u.current_location).length;
          const onlinePercentage = fetchedUsers.length > 0 ? (onlineUsers / fetchedUsers.length) * 100 : 0;

          setStats(prevStats => [
            { ...prevStats[0], value: fetchedUsers.length.toLocaleString(), change: `${onlineUsers} Located` },
            { ...prevStats[1], value: `${onlinePercentage.toFixed(1)}%`, change: 'Fetched from API' },
          ]);
        }
      } catch (error) {
        console.error('Failed to fetch tracking data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchAndInitialize();
  }, []);

  // Load Map Script
  useEffect(() => {
    if (!loading) {
        if (window.google && window.google.maps) {
            initMap();
        } else {
            const existingScript = document.getElementById('googleMapsScript');
            if (!existingScript) {
                const script = document.createElement('script');
                script.id = 'googleMapsScript';
                const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
                script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&callback=initMap`;
                script.async = true;
                script.defer = true;
                window.initMap = initMap;
                document.head.appendChild(script);
                script.onerror = () => { console.error("Google Maps script failed to load."); };
            } else {
                 window.initMap = initMap;
                 if (window.google && window.google.maps) {
                     initMap();
                 }
            }
        }
    }
  }, [loading, users, initMap]);


  const renderMainContent = () => {
     if (loading && activePage === 'Live Tracking') {
        return (
             <div className="flex items-center justify-center h-full">
                 <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mr-3"></div>
                 Loading Tracking Data...
             </div>
        )
     }

    switch (activePage) {
      case 'Live Tracking':
        return (
          <>
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center flex-shrink-0">
                  <MapPin className="w-5 h-5 text-gray-900" />
                </div>
                <h1 className="text-2xl font-bold text-gray-900">GPS Tracking Control Center</h1>
              </div>
              <div className="flex items-center space-x-3">
                <Button className="bg-gray-900 hover:bg-gray-800 text-white" onClick={handleLocateMe}>
                  <Locate className="w-4 h-4 mr-2" />
                  Locate Me
                </Button>
                <Button
                  variant="outline"
                  className="text-gray-700 border-gray-300"
                  onClick={() => alert('GPS tracking settings (refresh interval, geofence sensitivity, etc.) are not configurable yet.')}
                >
                  Settings
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
              {stats.map((stat, index) => (
                <div key={index} className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
                  <div className="flex items-center justify-between mb-4">
                    <div className="text-sm text-gray-600">{stat.title}</div>
                    <stat.icon className="w-5 h-5 text-gray-600" />
                  </div>
                  <div className="text-2xl font-bold text-gray-900 mb-2">{stat.value}</div>
                  <div className="flex items-center text-sm">
                    {stat.trend === 'up' ? (
                      <TrendingUp className="w-4 h-4 text-green-600 mr-1" />
                    ) : stat.trend === 'down' ? (
                      <TrendingDown className="w-4 h-4 text-red-600 mr-1" />
                    ) : null }
                    <span className={stat.trend === 'up' ? 'text-green-600' : stat.trend === 'down' ? 'text-red-600' : 'text-gray-500'}>
                      {stat.change}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Map Section - Now Full Width */}
            <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm mb-6 h-[600px] flex flex-col">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-lg font-semibold text-gray-900">Live User Map</h3>
                <div className="flex items-center space-x-3">
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-gray-700 border-gray-300 "
                    onClick={() => {
                      const el = mapRef.current?.parentElement;
                      if (!el) return;
                      if (document.fullscreenElement) {
                        document.exitFullscreen();
                      } else {
                        el.requestFullscreen().catch(() => alert('Fullscreen is not supported in this browser.'));
                      }
                    }}
                  >
                    <Maximize2 className="w-4 h-4 mr-2" />
                    Fullscreen
                  </Button>
                </div>
              </div>

              <div className="flex-1 bg-gray-100 rounded-lg border border-gray-200 relative overflow-hidden">
                <div ref={mapRef} style={{ height: '100%', width: '100%' }}></div>
                 {loading && !mapInstanceRef.current && (
                       <div className="absolute inset-0 flex items-center justify-center bg-gray-100 rounded-lg z-10">
                          <div className="flex flex-col items-center">
                              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500 mb-2"></div>
                              <span className="text-gray-500 text-sm">Initializing Map...</span>
                          </div>
                       </div>
                  )}
              </div>
              
              <div className="mt-4 flex items-center gap-4 text-sm text-gray-600">
                  <div className="flex items-center"><span className="w-3 h-3 bg-red-500 rounded-full mr-2"></span> Users (Red Pin)</div>
                  <div className="flex items-center"><span className="w-3 h-3 bg-blue-500 rounded-full mr-2"></span> You (If available)</div>
              </div>
            </div>
          </>
        );
      case 'History':
        return (
          <div className="p-6">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center space-x-3">
                <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                  <Clock className="w-5 h-5 text-gray-900" />
                </div>
                <h1 className="text-2xl font-bold text-gray-900">Location History</h1>
              </div>
              <select
                value={historyUserId}
                onChange={(e) => setHistoryUserId(e.target.value)}
                className="px-4 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">Select a person...</option>
                {users.map(u => (
                  <option key={u.id} value={u.id}>{u.firstname} {u.lastname}</option>
                ))}
              </select>
            </div>

            {!historyUserId ? (
              <p className="text-gray-500 text-center py-12">Select a person above to see their recorded location history.</p>
            ) : loadingHistory ? (
              <p className="text-gray-500 text-center py-12">Loading...</p>
            ) : locationHistory.length === 0 ? (
              <p className="text-gray-500 text-center py-12">No location history recorded for this person yet.</p>
            ) : (
              <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-x-auto">
                <div className="min-w-[600px]">
                <div className="grid grid-cols-3 gap-4 px-4 py-3 bg-gray-50 rounded-t-lg text-sm font-medium text-gray-700">
                  <div>Time</div>
                  <div>Address</div>
                  <div>Coordinates</div>
                </div>
                <div className="divide-y divide-gray-200 max-h-[500px] overflow-y-auto">
                  {locationHistory.map(entry => (
                    <div key={entry.id} className="grid grid-cols-3 gap-4 px-4 py-3 text-sm">
                      <div className="text-gray-900">{new Date(entry.created_at).toLocaleString()}</div>
                      <div className="text-gray-700">{entry.address || 'Unknown'}</div>
                      <div className="text-gray-500 font-mono text-xs">{entry.latitude.toFixed(5)}, {entry.longitude.toFixed(5)}</div>
                    </div>
                  ))}
                </div>
                </div>
              </div>
            )}
          </div>
        );
      default:
        return (
          <div className="flex items-center justify-center h-full">
             <div className="flex items-center justify-between mb-6 w-full absolute top-6 px-6">
              <div className="flex items-center space-x-3">
                 {(() => {
                    const IconComponent = sidebarItems.find(item => item.title === activePage)?.icon || Settings;
                    return (
                        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
                            <IconComponent className="w-5 h-5 text-gray-900" />
                        </div>
                    );
                 })()}
                <h1 className="text-2xl font-bold text-gray-900">{activePage}</h1>
              </div>
            </div>
            <h2 className="text-xl font-semibold text-gray-500">
              {activePage} - Coming Soon...
            </h2>
          </div>
        );
    }
  };

  return (
    <div className="flex flex-col lg:flex-row h-full overflow-hidden">
      {/* Mobile tab bar - the vertical sidebar below doesn't fit a phone width */}
      <div className="lg:hidden flex-shrink-0 border-b border-gray-200 bg-white overflow-x-auto">
        <div className="flex gap-1 p-2 min-w-max">
          {sidebarItems.map((item, index) => (
            <button
              key={index}
              onClick={() => setActivePage(item.title)}
              className={`flex items-center space-x-2 px-3 py-2 rounded-lg text-left transition-colors whitespace-nowrap ${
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

      {/* Sidebar */}
      <div className="hidden lg:block w-64 bg-white border-r border-gray-200 p-4 flex-shrink-0">
        <div className="mb-6">
          <div className="text-xs font-medium text-gray-600 uppercase tracking-wider mb-3">MONITORING</div>
          <div className="space-y-1">
            {sidebarItems.map((item, index) => (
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
      <div className="flex-1 p-6 overflow-y-auto">
        {renderMainContent()}
      </div>
    </div>
  );
};

export default GPSTracking;