import React, { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Loader2, Save, Camera, UserCircle, Lock, ArrowLeftRight, Bell, BellOff, Info, LogOut, ChevronRight,
} from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import ChangePasswordModal from '../../components/modals/ChangePasswordModal';
import { useAuth } from '../../hooks/useAuth';
import { adminApi, userApi, notificationsApi, ApiUser } from '../../services/api';
import { requestWebPushPermission, currentWebPushPermission, startForegroundPushListener } from '../../utils/webPush';

// Shared Settings page, used by every role's Layout. Mirrors the phone's
// SettingsScreen (frontend/src/features/shared/screens/SettingsScreen.tsx):
// Account (photo + name + role), Security (Change Account Password, Switch
// Role when you hold more than one), Application (Notifications), About
// (App Version) and Logout. The phone's PIN Lock and Location Services rows
// are device features with no web equivalent. The web keeps its two extras,
// editing contact/email and enabling browser push, as cards below.
const APP_VERSION = '1.0.0';

const Settings: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [profile, setProfile] = useState<ApiUser | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const [profileSaveSuccess, setProfileSaveSuccess] = useState<string | null>(null);

  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [isPasswordModalOpen, setPasswordModalOpen] = useState(false);

  const [pushPermission, setPushPermission] = useState(currentWebPushPermission());
  const [isRequestingPush, setIsRequestingPush] = useState(false);
  const [pushError, setPushError] = useState<string | null>(null);
  const [pushRegistered, setPushRegistered] = useState(false);

  useEffect(() => {
    if (currentWebPushPermission() === 'granted') void handleEnablePush();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadProfile = async () => {
      setLoadingProfile(true);
      setProfileError(null);
      try {
        const res = await userApi.getUserProfile();
        if (cancelled) return;
        if (res.success && res.data) {
          setProfile(res.data);
          setContact(res.data.contact || '');
          setEmail(res.data.email || '');
        } else {
          setProfileError('Failed to load your profile.');
        }
      } catch (err: any) {
        if (!cancelled) setProfileError(err.message || 'Failed to load your profile.');
      } finally {
        if (!cancelled) setLoadingProfile(false);
      }
    };
    loadProfile();
    return () => { cancelled = true; };
  }, []);

  const handlePhotoPicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingPhoto(true);
    try {
      const dataUrl: string = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to pick image.'));
        reader.readAsDataURL(file);
      });
      const res = await userApi.updateUserPhoto(dataUrl);
      if (!res.success) throw new Error(res.message || 'Failed to update photo.');
      setProfile((p) => (p ? { ...p, photo: dataUrl } : p));
      alert('Profile photo updated successfully.');
    } catch (err: any) {
      alert(err?.message || 'Failed to update photo.');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setProfileSaveError(null);
    setProfileSaveSuccess(null);
    setIsSavingProfile(true);
    try {
      const res = await adminApi.updateUser(profile.id, { contact, email });
      if (res.success) {
        setProfile(res.data);
        setProfileSaveSuccess('Profile updated successfully.');
      } else {
        throw new Error((res as any).message || 'Failed to update profile.');
      }
    } catch (err: any) {
      setProfileSaveError(err.message || 'Failed to update profile.');
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Runs from the button. It also runs once when this page opens in a browser that
  // has ALREADY allowed notifications (no prompt is possible then), so a browser
  // whose first registration failed is registered again without any clicking.
  const handleEnablePush = async () => {
    setPushError(null);
    setPushRegistered(false);
    setIsRequestingPush(true);
    try {
      const result = await requestWebPushPermission();
      setPushPermission(currentWebPushPermission());
      if (!result.ok) {
        setPushError(result.reason);
        return;
      }
      const res = await notificationsApi.registerPushToken({ token: result.token, platform: 'web' });
      if (!res.success) {
        setPushError((res as any).message || 'Could not register this device for push notifications.');
      } else {
        setPushRegistered(true);
        startForegroundPushListener();
      }
    } catch (err: any) {
      setPushError(err.message || 'Could not enable push notifications.');
    } finally {
      setIsRequestingPush(false);
    }
  };

  const handleLogout = () => {
    if (window.confirm('Are you sure you want to logout?')) logout();
  };

  const profileRoles = (profile?.roles ? (Array.isArray(profile.roles) ? profile.roles : [profile.roles]) : [])
    .map((r) => r.role?.name)
    .filter(Boolean) as string[];
  const roleLabel = (user?.selectedRole || profileRoles[0] || 'No role').replace(/_/g, ' ');
  const displayName = profile ? `${profile.firstname} ${profile.lastname}`.trim() : 'User';
  const canSwitchRole = (user?.roles?.length ?? 0) > 1;

  const sectionTitle = 'text-xs font-bold uppercase tracking-[0.8px] text-gray-500 mb-3';
  const card = 'bg-white rounded-xl border border-gray-200 overflow-hidden';
  const rowBase = 'w-full flex items-center justify-between gap-3 p-4 text-left';
  const sep = <div className="h-px bg-gray-200 mx-4" />;

  const row = (Icon: React.ElementType, title: string, description: string, onClick?: () => void) => {
    const tour = title === 'Change Account Password' ? 'settings.change_password' : title === 'Switch Role' ? 'settings.switch_role' : undefined;
    const inner = (
      <>
        <span className="flex items-center gap-3 min-w-0">
          <Icon className="w-6 h-6 text-indigo-600 flex-shrink-0" />
          <span className="min-w-0">
            <span className="block text-base font-semibold text-gray-900">{title}</span>
            <span className="block text-[13px] text-gray-500 mt-0.5">{description}</span>
          </span>
        </span>
        {onClick && <ChevronRight className="w-5 h-5 text-gray-500 flex-shrink-0" />}
      </>
    );
    return onClick
      ? <button onClick={onClick} data-tour={tour} aria-label={title} className={`${rowBase} hover:bg-gray-50`}>{inner}</button>
      : <div className={rowBase}>{inner}</div>;
  };

  if (loadingProfile) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6">
      <h1 className="text-xl font-bold text-gray-900">Settings</h1>

      {profileError && (
        <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{profileError}</div>
      )}

      <section>
        <h2 className={sectionTitle}>Account</h2>
        <div className={`${card} p-4`}>
          <div className="flex items-center gap-4">
            <button
              onClick={() => fileRef.current?.click()}
              disabled={isUploadingPhoto}
              aria-label="Update profile photo"
              className="relative w-[72px] h-[72px] rounded-full bg-white border border-gray-200 flex items-center justify-center flex-shrink-0"
            >
              {profile?.photo ? (
                <img src={profile.photo} alt="" className="w-full h-full rounded-full object-cover" />
              ) : (
                <UserCircle className="w-14 h-14 text-indigo-600" />
              )}
              {isUploadingPhoto && <Loader2 className="absolute w-6 h-6 animate-spin text-indigo-600" />}
              <span className="absolute bottom-0 right-0 w-6 h-6 rounded-full bg-indigo-600 flex items-center justify-center">
                <Camera className="w-3.5 h-3.5 text-white" />
              </span>
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handlePhotoPicked} />
            <div>
              <div className="text-lg font-bold text-gray-900">{displayName}</div>
              <div className="text-sm text-gray-500 capitalize">{roleLabel}</div>
              <div className="text-xs text-gray-500 mt-1">Tap to update photo</div>
            </div>
          </div>
        </div>
      </section>

      <section>
        <h2 className={sectionTitle}>Security</h2>
        <div className={card}>
          {row(Lock, 'Change Account Password', 'Update your login password', () => setPasswordModalOpen(true))}
          {canSwitchRole && (
            <>
              {sep}
              {row(ArrowLeftRight, 'Switch Role', 'View this app as one of your other roles', () => navigate('/role-selector'))}
            </>
          )}
        </div>
      </section>

      <section>
        <h2 className={sectionTitle}>Application</h2>
        <div className={card}>
          {row(Bell, 'Notifications', 'View your notifications', () => navigate(`${location.pathname}?page=notifications`))}
        </div>
      </section>

      <section>
        <h2 className={sectionTitle}>About</h2>
        <div className={card}>
          {row(Info, 'App Version', APP_VERSION)}
        </div>
      </section>

      {/* Web-only extras (the phone edits these elsewhere / has no browser push) */}
      <section>
        <h2 className={sectionTitle}>Contact Details</h2>
        <div className={`${card} p-5`}>
          <form onSubmit={handleProfileSubmit} className="space-y-4">
            {profileSaveError && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{profileSaveError}</div>}
            {profileSaveSuccess && <div className="p-3 text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md text-sm">{profileSaveSuccess}</div>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Input type="tel" inputMode="tel" label="Contact" id="contact" value={contact} onChange={(e) => setContact(e.target.value)} placeholder="Phone number" className="bg-white border-gray-300 text-gray-900" />
              <Input label="Email" id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" className="bg-white border-gray-300 text-gray-900" />
            </div>
            <div className="flex justify-end">
              <Button type="submit" disabled={isSavingProfile} className="bg-gray-900 hover:bg-gray-800 text-white">
                {isSavingProfile ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                Save Changes
              </Button>
            </div>
          </form>
        </div>
      </section>

      <section>
        <h2 className={sectionTitle}>Push Notifications</h2>
        <div className={`${card} p-5`}>
          <p className="text-xs text-gray-500 mb-4">Get notified in this browser even when the dashboard tab isn't open.</p>
          {pushError && (
            <div className="p-3 mb-4 text-amber-800 bg-amber-50 border border-amber-300 rounded-md text-sm">{pushError}</div>
          )}
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-700">
              Status:{' '}
              {pushPermission === 'granted' && <span className="text-emerald-700 font-medium">{pushRegistered ? 'Enabled - this browser is registered' : 'Allowed'}</span>}
              {pushPermission === 'denied' && <span className="text-red-700 font-medium">Blocked by browser</span>}
              {pushPermission === 'default' && <span className="text-gray-500 font-medium">Not enabled</span>}
              {pushPermission === 'unsupported' && <span className="text-gray-500 font-medium">Not supported in this browser</span>}
            </div>
            <Button
              type="button"
              onClick={handleEnablePush}
              disabled={isRequestingPush || pushPermission === 'denied' || pushPermission === 'unsupported'}
              className="bg-gray-900 hover:bg-gray-800 text-white"
            >
              {isRequestingPush ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Bell className="mr-2 h-4 w-4" />}
              {pushPermission === 'granted' ? 'Register this browser again' : 'Enable Push Notifications'}
            </Button>
          </div>
          {pushPermission === 'denied' && (
            <p className="text-xs text-gray-500 mt-3 flex items-center gap-1">
              <BellOff className="w-3 h-3" /> Notifications were blocked for this site. Re-enable them from your browser's site settings to turn this back on.
            </p>
          )}
        </div>
      </section>

      <button
        onClick={handleLogout}
        aria-label="Logout"
        className="w-full flex items-center justify-center gap-2 bg-white border border-gray-200 rounded-xl p-4 text-base font-semibold text-red-500 hover:bg-red-50"
      >
        <LogOut className="w-6 h-6" /> Logout
      </button>

      <ChangePasswordModal isOpen={isPasswordModalOpen} onClose={() => setPasswordModalOpen(false)} />
    </div>
  );
};

export default Settings;
