import React, { useState } from 'react';
import { View, TextInput, TouchableOpacity, StyleSheet, TextInputProps, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../../../theme/useAppTheme';

interface PasswordInputProps extends Omit<TextInputProps, 'secureTextEntry'> {
  // Goes on the outer box (border/background/radius/padding) - pass whatever
  // the screen's own password field used to put directly on its TextInput.
  containerStyle?: StyleProp<ViewStyle>;
  iconColor?: string;
}

// A password field with a show/hide eye toggle, matching the pattern already
// proven on the Login screen - so nobody has to type a password (their own,
// or someone else's on Add User) completely blind with no way to check it.
export const PasswordInput: React.FC<PasswordInputProps> = ({
  containerStyle,
  style,
  iconColor,
  ...textInputProps
}) => {
  const theme = useAppTheme();
  const [visible, setVisible] = useState(false);

  return (
    <View style={[styles.row, containerStyle]}>
      <TextInput
        style={[styles.input, style]}
        secureTextEntry={!visible}
        autoCapitalize="none"
        {...textInputProps}
      />
      <TouchableOpacity
        onPress={() => setVisible(v => !v)}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityLabel={visible ? 'Hide password' : 'Show password'}
        accessibilityRole="button"
      >
        <Ionicons
          name={visible ? 'eye-outline' : 'eye-off-outline'}
          size={20}
          color={iconColor || theme.colors.textSecondary}
        />
      </TouchableOpacity>
    </View>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  input: { flex: 1 },
});
