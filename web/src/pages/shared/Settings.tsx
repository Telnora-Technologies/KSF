import React, { useEffect, useState } from 'react';
import { Loader2, Save, KeyRound, User as UserIcon } from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { useAuth } from '../../hooks/useAuth';
import { adminApi, userApi, ApiUser } from '../../services/api';

// Shared Settings page, used by every role's Layout (Admin, Access Control,
// Transport, Gideon, Crowd Control, Traffic Unit, Quick Response,
// Monitoring & Evaluation, Conductor, Surveillance). Matches the phone
// app's SettingsScreen (frontend/src/features/shared/screens/SettingsScreen.tsx):
// own profile (name/contact/photo), self-service password change, and
// read-only account info. Rendered inside each layout's white content area,
// so it uses neutral/white card styling that works against both the light
// and dark (Gideon) sidebar shells.
const Settings: React.FC = () => {
  const { user } = useAuth();

  const [profile, setProfile] = useState<ApiUser | null>(null);
  const [loadingProfile, setLoadingProfile] = useState(true);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  const [photo, setPhoto] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const [profileSaveSuccess, setProfileSaveSuccess] = useState<string | null>(null);

  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);

  const isAdmin = (profile?.roles ? (Array.isArray(profile.roles) ? profile.roles : [profile.roles]) : [])
    .some(r => r.role?.name === 'admin');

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
          setPhoto(res.data.photo || '');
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

  const handleProfileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profile) return;
    setProfileSaveError(null);
    setProfileSaveSuccess(null);
    setIsSavingProfile(true);
    try {
      const res = await adminApi.updateUser(profile.id, {
        contact,
        email,
        photo,
      });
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

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordSuccess(null);
    if (newPassword.length < 6) {
      setPasswordError('New password must be at least 6 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New password and confirmation do not match.');
      return;
    }
    setIsChangingPassword(true);
    try {
      const res = await adminApi.changePassword({ old_password: oldPassword, new_password: newPassword });
      if (res.success) {
        setPasswordSuccess('Password changed successfully.');
        setOldPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        throw new Error((res as any).message || 'Failed to change password.');
      }
    } catch (err: any) {
      setPasswordError(err.message || 'Failed to change password.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const roleNames = (profile?.roles ? (Array.isArray(profile.roles) ? profile.roles : [profile.roles]) : [])
    .map(r => r.role?.name)
    .filter(Boolean)
    .join(', ') || user?.selectedRole || '—';

  if (loadingProfile) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-gray-500" />
      </div>
    );
  }

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6">
      <div className="flex items-center space-x-3 mb-2">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <UserIcon className="w-5 h-5 text-gray-900" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
      </div>

      {profileError && (
        <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{profileError}</div>
      )}

      {/* Account info - read only */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <h2 className="text-sm font-semibold text-gray-900 mb-4">Account</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
          <div>
            <div className="text-xs font-medium text-gray-500 mb-1">Username</div>
            <div className="text-gray-900">{profile?.user_name || user?.username || '—'}</div>
          </div>
          <div>
            <div className="text-xs font-medium text-gray-500 mb-1">Full Name</div>
            <div className="text-gray-900">{profile ? `${profile.firstname} ${profile.lastname}` : '—'}</div>
          </div>
          <div>
            <div className="text-xs font-medium text-gray-500 mb-1">Role(s)</div>
            <div className="text-gray-900 capitalize">{roleNames.toString().replace(/_/g, ' ')}</div>
          </div>
          <div>
            <div className="text-xs font-medium text-gray-500 mb-1">Rank</div>
            <div className="text-gray-900">{profile?.rank || '—'}</div>
          </div>
        </div>
        <p className="text-xs text-gray-500 mt-4">
          Name, rank and role can only be changed by an Admin. Contact Admin if these need to change.
        </p>
      </div>

      {/* Profile - contact, email, photo */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <h2 className="text-sm font-semibold text-gray-900 mb-4">Profile</h2>
        <form onSubmit={handleProfileSubmit} className="space-y-4">
          {profileSaveError && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{profileSaveError}</div>}
          {profileSaveSuccess && <div className="p-3 text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md text-sm">{profileSaveSuccess}</div>}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Contact" id="contact" value={contact} onChange={e => setContact(e.target.value)} placeholder="Phone number" />
            <Input label="Email" id="email" type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@example.com" />
          </div>
          <Input label="Photo URL" id="photo" value={photo} onChange={e => setPhoto(e.target.value)} placeholder="https://..." />
          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={isSavingProfile} className="bg-gray-900 hover:bg-gray-800 text-white">
              {isSavingProfile ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
              Save Changes
            </Button>
          </div>
        </form>
      </div>

      {/* Change password */}
      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <h2 className="text-sm font-semibold text-gray-900 mb-1 flex items-center gap-2">
          <KeyRound className="w-4 h-4" /> Change Password
        </h2>
        <p className="text-xs text-gray-500 mb-4">Update your own login password.</p>
        <form onSubmit={handlePasswordSubmit} className="space-y-4">
          {passwordError && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md text-sm">{passwordError}</div>}
          {passwordSuccess && <div className="p-3 text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-md text-sm">{passwordSuccess}</div>}
          <Input label="Current Password" id="oldPassword" type="password" value={oldPassword} onChange={e => setOldPassword(e.target.value)} required />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="New Password" id="newPassword" type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required />
            <Input label="Confirm New Password" id="confirmPassword" type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required />
          </div>
          <div className="flex justify-end pt-2">
            <Button type="submit" disabled={isChangingPassword} className="bg-gray-900 hover:bg-gray-800 text-white">
              {isChangingPassword ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <KeyRound className="mr-2 h-4 w-4" />}
              Change Password
            </Button>
          </div>
        </form>
      </div>
      {isAdmin && (
        <p className="text-xs text-gray-400 text-center">
          Signed in as Admin — full user management is available from User Management.
        </p>
      )}
    </div>
  );
};

export default Settings;
