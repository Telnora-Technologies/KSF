import React, { useEffect, useRef } from 'react';
import {
  Modal, View, Text, TouchableOpacity, StyleSheet,
  Animated, Pressable, ActivityIndicator,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useAppTheme } from '../theme/useAppTheme';
import type { AppTheme } from '../theme/theme';

export interface AppDialogProps {
  visible: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  iconBg?: string;
  title: string;
  message: string;
  /** Label for the primary action button. Default: "OK" */
  confirmLabel?: string;
  /** Override gradient colors for the confirm button. */
  confirmGradient?: [string, string];
  /** Label for the dismiss/cancel button. Omit to show single-button layout. */
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
  /** Show a spinner inside the confirm button while processing. */
  loading?: boolean;
  /** Danger styling for confirm button (red gradient). */
  danger?: boolean;
}

const AppDialog: React.FC<AppDialogProps> = ({
  visible,
  icon,
  iconColor,
  iconBg,
  title,
  message,
  confirmLabel = 'OK',
  confirmGradient,
  cancelLabel,
  onConfirm,
  onCancel,
  loading = false,
  danger = false,
}) => {
  const theme = useAppTheme();
  const styles = React.useMemo(() => createStyles(theme), [theme]);

  // Entrance animation
  const scaleAnim = useRef(new Animated.Value(0.85)).current;
  const opacityAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          damping: 18,
          stiffness: 260,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      scaleAnim.setValue(0.85);
      opacityAnim.setValue(0);
    }
  }, [visible, scaleAnim, opacityAnim]);

  const resolvedIconBg = iconBg ?? (danger ? `${theme.colors.error}18` : `${theme.colors.primary}18`);
  const resolvedIconColor = iconColor ?? (danger ? theme.colors.error : theme.colors.primary);

  // Danger gradient: error is identical in light/dark, but the second stop is
  // a fixed darker shade for the gradient effect itself, not a themed token -
  // a genuine one-off decorative accent.
  const defaultGradient: [string, string] = danger
    ? [theme.colors.error, '#C0392B']
    : [theme.colors.primary, `${theme.colors.primary}CC`];
  const gradient = confirmGradient ?? defaultGradient;

  return (
    <Modal transparent visible={visible} animationType="none" onRequestClose={onCancel} statusBarTranslucent>
      {/* Backdrop: only exists to catch tap-outside-to-dismiss - no spoken label needed. */}
      <Pressable style={styles.backdrop} onPress={!loading ? onCancel : undefined}>
        {/* Card — stop propagation so tapping inside doesn't close.
            Backdrop: only exists to catch tap-outside-to-dismiss - no spoken label needed. */}
        <Pressable onPress={(e) => e.stopPropagation()}>
          <Animated.View style={[styles.card, { transform: [{ scale: scaleAnim }], opacity: opacityAnim }]}>

            {/* Icon bubble */}
            {icon && (
              <View style={[styles.iconBubble, { backgroundColor: resolvedIconBg }]}>
                <Ionicons name={icon} size={32} color={resolvedIconColor} />
              </View>
            )}

            {/* Text */}
            <Text style={styles.title}>{title}</Text>
            <Text style={styles.message}>{message}</Text>

            {/* Buttons */}
            <View style={[styles.buttonRow, !cancelLabel && styles.buttonRowSingle]}>
              {cancelLabel && (
                <TouchableOpacity
                  style={[styles.cancelBtn, styles.flex1]}
                  onPress={onCancel}
                  activeOpacity={0.7}
                  disabled={loading}
                  accessibilityLabel={cancelLabel}
                  accessibilityRole="button"
                >
                  <Text style={[styles.cancelLabel, { color: theme.colors.textSecondary }]}>
                    {cancelLabel}
                  </Text>
                </TouchableOpacity>
              )}

              {/* Confirm gradient button */}
              <TouchableOpacity
                style={[styles.flex1, { opacity: loading ? 0.7 : 1 }]}
                onPress={onConfirm}
                activeOpacity={0.85}
                disabled={loading}
                accessibilityLabel={confirmLabel}
                accessibilityRole="button"
              >
                <LinearGradient
                  colors={gradient}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={[styles.confirmBtn, !cancelLabel && styles.confirmBtnFull]}
                >
                  {loading ? (
                    <ActivityIndicator color={theme.colors.white} size="small" />
                  ) : (
                    <Text style={styles.confirmLabel}>{confirmLabel}</Text>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </View>

          </Animated.View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const createStyles = (theme: AppTheme) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: 'rgba(0,0,0,0.55)',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 24,
    },
    card: {
      width: '100%',
      maxWidth: 360,
      backgroundColor: theme.colors.card,
      borderRadius: 24,
      paddingHorizontal: 28,
      paddingTop: 32,
      paddingBottom: 24,
      alignItems: 'center',
      // Shadow
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.25,
      shadowRadius: 24,
      elevation: 16,
    },
    iconBubble: {
      width: 72,
      height: 72,
      borderRadius: 36,
      justifyContent: 'center',
      alignItems: 'center',
      marginBottom: 20,
    },
    title: {
      fontSize: 20,
      fontWeight: '700',
      color: theme.colors.text,
      textAlign: 'center',
      marginBottom: 10,
      letterSpacing: 0.2,
    },
    message: {
      fontSize: 14,
      color: theme.colors.textSecondary,
      textAlign: 'center',
      lineHeight: 21,
      marginBottom: 28,
    },
    buttonRow: {
      flexDirection: 'row',
      gap: 12,
      width: '100%',
    },
    buttonRowSingle: {
      justifyContent: 'center',
    },
    flex1: {
      flex: 1,
    },
    cancelBtn: {
      height: 50,
      borderRadius: 14,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 1.5,
      borderColor: theme.colors.border,
      backgroundColor: 'transparent',
    },
    cancelLabel: {
      fontSize: 15,
      fontWeight: '600',
    },
    confirmBtn: {
      height: 50,
      borderRadius: 14,
      justifyContent: 'center',
      alignItems: 'center',
    },
    confirmBtnFull: {
      borderRadius: 14,
    },
    confirmLabel: {
      fontSize: 15,
      fontWeight: '700',
      color: theme.colors.white,
      letterSpacing: 0.3,
    },
  });

export default AppDialog;
