import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Image,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSelector } from 'react-redux';
import { RootState } from '../../../state/store';
import { useAppTheme } from '../../../theme/useAppTheme';

// Shared Components
import { ScreenContainer } from '../../shared/components/ScreenContainer';
import { AppHeader } from '../../shared/components/AppHeader';

const FeaturedCameraCard = ({ theme, styles }: { theme: any, styles: any }) => (
    <View style={[styles.featuredCard, { backgroundColor: theme.colors.card }]}>
        <Image 
            source={{ uri: 'https://i.imgur.com/gTf9q9r.jpeg' }} 
            style={styles.featuredImage} 
        />
        <View style={styles.liveBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.liveText}>LIVE</Text>
        </View>
        {/* No onPress wired up yet - labeled for what it visibly represents (expanding the feed to fullscreen), not an invented action. */}
        <TouchableOpacity
            style={styles.expandButton}
            accessibilityLabel="Expand camera to fullscreen"
            accessibilityRole="button"
        >
            <Ionicons name="expand" size={20} color={theme.colors.white} />
        </TouchableOpacity>
        <View style={styles.featuredInfo}>
            <Text style={[styles.featuredTitle, { color: theme.colors.text }]}>Main Entrance - CAM 01</Text>
            <Text style={[styles.featuredSubtitle, { color: theme.colors.textSecondary }]}>High traffic area. Monitoring for unauthorized access.</Text>
        </View>
    </View>
);

const CameraGridCard = ({ camera, theme, styles }: { camera: any, theme: any, styles: any }) => (
    <View style={[styles.gridCard, { backgroundColor: theme.colors.card, borderColor: theme.colors.border }]}>
        <Image source={{ uri: camera.image }} style={styles.gridImage} />
        {camera.status === 'LIVE' ? (
            <View style={[styles.gridStatusBadge, { backgroundColor: theme.colors.error }]}>
                <View style={styles.liveDot} />
                <Text style={styles.gridStatusText}>LIVE</Text>
            </View>
        ) : (
             <View style={[styles.gridStatusBadge, { backgroundColor: 'rgba(0,0,0,0.5)'}]}>
                <Ionicons name="time" size={12} color={theme.colors.white} style={{marginRight: 4}}/>
                <Text style={styles.gridStatusText}>OFFLINE</Text>
            </View>
        )}
        <View style={styles.gridInfo}>
            <Text style={[styles.gridTitle, { color: theme.colors.text }]}>{camera.name}</Text>
            <Text style={[styles.gridSubtitle, { color: theme.colors.textSecondary }]}>{camera.id}</Text>
        </View>
    </View>
);

const LiveFeedScreen = () => {
    const theme = useAppTheme();
    const styles = createStyles(theme);
    const { user } = useSelector((state: RootState) => state.auth);
    const [viewMode, setViewMode] = useState('grid');

    const cameras = [
        { id: 'CAM 02', name: 'Parking Lot B', status: 'LIVE', image: 'https://i.imgur.com/2G4A5d1.jpeg' },
        { id: 'CAM 03', name: 'Sanctuary', status: 'LIVE', image: 'https://i.imgur.com/gTf9q9r.jpeg' },
        { id: 'CAM 04', name: 'Children\'s Wing', status: 'OFFLINE', image: 'https://i.imgur.com/3h2Y2bA.jpeg' },
        { id: 'CAM 05', name: 'West Gate', status: 'LIVE', image: 'https://i.imgur.com/5O4bF8b.jpeg' },
    ];

    return (
        <ScreenContainer edges={['top']}>
            <AppHeader title="Live Video" subtitle="Premises Monitoring" icon="videocam" showBackButton userAvatar={user?.avatar} />
            
            <ScrollView contentContainerStyle={styles.container}>
                <FeaturedCameraCard theme={theme} styles={styles} />
                
                <View style={styles.allCamerasHeader}>
                    <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>All Cameras ({cameras.length})</Text>
                    <View style={styles.viewToggle}>
                        <TouchableOpacity
                            onPress={() => setViewMode('grid')}
                            accessibilityLabel="Grid view"
                            accessibilityRole="button"
                            accessibilityState={{ selected: viewMode === 'grid' }}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        >
                            <Ionicons name="grid" size={20} color={viewMode === 'grid' ? theme.colors.primary : theme.colors.textSecondary} />
                        </TouchableOpacity>
                        <TouchableOpacity
                            onPress={() => setViewMode('list')}
                            accessibilityLabel="List view"
                            accessibilityRole="button"
                            accessibilityState={{ selected: viewMode === 'list' }}
                            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                        >
                            <Ionicons name="list" size={24} color={viewMode === 'list' ? theme.colors.primary : theme.colors.textSecondary} />
                        </TouchableOpacity>
                    </View>
                </View>

                <View style={styles.cameraGrid}>
                    {cameras.map((camera) => (
                        <CameraGridCard key={camera.id} camera={camera} theme={theme} styles={styles} />
                    ))}
                </View>
            </ScrollView>
        </ScreenContainer>
    );
};

const createStyles = (theme: any) => StyleSheet.create({
  container: { backgroundColor: theme.colors.background, paddingBottom: 24 },
  featuredCard: {
      margin: 16,
      borderRadius: 16,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 2, },
      shadowOpacity: 0.1,
      shadowRadius: 3.84,
      elevation: 5,
  },
  featuredImage: {
      width: '100%',
      height: 200,
      borderTopLeftRadius: 16,
      borderTopRightRadius: 16,
  },
  liveBadge: {
      position: 'absolute',
      top: 12,
      left: 12,
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: theme.colors.error,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
  },
  liveDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: theme.colors.card,
      marginRight: 6,
  },
  liveText: {
      color: theme.colors.white,
      fontWeight: 'bold',
      fontSize: 12,
  },
  expandButton: {
      position: 'absolute',
      top: 12,
      right: 12,
      backgroundColor: 'rgba(0,0,0,0.4)',
      padding: 8,
      borderRadius: 16,
  },
  featuredInfo: {
      padding: 16,
  },
  featuredTitle: {
      fontSize: 18,
      fontWeight: 'bold',
  },
  featuredSubtitle: {
      fontSize: 14,
      marginTop: 4,
  },
  allCamerasHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingHorizontal: 16,
      marginBottom: 12,
  },
  sectionTitle: {
      fontSize: 18,
      fontWeight: 'bold',
  },
  viewToggle: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 16,
  },
  cameraGrid: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      justifyContent: 'space-between',
      paddingHorizontal: 16,
  },
  gridCard: {
      width: '48.5%',
      borderRadius: 12,
      marginBottom: 16,
      shadowColor: "#000",
      shadowOffset: { width: 0, height: 1, },
      shadowOpacity: 0.08,
      shadowRadius: 2,
      elevation: 2,
      borderWidth: 1,
  },
  gridImage: {
      width: '100%',
      height: 100,
      borderTopLeftRadius: 12,
      borderTopRightRadius: 12,
  },
  gridStatusBadge: {
      position: 'absolute',
      top: 8,
      left: 8,
      flexDirection: 'row',
      alignItems: 'center',
      paddingHorizontal: 6,
      paddingVertical: 3,
      borderRadius: 6,
  },
  gridStatusText: {
      color: theme.colors.white,
      fontWeight: 'bold',
      fontSize: 11,
  },
  gridInfo: {
      padding: 12,
  },
  gridTitle: {
      fontSize: 15,
      fontWeight: '600',
  },
  gridSubtitle: {
      fontSize: 13,
      marginTop: 2,
  },
});

export default LiveFeedScreen;
