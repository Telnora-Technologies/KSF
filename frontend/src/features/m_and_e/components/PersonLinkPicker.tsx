import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, ScrollView, StyleSheet, ActivityIndicator } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSearchUsersQuery, useSearchBlacklistOtherUsersQuery } from '@/src/state/features/apiSlice';

// The person a blacklist entry is linked to, resolved at submit time by the
// caller (see add.tsx/edit.tsx handleSubmit):
//  - 'none'            -> neither user_id nor other_user_id is sent (a plain
//                          name-only record — still valid, matches the
//                          backend's existing optional fields).
//  - 'staff'            -> user_id = userId (an existing app user/workforce
//                          member).
//  - 'outsider_existing' -> other_user_id = otherUserId (an outsider already
//                          recorded in the system).
//  - 'outsider_new'      -> the caller must first create the OtherUsers
//                          record (via useCreateBlacklistOtherUserMutation)
//                          and then send its new id as other_user_id.
export type BlacklistLinkValue =
  | { type: 'none' }
  | { type: 'staff'; userId: number; label: string }
  | { type: 'outsider_existing'; otherUserId: number; label: string }
  | { type: 'outsider_new'; name: string; identity: string; contact: string; tag: 'regular' | 'VIP' };

interface Props {
  theme: any;
  value: BlacklistLinkValue;
  onChange: (value: BlacklistLinkValue) => void;
}

type TopMode = 'none' | 'staff' | 'outsider';
type OutsiderTab = 'search' | 'new';

const valueToTopMode = (v: BlacklistLinkValue): TopMode => {
  if (v.type === 'staff') return 'staff';
  if (v.type === 'outsider_existing' || v.type === 'outsider_new') return 'outsider';
  return 'none';
};

const PersonLinkPicker: React.FC<Props> = ({ theme, value, onChange }) => {
  const styles = createStyles(theme);
  const [topMode, setTopMode] = useState<TopMode>(valueToTopMode(value));
  const [outsiderTab, setOutsiderTab] = useState<OutsiderTab>(value.type === 'outsider_new' ? 'new' : 'search');

  const [staffSearch, setStaffSearch] = useState('');
  const [outsiderSearch, setOutsiderSearch] = useState('');

  const [newName, setNewName] = useState(value.type === 'outsider_new' ? value.name : '');
  const [newIdentity, setNewIdentity] = useState(value.type === 'outsider_new' ? value.identity : '');
  const [newContact, setNewContact] = useState(value.type === 'outsider_new' ? value.contact : '');
  // No tag picker in this simple form — every new outsider created here
  // starts tagged "regular"; VIP tagging is managed elsewhere (Admin's
  // other-user editor) and can be changed there afterwards.
  const newTag: 'regular' | 'VIP' = 'regular';

  const { data: staffResults, isFetching: isStaffSearching } = useSearchUsersQuery(
    { search: staffSearch, limit: 15 },
    { skip: topMode !== 'staff' || staffSearch.trim().length < 1 }
  );
  const { data: outsiderResults, isFetching: isOutsiderSearching } = useSearchBlacklistOtherUsersQuery(
    { search: outsiderSearch, limit: 15 },
    { skip: topMode !== 'outsider' || outsiderTab !== 'search' || outsiderSearch.trim().length < 1 }
  );

  const selectTopMode = (mode: TopMode) => {
    setTopMode(mode);
    if (mode === 'none') onChange({ type: 'none' });
    // For 'staff'/'outsider' we wait for an actual selection before calling
    // onChange, so a half-finished search doesn't silently submit a stale link.
  };

  const selectStaff = (id: number, label: string) => {
    onChange({ type: 'staff', userId: id, label });
  };

  const selectExistingOutsider = (id: number, label: string) => {
    onChange({ type: 'outsider_existing', otherUserId: id, label });
  };

  const syncNewOutsider = (patch: Partial<{ name: string; identity: string; contact: string; tag: 'regular' | 'VIP' }>) => {
    const next = {
      name: patch.name ?? newName,
      identity: patch.identity ?? newIdentity,
      contact: patch.contact ?? newContact,
      tag: patch.tag ?? newTag,
    };
    onChange({ type: 'outsider_new', ...next });
  };

  const currentLabel =
    value.type === 'staff' || value.type === 'outsider_existing' ? value.label : null;

  return (
    <View>
      <View style={styles.topSelector}>
        {(['none', 'staff', 'outsider'] as TopMode[]).map((mode) => (
          <TouchableOpacity
            key={mode}
            style={[styles.topButton, topMode === mode && styles.topButtonActive]}
            onPress={() => selectTopMode(mode)}
            accessibilityLabel={mode === 'none' ? 'Not linked' : mode === 'staff' ? 'App user (staff)' : 'Outsider'}
            accessibilityRole="button"
            accessibilityState={{ selected: topMode === mode }}
          >
            <Text style={[styles.topButtonText, topMode === mode && styles.topButtonTextActive]}>
              {mode === 'none' ? 'Not linked' : mode === 'staff' ? 'App user (staff)' : 'Outsider'}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      {currentLabel && topMode !== 'none' && (
        <View style={styles.selectedBanner}>
          <Ionicons name="checkmark-circle" size={16} color={theme.colors.primary} />
          <Text style={styles.selectedBannerText} numberOfLines={1}>Linked to: {currentLabel}</Text>
        </View>
      )}

      {topMode === 'staff' && (
        <View style={styles.searchBox}>
          <View style={styles.searchInputRow}>
            <Ionicons name="search-outline" size={18} color={theme.colors.textSecondary} />
            <TextInput
              style={styles.searchInput}
              placeholder="Type a staff member's name..."
              placeholderTextColor={theme.colors.textSecondary}
              value={staffSearch}
              onChangeText={setStaffSearch}
            />
            {isStaffSearching && <ActivityIndicator size="small" color={theme.colors.primary} />}
          </View>
          {staffSearch.trim().length > 0 && (
            <ScrollView style={styles.resultsList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
              {(staffResults?.users || []).length === 0 && !isStaffSearching ? (
                <Text style={styles.emptyResultsText}>No matching staff found</Text>
              ) : (
                (staffResults?.users || []).map((u) => {
                  const label = u.name || `${u.firstname || ''} ${u.lastname || ''}`.trim() || `User #${u.id}`;
                  return (
                    <TouchableOpacity
                      key={u.id}
                      style={styles.resultRow}
                      onPress={() => selectStaff(Number(u.id), label)}
                      accessibilityLabel={`Select ${label}`}
                      accessibilityRole="button"
                    >
                      <Text style={styles.resultRowText} numberOfLines={1}>{label}</Text>
                    </TouchableOpacity>
                  );
                })
              )}
            </ScrollView>
          )}
        </View>
      )}

      {topMode === 'outsider' && (
        <View>
          <View style={styles.subTabRow}>
            <TouchableOpacity
              style={[styles.subTabButton, outsiderTab === 'search' && styles.subTabButtonActive]}
              onPress={() => setOutsiderTab('search')}
              accessibilityLabel="Search existing"
              accessibilityRole="button"
              accessibilityState={{ selected: outsiderTab === 'search' }}
            >
              <Text style={[styles.subTabText, outsiderTab === 'search' && styles.subTabTextActive]}>Search existing</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.subTabButton, outsiderTab === 'new' && styles.subTabButtonActive]}
              onPress={() => { setOutsiderTab('new'); syncNewOutsider({}); }}
              accessibilityLabel="New person"
              accessibilityRole="button"
              accessibilityState={{ selected: outsiderTab === 'new' }}
            >
              <Text style={[styles.subTabText, outsiderTab === 'new' && styles.subTabTextActive]}>New person</Text>
            </TouchableOpacity>
          </View>

          {outsiderTab === 'search' ? (
            <View style={styles.searchBox}>
              <View style={styles.searchInputRow}>
                <Ionicons name="search-outline" size={18} color={theme.colors.textSecondary} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Type the outsider's name..."
                  placeholderTextColor={theme.colors.textSecondary}
                  value={outsiderSearch}
                  onChangeText={setOutsiderSearch}
                />
                {isOutsiderSearching && <ActivityIndicator size="small" color={theme.colors.primary} />}
              </View>
              {outsiderSearch.trim().length > 0 && (
                <ScrollView style={styles.resultsList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                  {(outsiderResults?.users || []).length === 0 && !isOutsiderSearching ? (
                    <Text style={styles.emptyResultsText}>No matching person found &mdash; use &quot;New person&quot; instead</Text>
                  ) : (
                    (outsiderResults?.users || []).map((o) => (
                      <TouchableOpacity
                        key={o.id}
                        style={styles.resultRow}
                        onPress={() => selectExistingOutsider(Number(o.id), o.name)}
                        accessibilityLabel={`Select ${o.name}`}
                        accessibilityRole="button"
                      >
                        <Text style={styles.resultRowText} numberOfLines={1}>{o.name}</Text>
                        {!!o.contact && <Text style={styles.resultRowSubText} numberOfLines={1}>{o.contact}</Text>}
                      </TouchableOpacity>
                    ))
                  )}
                </ScrollView>
              )}
            </View>
          ) : (
            <View style={styles.newPersonForm}>
              <Text style={styles.newPersonLabel}>Full Name *</Text>
              <TextInput
                style={styles.newPersonInput}
                placeholder="Outsider's full name"
                placeholderTextColor={theme.colors.textSecondary}
                value={newName}
                onChangeText={(t) => { setNewName(t); syncNewOutsider({ name: t }); }}
              />
              <Text style={styles.newPersonLabel}>Identification *</Text>
              <TextInput
                style={styles.newPersonInput}
                placeholder="ID/passport number"
                placeholderTextColor={theme.colors.textSecondary}
                value={newIdentity}
                onChangeText={(t) => { setNewIdentity(t); syncNewOutsider({ identity: t }); }}
              />
              <Text style={styles.newPersonLabel}>Contact *</Text>
              <TextInput
                style={styles.newPersonInput}
                placeholder="Phone number"
                placeholderTextColor={theme.colors.textSecondary}
                keyboardType="phone-pad"
                value={newContact}
                onChangeText={(t) => { setNewContact(t); syncNewOutsider({ contact: t }); }}
              />
              <Text style={styles.newPersonHint}>
                This creates a new outsider record. Required so this entry can be found again later.
              </Text>
            </View>
          )}
        </View>
      )}
    </View>
  );
};

const createStyles = (theme: any) => StyleSheet.create({
  topSelector: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  topButton: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: theme.colors.card,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  topButtonActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  topButtonText: { color: theme.colors.textSecondary, fontWeight: '600', fontSize: 12 },
  topButtonTextActive: { color: theme.colors.white },
  selectedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: theme.colors.primary + '15',
    borderRadius: 8,
    padding: 8,
    marginBottom: 10,
  },
  selectedBannerText: { color: theme.colors.text, fontSize: 13, fontWeight: '600', flex: 1 },
  searchBox: { marginBottom: 4 },
  searchInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 44,
    gap: 8,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchInput: { flex: 1, color: theme.colors.text, fontSize: 14 },
  resultsList: { maxHeight: 180, marginTop: 6 },
  resultRow: {
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.border,
  },
  resultRowText: { color: theme.colors.text, fontSize: 14, fontWeight: '500' },
  resultRowSubText: { color: theme.colors.textSecondary, fontSize: 12, marginTop: 2 },
  emptyResultsText: { color: theme.colors.textSecondary, fontSize: 13, padding: 10, textAlign: 'center' },
  subTabRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  subTabButton: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  subTabButtonActive: { borderColor: theme.colors.primary, backgroundColor: theme.colors.primary + '15' },
  subTabText: { color: theme.colors.textSecondary, fontSize: 12, fontWeight: '600' },
  subTabTextActive: { color: theme.colors.primary },
  newPersonForm: { gap: 4 },
  newPersonLabel: { color: theme.colors.text, fontSize: 12, fontWeight: '600', marginTop: 8, marginBottom: 4 },
  newPersonInput: {
    backgroundColor: theme.colors.card,
    borderRadius: 10,
    padding: 12,
    color: theme.colors.text,
    fontSize: 14,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  newPersonHint: { color: theme.colors.textSecondary, fontSize: 11, marginTop: 8 },
});

export default PersonLinkPicker;
