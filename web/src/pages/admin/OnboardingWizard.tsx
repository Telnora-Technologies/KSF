import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Rocket, CheckCircle2, Loader2 } from 'lucide-react';
import {
  workforceApi,
  ApiOrganization,
  ApiRegion,
} from '../../services/api';

// Mirrors frontend/src/features/admin/screens/OnboardingWizardScreen.tsx
// (phone app) - a guided first-time-setup flow: Organization -> Location ->
// Workforce, reusing the exact same real mutations as the standalone admin
// pages. Department no longer exists as something an admin picks (the
// Organization/Location redesign - see pkg/workforce/model.go and
// usecase.AssignWorkforceID). Each step only advances after its own real
// API call succeeds, and every step lets the admin pick an existing record
// or create a new one, so re-running the wizard after a partial run never
// duplicates anything.
const STEPS = ['Organization', 'Location', 'Workforce'] as const;
type Step = typeof STEPS[number];

const OnboardingWizard: React.FC = () => {
  const navigate = useNavigate();
  const [stepIndex, setStepIndex] = useState(0);
  const step: Step = STEPS[stepIndex];

  const [organizations, setOrganizations] = useState<ApiOrganization[]>([]);
  const [locations, setLocations] = useState<ApiRegion[]>([]);
  const [loadingOrgs, setLoadingOrgs] = useState(true);
  const [loadingLocations, setLoadingLocations] = useState(false);

  const [organizationId, setOrganizationId] = useState<number | null>(null);
  const [organizationLabel, setOrganizationLabel] = useState('');
  const [locationId, setLocationId] = useState<number | null>(null);
  const [locationLabel, setLocationLabel] = useState('');
  const [assignedLabel, setAssignedLabel] = useState('');

  const [creatingNew, setCreatingNew] = useState(false);
  const [selectedExistingId, setSelectedExistingId] = useState<number | null>(null);
  const [newName, setNewName] = useState('');
  const [newCode, setNewCode] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [personName, setPersonName] = useState('');
  const [personAge, setPersonAge] = useState('');
  const [personPhone, setPersonPhone] = useState('');

  useEffect(() => {
    const fetchOrgs = async () => {
      setLoadingOrgs(true);
      try {
        const res = await workforceApi.getOrganizations();
        if (res.success) setOrganizations(res.data);
      } catch (err) { console.error(err); } finally { setLoadingOrgs(false); }
    };
    fetchOrgs();
  }, []);

  useEffect(() => {
    if (stepIndex < 1) return;
    const fetchLocations = async () => {
      setLoadingLocations(true);
      try {
        const res = await workforceApi.getAllRegions();
        if (res.success) setLocations(res.data);
      } catch (err) { console.error(err); } finally { setLoadingLocations(false); }
    };
    fetchLocations();
  }, [stepIndex]);

  const locationsInOrg = useMemo(
    () => locations.filter(l => l.organization_id === organizationId),
    [locations, organizationId]
  );

  const resetStepForm = () => {
    setCreatingNew(false);
    setSelectedExistingId(null);
    setNewName('');
    setNewCode('');
    setError(null);
    setPersonName('');
    setPersonAge('');
    setPersonPhone('');
  };

  const goToStep = (index: number) => {
    resetStepForm();
    setStepIndex(index);
  };

  const handleOrganizationNext = async () => {
    if (creatingNew || organizations.length === 0) {
      if (!newName.trim() || !newCode.trim()) return setError('Organization name and code are required.');
      setSaving(true);
      setError(null);
      try {
        const res = await workforceApi.createOrganization({ name: newName.trim(), code: newCode.trim().toUpperCase() });
        setOrganizationId(res.data.id);
        setOrganizationLabel(`${res.data.name} (${res.data.code})`);
        goToStep(1);
      } catch (err: any) {
        setError(err.message || 'Failed to create organization. Fix the issue and try again - nothing has advanced.');
      } finally { setSaving(false); }
      return;
    }
    if (!selectedExistingId) return setError('Choose an existing organization or create a new one.');
    const org = organizations.find(o => o.id === selectedExistingId);
    setOrganizationId(selectedExistingId);
    setOrganizationLabel(org ? `${org.name} (${org.code})` : String(selectedExistingId));
    goToStep(1);
  };

  const handleLocationNext = async () => {
    if (creatingNew || locationsInOrg.length === 0) {
      if (!newName.trim() || !newCode.trim()) return setError('Location name and code are required.');
      if (!organizationId) return setError('No organization selected - go back to Step 1.');
      setSaving(true);
      setError(null);
      try {
        const res = await workforceApi.createRegion({
          name: newName.trim(),
          expression: newCode.trim().toUpperCase(),
          organization_id: organizationId,
        });
        setLocationId(res.data.id);
        setLocationLabel(`${res.data.name} (${res.data.expression})`);
        goToStep(2);
      } catch (err: any) {
        setError(err.message || 'Failed to create location. Fix the issue and try again - nothing has advanced.');
      } finally { setSaving(false); }
      return;
    }
    if (!selectedExistingId) return setError('Choose an existing location or create a new one.');
    const loc = locationsInOrg.find(l => l.id === selectedExistingId);
    setLocationId(selectedExistingId);
    setLocationLabel(loc ? `${loc.name} (${loc.expression})` : String(selectedExistingId));
    goToStep(2);
  };

  const handleAssignWorkforce = async () => {
    const name = personName.trim().replace(/\s+/g, ' ');
    if (!name || name.length < 2) return setError('Name must be 2 to 120 characters.');
    const age = parseInt(personAge.trim(), 10);
    if (!/^[0-9]+$/.test(personAge.trim()) || age < 1 || age > 120) return setError('Age must be a whole number from 1 to 120.');
    if (!personPhone.trim()) return setError('Phone number is required.');
    if (!organizationId || !locationId) return setError('Missing organization or location - go back and complete those steps.');
    setSaving(true);
    setError(null);
    try {
      const res = await workforceApi.createWorkforceMember({ name, age, phone_number: personPhone.trim(), organization_id: organizationId, location_id: locationId });
      setAssignedLabel(res.data.label);
    } catch (err: any) {
      setError(err.message || 'Failed to assign workforce ID. Fix the issue and try again.');
    } finally { setSaving(false); }
  };

  const renderPickOrCreate = (
    existing: { id: number; name: string; expression?: string; code?: string }[],
    loading: boolean,
    placeholder: string,
  ) => (
    <>
      {existing.length > 0 && !creatingNew ? (
        <>
          <select
            value={selectedExistingId ?? ''}
            onChange={(e) => setSelectedExistingId(e.target.value ? Number(e.target.value) : null)}
            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">{placeholder}</option>
            {existing.map(e => (
              <option key={e.id} value={e.id}>{e.name}{e.expression || e.code ? ` (${e.expression || e.code})` : ''}</option>
            ))}
          </select>
          <button onClick={() => { setCreatingNew(true); setSelectedExistingId(null); }} className="text-sm font-semibold text-blue-600 hover:text-blue-800 mb-3">
            + Create a new one instead
          </button>
        </>
      ) : (
        <>
          {existing.length > 0 && (
            <button onClick={() => setCreatingNew(false)} className="text-sm font-semibold text-blue-600 hover:text-blue-800 mb-3 block">
              &larr; Pick an existing one instead
            </button>
          )}
          <input
            type="text" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name"
            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <input
            type="text" value={newCode} onChange={(e) => setNewCode(e.target.value.toUpperCase())} placeholder="Code (e.g. SEC, LAG)"
            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm mb-3 focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </>
      )}
      {loading && <Loader2 className="w-5 h-5 animate-spin text-blue-600" />}
    </>
  );

  const busy = saving;

  return (
    <div className="p-6 space-y-6 bg-gray-50 min-h-full">
      <div>
        <h1 className="text-2xl font-bold text-gray-900 flex items-center">
          <Rocket className="w-6 h-6 mr-3 text-blue-600" />
          Admin Setup
        </h1>
        <p className="text-sm text-gray-600 mt-1">Step {stepIndex + 1} of {STEPS.length}: {step}</p>
      </div>

      <div className="flex gap-2 max-w-xl">
        {STEPS.map((s, i) => (
          <div key={s} className={`flex-1 h-1.5 rounded-full ${i <= stepIndex ? 'bg-blue-600' : 'bg-gray-200'}`} />
        ))}
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-6 max-w-xl space-y-1">
        {organizationLabel && stepIndex > 0 && <p className="text-xs text-gray-500">Organization: {organizationLabel}</p>}
        {locationLabel && stepIndex > 1 && <p className="text-xs text-gray-500">Location: {locationLabel}</p>}

        {error && <div className="p-3 my-2 bg-red-50 border border-red-200 rounded-lg text-red-700 text-xs">{error}</div>}

        <div className="pt-2">
          {step === 'Organization' && renderPickOrCreate(organizations, loadingOrgs, '-- Select Organization --')}
          {step === 'Location' && renderPickOrCreate(locationsInOrg, loadingLocations, '-- Select Location --')}

          {step === 'Workforce' && (
            !assignedLabel ? (
              <div className="space-y-3">
                <p className="text-xs font-bold text-gray-500 uppercase">First person on the workforce</p>
                <input type="text" value={personName} onChange={(e) => setPersonName(e.target.value)} placeholder="Full name" className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm" />
                <input type="text" value={personAge} onChange={(e) => setPersonAge(e.target.value)} placeholder="Age" maxLength={3} className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm" />
                <input type="tel" inputMode="tel" value={personPhone} onChange={(e) => setPersonPhone(e.target.value)} placeholder="Phone number" className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm" />
              </div>
            ) : (
              <div className="flex flex-col items-center text-center py-4 gap-2">
                <CheckCircle2 className="w-9 h-9 text-green-600" />
                <p className="text-lg font-bold text-gray-900">Setup Complete</p>
                <p className="text-2xl font-extrabold text-blue-600">{assignedLabel}</p>
                <p className="text-xs text-gray-500">This ID was created - it now exists in the system.</p>
              </div>
            )
          )}
        </div>
      </div>

      <div className="flex gap-3 max-w-xl">
        {stepIndex > 0 && !assignedLabel && (
          <button onClick={() => goToStep(stepIndex - 1)} className="flex-1 py-3 rounded-lg border border-gray-300 text-gray-700 font-semibold hover:bg-gray-50">
            Back
          </button>
        )}
        {step === 'Workforce' ? (
          assignedLabel ? (
            <button onClick={() => navigate('/admin?page=workforce-management')} className="flex-[2] py-3 rounded-lg bg-blue-600 text-white font-bold hover:bg-blue-700">
              Go to Force Structure
            </button>
          ) : (
            <button onClick={handleAssignWorkforce} disabled={busy} className="flex-[2] flex items-center justify-center gap-2 py-3 rounded-lg bg-blue-600 text-white font-bold hover:bg-blue-700 disabled:opacity-50">
              {busy && <Loader2 className="w-4 h-4 animate-spin" />} {busy ? 'Assigning...' : 'Assign & Finish'}
            </button>
          )
        ) : (
          <button
            onClick={step === 'Organization' ? handleOrganizationNext : handleLocationNext}
            disabled={busy}
            className="flex-[2] flex items-center justify-center gap-2 py-3 rounded-lg bg-blue-600 text-white font-bold hover:bg-blue-700 disabled:opacity-50"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />} {busy ? `Saving ${step}` : 'Next'}
          </button>
        )}
      </div>
    </div>
  );
};

export default OnboardingWizard;
