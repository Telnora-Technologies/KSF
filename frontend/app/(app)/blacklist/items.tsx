import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  SafeAreaView,
  TouchableOpacity,
  ScrollView,
  TextInput,
  Image,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../src/state/store';
import { User } from '../../../src/types';
import { router } from 'expo-router';
import { useGetBroadcastsQuery, useGetBlacklistQuery, useRemoveFromBlacklistMutation } from '../../../src/state/features/apiSlice';

const Header = ({ user, onBack }: { user: User | null, onBack: () => void }) => (
    <View style={styles.header}>
        <TouchableOpacity style={styles.backButton} onPress={onBack}>
            <Ionicons name="arrow-back" size={24} color="#FFFFFF" />
        </TouchableOpacity>
        <Ionicons name="cube-outline" size={24} color="#FFFFFF" style={{marginRight: 8}}/>
        <Text style={styles.headerTitle}>Blacklisted Items</Text>
        <View style={styles.headerRight}>
            <TouchableOpacity onPress={() => router.push('/(app)/notifications')}>
                <Ionicons name="notifications-outline" size={24} color="#FFFFFF" />
            </TouchableOpacity>
            <Image source={{ uri: user?.avatar }} style={styles.headerAvatar} />
        </View>
    </View>
);

const Section = ({ title, children }: { title: string, children: React.ReactNode }) => (
    <View style={styles.section}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {children}
    </View>
);

const StatCard = ({ count, label, color }: { count: number, label: string, color: string }) => (
    <View style={styles.statCard}>
        <Text style={[styles.statCount, { color }]}>{count}</Text>
        <Text style={styles.statLabel}>{label}</Text>
    </View>
);

const BlacklistedItemCard = ({ item, onRemove }: { item: any; onRemove: (id: number) => void }) => {
    const priorityStyles: Record<string, { bg: string; text: string }> = {
        HIGH: { bg: '#FEE2E2', text: '#DC2626' },
        MED: { bg: '#FFFBEB', text: '#D97706' },
        LOW: { bg: '#EFF6FF', text: '#2563EB' },
    };
    const currentPriority = priorityStyles[item.priority as string] || priorityStyles.LOW;

    const displayName = item.name || 'Unknown Item';
    const displayReason = item.reason || 'No reason provided';
    const displayLastSeen = item.updated_at ? `Updated: ${new Date(item.updated_at).toLocaleDateString()}` : 'Unknown';

    return (
        <View style={styles.itemCard}>
            <View style={[styles.itemIcon, { backgroundColor: '#FEE2E2' }]}>
                <Ionicons name="cube-outline" size={24} color="#DC2626" />
            </View>
            <View style={styles.itemInfo}>
                <View style={{flexDirection: 'row', justifyContent: 'space-between'}}>
                    <Text style={styles.itemName}>{displayName}</Text>
                    <TouchableOpacity onPress={() => router.push(`/blacklist/edit?id=${item.id}` as any)}>
                        <Ionicons name="chevron-forward" size={22} color="#9CA3AF" />
                    </TouchableOpacity>
                </View>
                <Text style={styles.itemDetails}>{displayReason}</Text>
                <View style={styles.lastSeen}>
                    <Text style={styles.lastSeenText}>{displayLastSeen}</Text>
                </View>
                <View style={[styles.priorityBadge, {backgroundColor: currentPriority.bg}]}>
                    <Text style={[styles.priorityBadgeText, {color: currentPriority.text}]}>{item.priority || 'LOW'}</Text>
                </View>
            </View>
            <TouchableOpacity style={styles.removeButton} onPress={() => onRemove(item.id)}>
                <Ionicons name="trash-outline" size={20} color="#EF4444" />
            </TouchableOpacity>
        </View>
    );
};

const BlacklistItemsScreen = () => {
    const { user } = useSelector((state: RootState) => state.auth);
    const { data: blacklistData, isLoading } = useGetBlacklistQuery();
    const [removeFromBlacklist] = useRemoveFromBlacklistMutation();
    const [searchText, setSearchText] = useState('');

    const handleRemoveFromBlacklist = async (id: number) => {
        Alert.alert(
            'Remove from Blacklist',
            'Are you sure you want to remove this item from the blacklist?',
            [
                { text: 'Cancel', style: 'cancel' },
                {
                    text: 'Remove',
                    style: 'destructive',
                    onPress: async () => {
                        try {
                            await removeFromBlacklist(id).unwrap();
                            Alert.alert('Success', 'Item removed from blacklist successfully');
                        } catch (err) {
                            Alert.alert('Error', 'Failed to remove item from blacklist');
                        }
                    }
                }
            ]
        );
    };

    const filteredItems = blacklistData?.filter((item: any) => {
        const search = searchText.toLowerCase();
        return (
            item.name?.toLowerCase().includes(search) ||
            item.reason?.toLowerCase().includes(search)
        );
    }) || [];

    if (isLoading) {
        return (
            <SafeAreaView style={styles.safeArea}>
                <View style={styles.loadingContainer}>
                    <ActivityIndicator size="large" color="#3B82F6" />
                    <Text style={styles.loadingText}>Loading blacklist...</Text>
                </View>
            </SafeAreaView>
        );
    }

    return (
        <SafeAreaView style={styles.safeArea}>
            <Header user={user} onBack={() => router.back()} />
            <ScrollView contentContainerStyle={styles.container}>
                <View style={styles.tabs}>
                    <TouchableOpacity style={styles.tab} onPress={() => router.push('/blacklist')}>
                        <Ionicons name="person-outline" size={18} color="#6B7280"/>
                        <Text style={styles.tabText}>Individuals</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.tabActive}>
                        <Ionicons name="cube-outline" size={18} color="#FFFFFF"/>
                        <Text style={styles.tabTextActive}>Items</Text>
                    </TouchableOpacity>
                </View>
                
                <View style={styles.searchFilterContainer}>
                    <View style={styles.searchBar}>
                        <Ionicons name="search-outline" size={20} color="#9CA3AF" />
                        <TextInput 
                            placeholder="Search blacklisted items..." 
                            style={styles.searchInput}
                            value={searchText}
                            onChangeText={setSearchText}
                        />
                    </View>
                </View>

                <View style={styles.statsContainer}>
                    <StatCard count={filteredItems.length} label="Total Items" color="#111827"/>
                    <StatCard count={filteredItems.filter((i: any) => i.priority === 'HIGH').length} label="High Risk" color="#EF4444"/>
                    <StatCard count={filteredItems.filter((i: any) => i.priority === 'MED').length} label="Medium" color="#F97316"/>
                </View>
                
                <Section title="Blacklisted Items">
                    <TouchableOpacity style={styles.addButton} onPress={() => router.push('/(app)/blacklist/add')}>
                        <Ionicons name="add" size={20} color="#FFFFFF" />
                        <Text style={styles.addButtonText}>Add Item</Text>
                    </TouchableOpacity>
                    {filteredItems.length === 0 ? (
                        <View style={styles.emptyState}>
                            <Ionicons name="cube-outline" size={48} color="#9CA3AF" />
                            <Text style={styles.emptyText}>No blacklisted items found</Text>
                        </View>
                    ) : (
                        filteredItems.map((item: any) => (
                            <BlacklistedItemCard
                                key={item.id}
                                item={item}
                                onRemove={handleRemoveFromBlacklist}
                            />
                        ))
                    )}
                </Section>
            </ScrollView>
        </SafeAreaView>
    );
};

const styles = StyleSheet.create({
    safeArea: { flex: 1, backgroundColor: '#1C1F24' },
    container: { backgroundColor: '#F4F6F8', paddingBottom: 16 },
    loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#1C1F24' },
    loadingText: { color: '#FFFFFF', marginTop: 16, fontSize: 16 },
    header: { backgroundColor: '#1C1F24', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10 },
    backButton: { padding: 4, marginRight: 12 },
    headerTitle: { flex: 1, fontSize: 20, fontWeight: 'bold', color: '#FFFFFF' },
    headerRight: { flexDirection: 'row', alignItems: 'center', gap: 16 },
    headerAvatar: { width: 40, height: 40, borderRadius: 20 },
    tabs: { flexDirection: 'row', backgroundColor: '#FFFFFF', padding: 16, borderBottomWidth: 1, borderBottomColor: '#E5E7EB' },
    tab: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20 },
    tabActive: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 20, backgroundColor: '#3B82F6' },
    tabText: { fontWeight: '600', color: '#6B7280' },
    tabTextActive: { fontWeight: 'bold', color: '#FFFFFF' },
    searchFilterContainer: { padding: 16, backgroundColor: '#FFFFFF' },
    searchBar: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#F3F4F6', borderRadius: 8, paddingHorizontal: 12 },
    searchInput: { flex: 1, height: 44, color: '#111827', marginLeft: 8 },
    statsContainer: { flexDirection: 'row', gap: 12, paddingHorizontal: 16, paddingTop: 16 },
    statCard: { flex: 1, backgroundColor: '#FFFFFF', padding: 12, borderRadius: 12, alignItems: 'center', borderWidth: 1, borderColor: '#E5E7EB' },
    statCount: { fontSize: 24, fontWeight: 'bold' },
    statLabel: { color: '#6B7280', marginTop: 2, fontSize: 12 },
    section: { marginTop: 16, paddingHorizontal: 16 },
    sectionTitle: { fontSize: 18, fontWeight: 'bold', color: '#1F2937', marginBottom: 12 },
    addButton: { flexDirection: 'row', backgroundColor: '#3B82F6', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20, gap: 4, alignItems: 'center', alignSelf: 'flex-end', marginBottom: 8 },
    addButtonText: { color: '#FFFFFF', fontWeight: 'bold' },
    emptyState: { alignItems: 'center', paddingVertical: 40 },
    emptyText: { color: '#6B7280', fontSize: 16, marginTop: 12 },
    itemCard: { backgroundColor: '#FFFFFF', borderRadius: 12, padding: 12, marginBottom: 12, flexDirection: 'row', alignItems: 'center' },
    itemIcon: { width: 48, height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', marginRight: 12 },
    itemInfo: { flex: 1 },
    itemName: { fontSize: 16, fontWeight: 'bold' },
    itemDetails: { fontSize: 13, color: '#6B7280', marginTop: 2 },
    lastSeen: { marginTop: 4 },
    lastSeenText: { fontSize: 12, color: '#9CA3AF' },
    priorityBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, alignSelf: 'flex-start', marginTop: 8 },
    priorityBadgeText: { fontSize: 11, fontWeight: 'bold' },
    removeButton: { padding: 8 },
});

export default BlacklistItemsScreen;
