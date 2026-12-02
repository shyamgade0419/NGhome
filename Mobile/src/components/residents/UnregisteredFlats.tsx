import React, { useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, TextInput, Modal, ScrollView, Linking, Share } from 'react-native';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from '@/components/layout/GlassSafeArea';
import { Button } from '@/components/ui/Button';
import { societiesApi, UnregisteredFlat } from '@/api/endpoints/societies.api';
import { RESIDENCY_LABEL, ResidencyType } from '@/utils/residency';
import { colors, spacing, typography, radius } from '@/theme';

const errorText = (e: any, fallback: string) => {
  const m = e?.response?.data?.message;
  return Array.isArray(m) ? m.join(', ') : (m ?? fallback);
};

function ContactModal({ flat, onClose }: { flat: UnregisteredFlat; onClose: () => void }) {
  const qc = useQueryClient();
  const [firstName, setFirstName] = useState(flat.contact?.firstName ?? '');
  const [lastName, setLastName] = useState(flat.contact?.lastName ?? '');
  const [phone, setPhone] = useState(flat.contact?.phone ?? '');
  const [residencyType, setResidencyType] = useState<ResidencyType>(flat.contact?.residencyType ?? 'OWNER');

  const save = useMutation({
    mutationFn: () => societiesApi.saveFlatContact(flat.flatId, { firstName: firstName.trim(), lastName: lastName.trim(), phone: phone.trim(), residencyType }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-flat-contacts'] });
      onClose();
    },
    onError: (e: any) => Alert.alert('Could not save', errorText(e, 'Please try again.')),
  });

  const field = (label: string, value: string, onChangeText: (v: string) => void, extra?: object) => (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput accessibilityLabel={label} style={styles.input} value={value} onChangeText={onChangeText} placeholderTextColor={colors.textTertiary} {...extra} />
    </View>
  );

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={styles.modalSafe} edges={['top', 'bottom']}>
        <View style={styles.modalHeader}>
          <Text style={styles.modalTitle}>Contact for flat {flat.flatCode}</Text>
          <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityLabel="Close">
            <Ionicons name="close" size={22} color={colors.text} />
          </TouchableOpacity>
        </View>
        <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
          {field('First Name', firstName, setFirstName)}
          {field('Last Name', lastName, setLastName)}
          {field('Phone (WhatsApp)', phone, setPhone, { keyboardType: 'phone-pad', placeholder: '+91 9876543210' })}
          <View style={styles.chips}>
            {(['OWNER', 'TENANT'] as const).map((t) => (
              <TouchableOpacity key={t} accessibilityRole="button" accessibilityState={{ selected: residencyType === t }} style={[styles.chip, residencyType === t && styles.chipActive]} onPress={() => setResidencyType(t)}>
                <Text style={[styles.chipText, residencyType === t && styles.chipTextActive]}>{RESIDENCY_LABEL[t]}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <Text style={styles.hint}>Add a number only if this person has agreed to get society messages on WhatsApp.</Text>
          <Button
            label="Save"
            loading={save.isPending}
            onPress={() => {
              if (!firstName.trim() || !phone.trim()) {
                Alert.alert('Required', 'Enter a name and a phone number.');
                return;
              }
              save.mutate();
            }}
            fullWidth
          />
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

/** Flats nobody has registered on: save a name and number so they still get messages, and invite them. Admin only. */
export function UnregisteredFlats() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<UnregisteredFlat | null>(null);
  const { data: flats = [] } = useQuery({ queryKey: ['admin-flat-contacts'], queryFn: () => societiesApi.getFlatContacts() });

  const remove = useMutation({
    mutationFn: (flatId: string) => societiesApi.removeFlatContact(flatId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-flat-contacts'] }),
    onError: (e: any) => Alert.alert('Could not remove', errorText(e, 'Please try again.')),
  });

  const sendLink = async (f: UnregisteredFlat) => {
    const digits = f.contact!.phone.replace(/\D/g, '');
    const to = digits.length === 10 ? `91${digits}` : digits;
    try {
      await Linking.openURL(`https://wa.me/${to}?text=${encodeURIComponent(f.inviteMessage!)}`);
    } catch {
      // No WhatsApp on this phone: let them send it some other way.
      await Share.share({ message: f.inviteMessage! });
    }
  };

  const confirmRemove = (f: UnregisteredFlat) =>
    Alert.alert('Remove contact', `Remove the saved contact for ${f.flatCode}? Its link will stop working.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => remove.mutate(f.flatId) },
    ]);

  if (flats.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text style={styles.title}>Flats not registered yet ({flats.length})</Text>
      <Text style={styles.hint}>Save a name and number so these flats still get WhatsApp bills and reminders.</Text>
      {flats.map((f) => (
        <View key={f.flatId} style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.name} numberOfLines={1}>
              {f.flatCode}
              {f.contact ? ` · ${f.contact.firstName} ${f.contact.lastName}`.trimEnd() : ''}
            </Text>
            <Text style={styles.sub}>
              {f.contact ? `${f.contact.phone} · ${RESIDENCY_LABEL[f.contact.residencyType]}` : 'No contact saved'}
            </Text>
          </View>
          {f.contact && f.inviteMessage ? (
            <TouchableOpacity style={styles.action} onPress={() => sendLink(f)} hitSlop={8} accessibilityLabel={`Send registration link to flat ${f.flatCode}`}>
              <Ionicons name="logo-whatsapp" size={19} color="#25D366" />
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity style={styles.action} onPress={() => setEditing(f)} hitSlop={8} accessibilityLabel={`${f.contact ? 'Edit' : 'Add'} contact for flat ${f.flatCode}`}>
            <Ionicons name={f.contact ? 'create-outline' : 'person-add-outline'} size={19} color={colors.primary} />
          </TouchableOpacity>
          {f.contact ? (
            <TouchableOpacity style={styles.action} onPress={() => confirmRemove(f)} hitSlop={8} accessibilityLabel={`Remove contact for flat ${f.flatCode}`}>
              <Ionicons name="trash-outline" size={18} color={colors.error} />
            </TouchableOpacity>
          ) : null}
        </View>
      ))}
      {editing && <ContactModal flat={editing} onClose={() => setEditing(null)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginTop: spacing.base, paddingTop: spacing.md, backgroundColor: colors.surface },
  title: { ...typography.labelLarge, color: colors.text, fontWeight: '700', paddingHorizontal: spacing.base },
  hint: { ...typography.bodySmall, color: colors.textSecondary, paddingHorizontal: spacing.base, marginTop: 2 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.sm,
    paddingHorizontal: spacing.base, paddingVertical: spacing.md,
    borderBottomWidth: 1, borderBottomColor: colors.borderLight,
  },
  name: { ...typography.bodyMedium, color: colors.text, fontWeight: '600' },
  sub: { ...typography.bodySmall, color: colors.textSecondary },
  action: { padding: spacing.xs },
  modalSafe: { flex: 1, backgroundColor: colors.background },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: spacing.base },
  modalTitle: { ...typography.labelLarge, color: colors.text, fontWeight: '700' },
  modalBody: { padding: spacing.base, gap: spacing.md },
  label: { ...typography.labelMedium, color: colors.textSecondary, marginBottom: 4 },
  input: {
    ...typography.bodyMedium, color: colors.text, backgroundColor: colors.surface,
    borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.md, paddingVertical: 10,
  },
  chips: { flexDirection: 'row', gap: spacing.sm },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.base, paddingVertical: spacing.sm },
  chipActive: { borderColor: colors.primary, backgroundColor: colors.primaryLight },
  chipText: { ...typography.labelMedium, color: colors.textSecondary },
  chipTextActive: { color: colors.primary },
});
