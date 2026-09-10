import React, { useMemo, useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  TextInput, Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useAppTheme } from '../../../theme/useAppTheme';
import type { AppTheme } from '../../../theme/theme';

// ─── Template definitions ────────────────────────────────────────────────────
const TEMPLATES = [
  {
    id: 'religious',
    name: 'Religious Gathering',
    category: 'Community',
    icon: 'heart-outline' as const,
    color: '#06B6D4',
    description: 'Church services, mosque gatherings, pilgrimages and mass religious events.',
    defaultPersonnel: 35,
    keyPoints: ['Crowd density monitoring', 'Stampede prevention', 'Medical resources', 'Parking control'],
    venue: 'Worship Site',
    typicalDuration: '3–5 hours',
    risk: 'Medium',
  },
  {
    id: 'vip_visit',
    name: 'VIP / Dignitary Visit',
    category: 'Protocol',
    icon: 'star-outline' as const,
    color: '#F59E0B',
    description: 'High-profile visits requiring close protection, motorcade coordination, and site sweeps.',
    defaultPersonnel: 25,
    keyPoints: ['Advance reconnaissance', 'Motorcade coordination', 'Close protection', 'Communication chain'],
    venue: 'Official Venue',
    typicalDuration: '2–6 hours',
    risk: 'High',
  },
];

const CATEGORIES = ['All', 'Community', 'Protocol'];
const RISK_COLORS: Record<string, string> = { Low: '#10B981', Medium: '#F59E0B', High: '#EF4444' };

export default function OperationTemplatesScreen() {
  const theme = useAppTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');

  const filtered = useMemo(() => {
    let list = TEMPLATES;
    if (category !== 'All') list = list.filter(t => t.category === category);
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(t => t.name.toLowerCase().includes(q) || t.description.toLowerCase().includes(q));
    }
    return list;
  }, [search, category]);

  const handleUse = (template: typeof TEMPLATES[0]) => {
    router.push({
      pathname: '/(app)/addOperation',
      params: {
        templateName: template.name,
        templateVenue: template.venue,
      },
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <TouchableOpacity onPress={() => router.back()} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <View style={{ flex: 1, marginLeft: 12 }}>
          <Text style={styles.title}>Operation Templates</Text>
          <Text style={styles.subtitle}>{TEMPLATES.length} pre-configured setups</Text>
        </View>
      </View>

      {/* Info banner */}
      <View style={styles.infoBanner}>
        <Ionicons name="information-circle-outline" size={16} color={theme.colors.primary} />
        <Text style={styles.infoText}>
          Select a template to pre-fill the operation creation form. You can customize all fields before saving.
        </Text>
      </View>

      {/* Search */}
      <View style={styles.searchBar}>
        <Ionicons name="search" size={15} color={theme.colors.textSecondary} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search templates…"
          placeholderTextColor={theme.colors.textSecondary}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Category filter */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.catScroll}
        contentContainerStyle={styles.catContent}
      >
        {CATEGORIES.map(c => (
          <TouchableOpacity
            key={c}
            style={[styles.catPill, category === c && styles.catPillActive]}
            onPress={() => setCategory(c)}
            activeOpacity={0.8}
          >
            <Text style={[styles.catPillText, category === c && styles.catPillTextActive]}>{c}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Template list */}
      <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {filtered.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="albums-outline" size={40} color={theme.colors.textSecondary} />
            <Text style={styles.emptyText}>No templates match your search.</Text>
          </View>
        ) : filtered.map(template => (
          <View key={template.id} style={[styles.templateCard, { borderLeftColor: template.color }]}>
            {/* Card header */}
            <View style={styles.cardTop}>
              <View style={[styles.cardIcon, { backgroundColor: `${template.color}20` }]}>
                <Ionicons name={template.icon} size={22} color={template.color} />
              </View>
              <View style={{ flex: 1, marginLeft: 12 }}>
                <View style={styles.nameRow}>
                  <Text style={styles.cardName}>{template.name}</Text>
                  <View style={[styles.riskBadge, { backgroundColor: `${RISK_COLORS[template.risk]}20` }]}>
                    <Text style={[styles.riskText, { color: RISK_COLORS[template.risk] }]}>{template.risk} Risk</Text>
                  </View>
                </View>
                <View style={styles.catChip}>
                  <Text style={[styles.catChipText, { color: template.color }]}>{template.category}</Text>
                </View>
              </View>
            </View>

            <Text style={styles.cardDesc}>{template.description}</Text>

            {/* Meta row */}
            <View style={styles.metaRow}>
              <View style={styles.metaItem}>
                <Ionicons name="people-outline" size={12} color={theme.colors.textSecondary} />
                <Text style={styles.metaText}>{template.defaultPersonnel} personnel</Text>
              </View>
              <View style={styles.metaItem}>
                <Ionicons name="time-outline" size={12} color={theme.colors.textSecondary} />
                <Text style={styles.metaText}>{template.typicalDuration}</Text>
              </View>
            </View>

            {/* Key points */}
            <View style={styles.keyPoints}>
              {template.keyPoints.map((pt, i) => (
                <View key={i} style={styles.keyPoint}>
                  <View style={[styles.keyDot, { backgroundColor: template.color }]} />
                  <Text style={styles.keyPointText}>{pt}</Text>
                </View>
              ))}
            </View>

            {/* Use button */}
            <TouchableOpacity
              style={[styles.useBtn, { backgroundColor: template.color }]}
              onPress={() => handleUse(template)}
              activeOpacity={0.85}
            >
              <Ionicons name="arrow-forward-circle" size={18} color="#fff" />
              <Text style={styles.useBtnText}>Use This Template</Text>
            </TouchableOpacity>
          </View>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (theme: AppTheme) => StyleSheet.create({
  container: { flex: 1, backgroundColor: theme.colors.background },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 14 },
  backBtn: { padding: 6 },
  title: { fontSize: 22, fontWeight: '800', color: theme.colors.text, letterSpacing: -0.4 },
  subtitle: { fontSize: 13, color: theme.colors.textSecondary, marginTop: 2 },

  infoBanner: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    marginHorizontal: 16, marginBottom: 12, padding: 12,
    backgroundColor: `${theme.colors.primary}10`,
    borderRadius: 10, borderWidth: 1, borderColor: `${theme.colors.primary}25`,
  },
  infoText: { flex: 1, fontSize: 13, color: theme.colors.textSecondary, lineHeight: 19 },

  searchBar: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    backgroundColor: theme.colors.card, borderRadius: 12,
    marginHorizontal: 16, marginBottom: 10,
    paddingHorizontal: 14, paddingVertical: Platform.OS === 'ios' ? 11 : 8,
    borderWidth: 1, borderColor: theme.colors.border,
  },
  searchInput: { flex: 1, fontSize: 14, color: theme.colors.text },

  catScroll: { flexGrow: 0, marginBottom: 14 },
  catContent: { paddingHorizontal: 16, gap: 8 },
  catPill: {
    paddingHorizontal: 14, paddingVertical: 7, borderRadius: 20,
    backgroundColor: theme.colors.card, borderWidth: 1, borderColor: theme.colors.border,
  },
  catPillActive: { backgroundColor: theme.colors.primary, borderColor: theme.colors.primary },
  catPillText: { fontSize: 12, fontWeight: '600', color: theme.colors.textSecondary },
  catPillTextActive: { color: '#fff' },

  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 16, paddingBottom: 32 },

  emptyState: { alignItems: 'center', paddingVertical: 60, gap: 12 },
  emptyText: { fontSize: 15, color: theme.colors.textSecondary },

  templateCard: {
    backgroundColor: theme.colors.card, borderRadius: 14, padding: 16, marginBottom: 14,
    borderLeftWidth: 4, borderWidth: 1, borderColor: theme.colors.border,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 10 },
  cardIcon: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 },
  cardName: { fontSize: 16, fontWeight: '800', color: theme.colors.text, flex: 1 },
  riskBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  riskText: { fontSize: 10, fontWeight: '700' },
  catChip: {},
  catChipText: { fontSize: 12, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4 },

  cardDesc: { fontSize: 13, color: theme.colors.textSecondary, lineHeight: 19, marginBottom: 10 },

  metaRow: { flexDirection: 'row', gap: 16, marginBottom: 12 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { fontSize: 12, color: theme.colors.textSecondary, fontWeight: '500' },

  keyPoints: { gap: 5, marginBottom: 14 },
  keyPoint: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  keyDot: { width: 6, height: 6, borderRadius: 3 },
  keyPointText: { fontSize: 13, color: theme.colors.text },

  useBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 12, borderRadius: 10,
  },
  useBtnText: { fontSize: 14, fontWeight: '700', color: '#fff' },
});
