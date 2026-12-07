import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useMutation } from '@tanstack/react-query';
import { authApi } from '@/api/endpoints/auth.api';
import { useAuth } from '@/hooks/useAuth';
import { InlineSheet } from '@/components/ui/InlineSheet';
import { Button } from '@/components/ui/Button';
import { colors, radius, spacing, typography } from '@/theme';

/**
 * Lets a person delete their own account (App Store guideline 5.1.1(v)). Their name, email, phone and password are
 * erased and they leave their society; the society keeps its own records (bills, payments, notices) under "Deleted
 * user". The password is asked again so a phone left signed in cannot erase an account. The server refuses the only
 * admin of a society and says so in the message shown here.
 *
 * Render it as the last child of the screen, like the other in-tree sheets.
 */
export function DeleteMyAccountSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { logout } = useAuth();
  const [password, setPassword] = useState('');

  useEffect(() => {
    if (visible) setPassword('');
  }, [visible]);

  const erase = useMutation({
    mutationFn: () => authApi.deleteMyAccount(password),
    onSuccess: async () => {
      onClose();
      // The server already revoked every session; this clears the phone and returns to the sign-in screen.
      await logout();
    },
  });

  const close = () => {
    if (!erase.isPending) onClose();
  };
  const serverMessage = (erase.error as any)?.response?.data?.message;

  return (
    <InlineSheet visible={visible} onRequestClose={close}>
      <View style={styles.header}>
        <Text style={styles.title}>Delete my account</Text>
        <TouchableOpacity onPress={close} hitSlop={8} accessibilityLabel="Close">
          <Ionicons name="close" size={22} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      <View style={styles.redBox}>
        <Text style={styles.redText}>This cannot be undone.</Text>
      </View>
      <Text style={styles.body}>
        Your name, email, phone number and password are erased, you leave your society, and you are signed out on every
        device. Your messages and notifications are deleted.
      </Text>
      <Text style={styles.body}>
        Bills, payments and notices already recorded belong to your society&apos;s accounts, so they stay, but they show
        as &quot;Deleted user&quot; and are no longer linked to you. You can register again later with the same email.
      </Text>

      <Text style={styles.label}>Enter your password to confirm</Text>
      <TextInput
        value={password}
        onChangeText={(t) => {
          setPassword(t);
          if (erase.isError) erase.reset();
        }}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        textContentType="password"
        accessibilityLabel="Your password"
        style={styles.input}
      />
      {!!serverMessage && <Text style={styles.errorText}>{String(serverMessage)}</Text>}
      {erase.isError && !serverMessage && (
        <Text style={styles.errorText}>Could not delete the account. Check your connection; nothing was deleted.</Text>
      )}

      <View style={styles.actions}>
        <Button label="Cancel" variant="outline" onPress={close} disabled={erase.isPending} style={{ flex: 1 }} />
        <Button
          label="Delete my account"
          variant="danger"
          onPress={() => erase.mutate()}
          loading={erase.isPending}
          disabled={password.length === 0}
          style={{ flex: 1 }}
        />
      </View>
    </InlineSheet>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...typography.headingSmall, color: colors.text },
  body: { ...typography.bodyMedium, color: colors.text },
  label: { ...typography.labelMedium, color: colors.text },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    color: colors.text,
    backgroundColor: colors.background,
  },
  errorText: { ...typography.bodySmall, color: colors.error },
  redBox: { backgroundColor: '#FEE2E2', borderRadius: radius.md, padding: spacing.md },
  redText: { ...typography.bodySmall, color: '#991B1B' },
  actions: { flexDirection: 'row', gap: spacing.md, marginTop: spacing.sm },
});
