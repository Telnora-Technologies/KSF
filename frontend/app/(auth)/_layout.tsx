import { Stack } from 'expo-router';

export default function AuthLayout() {
  // This Stack navigator manages the screens within the (auth) group.
  return (
    <Stack>
      <Stack.Screen name="login" options={{ headerShown: false }} />
      <Stack.Screen name="roleSelector" options={{ headerShown: false }} />
      <Stack.Screen name="pin-entry" options={{ headerShown: false }} />
    </Stack>
  );
}
