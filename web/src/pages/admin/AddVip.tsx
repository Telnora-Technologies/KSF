import React, { useState } from 'react';
import { UserPlus, Camera, Loader2 } from 'lucide-react';
import Button from '../../components/ui/Button';
import Input from '../../components/ui/Input';
import { vipMemberApi, ApiCreateVipMemberPayload } from '../../services/api';

const initialFormData: ApiCreateVipMemberPayload = {
  first_name: '', last_name: '', title: '', contact: '', photo: '',
};

// Mirrors the mobile app's own standalone "Add VIP" screen (reached from its
// own dashboard tile, titled "VIP Registry / New Access Profile") - a
// separate, quicker entry point from the full VIP Management page's own
// "Register VIP" tab, not a duplicate to remove. Same fields, same API.
const AddVip: React.FC = () => {
  const [formData, setFormData] = useState<ApiCreateVipMemberPayload>({ ...initialFormData });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => setFormData(prev => ({ ...prev, photo: reader.result as string }));
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      const res = await vipMemberApi.createVipMember(formData);
      if (!res.success) throw new Error((res as any).message || 'Failed to register VIP.');
      alert('VIP member registered successfully.');
      setFormData({ ...initialFormData });
    } catch (err: any) {
      setError(err.message || 'Failed to register VIP.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-4 sm:p-6 max-w-xl mx-auto">
      <div className="flex items-center gap-3 mb-6">
        <div className="w-8 h-8 bg-gray-100 rounded-lg flex items-center justify-center">
          <UserPlus className="w-5 h-5 text-gray-900" />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Add VIP</h1>
      </div>

      <div className="bg-white rounded-lg border border-gray-200 p-6 shadow-sm">
        <form onSubmit={handleSubmit} className="space-y-4">
          {error && <div className="p-3 text-red-700 bg-red-100 border border-red-300 rounded-md">{error}</div>}

          <div className="flex flex-col items-center gap-2 pb-2">
            <label className="relative cursor-pointer">
              <div className="w-24 h-24 rounded-full bg-gray-100 border border-gray-300 flex items-center justify-center overflow-hidden">
                {formData.photo ? (
                  <img src={formData.photo} alt="Preview" className="w-full h-full object-cover" />
                ) : (
                  <Camera className="w-7 h-7 text-gray-400" />
                )}
              </div>
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>
            <span className="text-xs text-gray-500">Tap to upload VIP photo</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input className="bg-white border-gray-300 text-gray-900" label="First Name" value={formData.first_name} onChange={e => setFormData({ ...formData, first_name: e.target.value })} required />
            <Input className="bg-white border-gray-300 text-gray-900" label="Last Name" value={formData.last_name} onChange={e => setFormData({ ...formData, last_name: e.target.value })} required />
          </div>
          <Input className="bg-white border-gray-300 text-gray-900" label="Title (Optional)" value={formData.title} onChange={e => setFormData({ ...formData, title: e.target.value })} placeholder="e.g. Foreign Dignitary" />
          <Input className="bg-white border-gray-300 text-gray-900" label="Contact (Optional)" value={formData.contact} onChange={e => setFormData({ ...formData, contact: e.target.value })} placeholder="Email or Phone Number" />

          <div className="flex justify-end pt-4">
            <Button type="submit" disabled={isSubmitting} className="bg-gray-900 hover:bg-gray-800 text-white">
              {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <UserPlus className="mr-2 h-4 w-4" />}
              Register VIP
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default AddVip;
