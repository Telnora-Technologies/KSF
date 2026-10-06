import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  ActivityIndicator,
  Alert,
  Modal
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useGetLostFoundItemsQuery, useClaimLostFoundItemMutation } from '../../../state/features/apiSlice';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';


// The server never sends a status or an item name for a lost/found item. It
// sends `type`, `description`, `address`, `creator` and, once someone has
// collected the item, `claimer_name`. Everything below is derived from those:
// an item is "Returned" once it has a claimer, otherwise "Awaiting" (shown as
// "High Value" when its description says so).
const isReturned = (item: any): boolean => !!(item?.claimer_name && String(item.claimer_name).trim());
const isHighValue = (item: any): boolean => /high value|valuable/i.test(item?.description || '');
const displayStatus = (item: any): 'Returned' | 'High Value' | 'Awaiting' =>
  isReturned(item) ? 'Returned' : isHighValue(item) ? 'High Value' : 'Awaiting';
const iconForType = (type?: string): any => {
  const t = (type || '').toLowerCase();
  if (t.includes('phone')) return 'phone-portrait-outline';
  if (t.includes('wallet')) return 'wallet-outline';
  if (t.includes('key')) return 'key-outline';
  if (t.includes('laptop') || t.includes('macbook')) return 'laptop-outline';
  return 'cube-outline';
};
const personLabel = (p?: { firstname?: string; lastname?: string; user_name?: string } | null): string =>
  (p ? [p.firstname, p.lastname].filter(Boolean).join(' ') || p.user_name : '') || 'Unknown';

const FilterTab = ({
  title,
  isActive,
  onPress,
  styles
}: {
  title: string;
  isActive: boolean;
  onPress: () => void;
  styles: any;
}) => (
  <TouchableOpacity
    style={[styles.filterTab, isActive && styles.filterTabActive]}
    onPress={onPress}
    accessibilityLabel={title}
    accessibilityRole="button"
  >
    <Text style={[styles.filterTabText, isActive && styles.filterTabTextActive]}>
      {title}
    </Text>
  </TouchableOpacity>
);

const ItemCard = ({
  item,
  onViewDetails,
  onMarkReturned,
  styles,
  theme
}: {
  item: any;
  onViewDetails: () => void;
  onMarkReturned: () => void;
  styles: any;
  theme: AppTheme;
}) => {
  // Fixed-contrast pastel badge pairs (light background + matching saturated
  // text) - same established convention as StatusBadge.tsx and
  // BlacklistScreen.tsx's threatColors: deliberately identical in light and
  // dark mode for legibility, not tied to app theme, so left as literals.
  // 'High Value' (purple) has no matching semantic token at all.
  const statusConfig: Record<string, { color: string; bg: string; label: string }> = {
    Escalated: { color: '#DC3545', bg: '#FFE5E5', label: 'Escalated' },
    Awaiting: { color: '#856404', bg: '#FFF3CD', label: 'Awaiting' },
    'High Value': { color: '#7C3AED', bg: '#EDE9FE', label: 'High Value' },
    Returned: { color: '#16A34A', bg: '#D1FAE5', label: 'Returned' }
  };

  const returned = isReturned(item);
  const config = statusConfig[displayStatus(item)];

  return (
    <View style={styles.itemCard}>
      <View style={styles.itemHeader}>
        <View style={styles.itemLeft}>
          <View style={styles.itemIconContainer}>
            <Ionicons name={iconForType(item.type)} size={24} color={theme.colors.textSecondary} />
          </View>
          <View style={styles.itemInfo}>
            <View style={styles.itemTitleRow}>
              <Text style={styles.itemName}>{item.type}</Text>
              <View style={[styles.statusBadge, { backgroundColor: config.bg }]}>
                <Text style={[styles.statusText, { color: config.color }]}>
                  {config.label}
                </Text>
              </View>
            </View>
            <Text style={styles.itemDescription}>{item.description || item.type}</Text>
          </View>
        </View>
      </View>

      <View style={styles.itemDetails}>
        <View style={styles.detailRow}>
          <Ionicons name="location" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.detailText}>Found: {item.address?.name || 'Unknown location'}</Text>
        </View>
        <View style={styles.detailRow}>
          <Ionicons name="person" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.detailText}>Tagged by: {personLabel(item.creator)}</Text>
        </View>
        <View style={styles.detailRow}>
          <Ionicons name="time" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.detailText}>{item.created_at ? new Date(item.created_at).toLocaleString() : item.time || 'Unknown time'}</Text>
        </View>
        <View style={styles.detailRow}>
          <Ionicons name="pricetag" size={16} color={theme.colors.textSecondary} />
          <Text style={styles.detailText}>Item ID: {item.id}</Text>
        </View>
      </View>

      <View style={styles.itemActions}>
        <TouchableOpacity
          style={styles.viewDetailsButton}
          onPress={onViewDetails}
          accessibilityLabel={`View details for ${item.type || 'item'}`}
          accessibilityRole="button"
        >
          <Text style={styles.viewDetailsButtonText}>View Details</Text>
        </TouchableOpacity>
        {!returned && (
          <TouchableOpacity
            style={styles.markReturnedButton}
            onPress={onMarkReturned}
            accessibilityLabel={`Mark ${item.type || 'item'} returned`}
            accessibilityRole="button"
          >
            <Text style={styles.markReturnedButtonText}>Mark Returned</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
};

const LostFoundScreen = () => {
  const theme = useAppTheme();
  const styles = React.useMemo(() => createStyles(theme), [theme]);
  const [activeFilter, setActiveFilter] = useState('All Items');
  const [searchText, setSearchText] = useState('');

  const filters = ['All Items', 'Awaiting', 'High Value', 'Returned'];

  // Starts at the server's own default page size and grows on "Load More" —
  // simpler and safer than real page-by-page fetching (no risk of duplicate
  // or skipped rows if an item is added while the list is open).
  const PAGE_SIZE = 20;
  const [limit, setLimit] = useState(PAGE_SIZE);
  const { data: lostFoundResult, isLoading, isFetching, error } = useGetLostFoundItemsQuery({ limit });
  const lostItems = lostFoundResult?.items;
  const totalItems = lostFoundResult?.total ?? 0;
  const hasMoreItems = (lostItems?.length ?? 0) < totalItems;
  const [claimItem] = useClaimLostFoundItemMutation();
  const [claimingItemId, setClaimingItemId] = useState<number | null>(null);
  const [claimerName, setClaimerName] = useState('');
  const [claimerPhone, setClaimerPhone] = useState('');

  const filteredItems = React.useMemo(() => {
    if (!lostItems) return [];

    let items = [...lostItems];

    if (activeFilter === 'Awaiting') items = items.filter(item => !isReturned(item));
    else if (activeFilter === 'High Value') items = items.filter(item => isHighValue(item));
    else if (activeFilter === 'Returned') items = items.filter(item => isReturned(item));

    if (searchText) {
      const search = searchText.toLowerCase();
      items = items.filter(item =>
        (item.type?.toLowerCase() || '').includes(search) ||
        (item.description?.toLowerCase() || '').includes(search) ||
        (item.address?.name?.toLowerCase() || '').includes(search)
      );
    }

    return items;
  }, [lostItems, activeFilter, searchText]);

  const handleClaimItem = async () => {
    if (claimingItemId === null || !claimerName.trim() || !claimerPhone.trim()) return;
    try {
      await claimItem({ id: claimingItemId, name: claimerName.trim(), phone: claimerPhone.trim() }).unwrap();
      Alert.alert('Success', 'Item marked as returned successfully');
      setClaimingItemId(null);
      setClaimerName('');
      setClaimerPhone('');
    } catch {
      Alert.alert('Error', 'Failed to update item status');
    }
  };

  if (isLoading) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={theme.colors.info} />
          <Text style={styles.loadingText}>Loading lost & found items...</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (error) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.errorContainer}>
          <Ionicons name="alert-circle-outline" size={48} color={theme.colors.error} />
          <Text style={styles.errorText}>Failed to load items. Please try again.</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => router.reload()}
            accessibilityLabel="Retry"
            accessibilityRole="button"
          >
            <Text style={styles.retryButtonText}>Retry</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => router.back()}
              accessibilityLabel="Go back"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="chevron-back" size={24} color={theme.colors.text} />
            </TouchableOpacity>
            <View>
              <Text style={styles.headerTitle}>Lost & Found</Text>
              <Text style={styles.headerSubtitle}>Item registry & management</Text>
            </View>
          </View>
          <View style={styles.headerIcons}>
            <TouchableOpacity
              style={styles.headerIconButton}
              onPress={() => router.push('/(app)/lost_and_found/add')}
              accessibilityLabel="Add lost or found item"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="add" size={20} color={theme.colors.text} />
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.headerIconButton}
              onPress={() => router.push('/(app)/notifications')}
              accessibilityLabel="Notifications"
              accessibilityRole="button"
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="notifications-outline" size={20} color={theme.colors.text} />
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.statsBar}>
          <View style={styles.statItem}>
            <Text style={styles.statNumber}>{lostFoundResult?.total ?? lostItems?.length ?? 0}</Text>
            <Text style={styles.statLabel}>Total Items</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statNumber}>{lostFoundResult?.pending ?? (lostItems?.filter((i: any) => !isReturned(i)).length || 0)}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statNumber}>{lostFoundResult?.returned ?? (lostItems?.filter((i: any) => isReturned(i)).length || 0)}</Text>
            <Text style={styles.statLabel}>Returned</Text>
          </View>
        </View>

        <View style={styles.filtersSection}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filtersContainer} keyboardShouldPersistTaps="handled">
            {filters.map((filter) => (
              <FilterTab
                key={filter}
                title={filter}
                isActive={activeFilter === filter}
                onPress={() => setActiveFilter(filter)}
                styles={styles}
              />
            ))}
          </ScrollView>
        </View>

        <View style={styles.searchSection}>
          <View style={styles.searchBar}>
            <Ionicons name="search" size={20} color={theme.colors.textSecondary} style={styles.searchIcon} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search lost items..."
              placeholderTextColor={theme.colors.textSecondary}
              value={searchText}
              onChangeText={setSearchText}
            />
          </View>
        </View>

        <View style={styles.itemsSection}>
          {filteredItems.length === 0 ? (
            <View style={styles.emptyState}>
              <Ionicons name="archive-outline" size={64} color={theme.colors.textSecondary} />
              <Text style={styles.emptyTitle}>No items found</Text>
              <Text style={styles.emptySubtitle}>
                {searchText ? 'Try a different search term' : 'No items match the selected filter'}
              </Text>
            </View>
          ) : (
            filteredItems.map((item: any) => (
              <ItemCard
                key={item.id}
                item={item}
                onViewDetails={() => router.push({ pathname: '/(app)/lost_and_found/[id]', params: { id: item.id } } as any)}
                onMarkReturned={() => setClaimingItemId(item.id)}
                styles={styles}
                theme={theme}
              />
            ))
          )}
          {hasMoreItems && (
            <TouchableOpacity
              style={styles.loadMoreButton}
              onPress={() => setLimit((prev) => prev + PAGE_SIZE)}
              disabled={isFetching}
              accessibilityLabel="Load more items"
              accessibilityRole="button"
            >
              {isFetching ? (
                <ActivityIndicator color={theme.colors.primary} />
              ) : (
                <Text style={styles.loadMoreText}>Load More ({totalItems - (lostItems?.length ?? 0)} more)</Text>
              )}
            </TouchableOpacity>
          )}
        </View>
      </ScrollView>

      <Modal visible={claimingItemId !== null} transparent animationType="fade" onRequestClose={() => setClaimingItemId(null)}>
        <View style={styles.claimModalOverlay}>
          <View style={styles.claimModalCard}>
            <Text style={styles.claimModalTitle}>Mark as Returned</Text>
            <Text style={styles.claimModalSubtitle}>Who is claiming this item?</Text>
            <TextInput
              style={styles.claimModalInput}
              placeholder="Claimant name"
              placeholderTextColor={theme.colors.textSecondary}
              value={claimerName}
              onChangeText={setClaimerName}
            />
            <TextInput
              style={styles.claimModalInput}
              placeholder="Claimant phone"
              placeholderTextColor={theme.colors.textSecondary}
              value={claimerPhone}
              onChangeText={setClaimerPhone}
              keyboardType="phone-pad"
            />
            <View style={styles.claimModalActions}>
              <TouchableOpacity
                style={styles.claimModalCancel}
                onPress={() => {
                  setClaimingItemId(null);
                  setClaimerName('');
                  setClaimerPhone('');
                }}
                accessibilityLabel="Cancel"
                accessibilityRole="button"
              >
                <Text style={styles.claimModalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.claimModalConfirm, (!claimerName.trim() || !claimerPhone.trim()) && { opacity: 0.5 }]}
                disabled={!claimerName.trim() || !claimerPhone.trim()}
                onPress={handleClaimItem}
                accessibilityLabel="Confirm item returned"
                accessibilityRole="button"
              >
                <Text style={styles.claimModalConfirmText}>Confirm</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

// H7: safeArea/loadingContainer/errorContainer/header/backButton/headerIconButton
// used to be hardcoded to a dark navy (#2C3E50/#34495E) no matter the app's
// actual light/dark theme setting, making this screen's top always look dark
// even when everything else was light. Now follows theme.colors instead.
const createStyles = (theme: AppTheme) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flexGrow: 1,
    paddingBottom: 30,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.background,
  },
  loadingText: {
    color: theme.colors.text,
    marginTop: 16,
    fontSize: 16,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.background,
    padding: 20,
  },
  errorText: {
    color: theme.colors.error,
    marginTop: 16,
    fontSize: 16,
    textAlign: 'center',
  },
  retryButton: {
    marginTop: 20,
    paddingHorizontal: 24,
    paddingVertical: 12,
    backgroundColor: theme.colors.info,
    borderRadius: 8,
  },
  retryButtonText: {
    color: theme.colors.white,
    fontWeight: 'bold',
  },
  header: {
    backgroundColor: theme.colors.foreground,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
  },
  statsBar: {
    flexDirection: 'row',
    backgroundColor: theme.colors.info,
    marginHorizontal: 20,
    marginTop: -10,
    borderRadius: 12,
    padding: 16,
    justifyContent: 'space-around',
  },
  statItem: {
    alignItems: 'center',
  },
  statNumber: {
    fontSize: 24,
    fontWeight: 'bold',
    color: theme.colors.white,
  },
  statLabel: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.8)',
  },
  statDivider: {
    width: 1,
    backgroundColor: 'rgba(255,255,255,0.3)',
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  headerSubtitle: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginTop: 2,
  },
  headerIcons: {
    flexDirection: 'row',
    gap: 12,
  },
  headerIconButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
  },
  filtersSection: {
    backgroundColor: theme.colors.background,
    paddingVertical: 20,
  },
  filtersContainer: {
    paddingHorizontal: 20,
  },
  filterTab: {
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
    marginRight: 12,
    backgroundColor: theme.colors.card,
  },
  filterTabActive: {
    backgroundColor: theme.colors.primary,
  },
  filterTabText: {
    fontSize: 14,
    fontWeight: '500',
    color: theme.colors.textSecondary,
  },
  filterTabTextActive: {
    color: theme.colors.white,
  },
  searchSection: {
    backgroundColor: theme.colors.background,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.card,
    borderRadius: 12,
    paddingHorizontal: 16,
    height: 48,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  searchIcon: {
    marginRight: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: theme.colors.text,
  },
  itemsSection: {
    backgroundColor: theme.colors.background,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginTop: 16,
  },
  emptySubtitle: {
    color: theme.colors.textSecondary,
    marginTop: 8,
  },
  loadMoreButton: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    marginTop: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.card,
  },
  loadMoreText: {
    color: theme.colors.primary,
    fontWeight: '600',
    fontSize: 14,
  },
  itemCard: {
    backgroundColor: theme.colors.card,
    padding: 20,
    borderRadius: 12,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  itemLeft: {
    flexDirection: 'row',
    flex: 1,
  },
  itemIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: theme.colors.card,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  itemInfo: {
    flex: 1,
  },
  itemTitleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  itemName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: theme.colors.text,
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    marginLeft: 8,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  itemDescription: {
    fontSize: 14,
    color: theme.colors.textSecondary,
  },
  itemDetails: {
    marginBottom: 16,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  detailText: {
    fontSize: 14,
    color: theme.colors.textSecondary,
    marginLeft: 8,
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  viewDetailsButton: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  viewDetailsButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.white,
  },
  markReturnedButton: {
    backgroundColor: theme.colors.success,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  markReturnedButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: theme.colors.white,
  },
  highValueIndicator: {
    marginLeft: 'auto',
  },
  highValueText: {
    fontSize: 12,
    fontWeight: '600',
    color: theme.colors.error,
  },
  // Fixed-opacity black scrim behind the modal - intentional regardless of theme.
  claimModalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'center', alignItems: 'center', padding: 24 },
  claimModalCard: { width: '100%', maxWidth: 420, backgroundColor: theme.colors.card, borderRadius: 16, padding: 20, gap: 10 },
  claimModalTitle: { fontSize: 16, fontWeight: '700', color: theme.colors.text },
  claimModalSubtitle: { fontSize: 13, color: theme.colors.textSecondary, marginBottom: 4 },
  claimModalInput: { borderWidth: 1, borderColor: theme.colors.border, borderRadius: 10, padding: 12, color: theme.colors.text },
  claimModalActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 8 },
  claimModalCancel: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 8 },
  claimModalCancelText: { color: theme.colors.textSecondary, fontWeight: '600', fontSize: 13 },
  claimModalConfirm: { backgroundColor: theme.colors.black, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 8 },
  claimModalConfirmText: { color: theme.colors.white, fontWeight: '700', fontSize: 13 },
});

export default LostFoundScreen;
