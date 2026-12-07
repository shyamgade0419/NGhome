import React from 'react';
import { ActivityIndicator, Alert, FlatList, Linking, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from '@/components/layout/GlassSafeArea';
import { Ionicons } from '@expo/vector-icons';
import { useMutation, useQuery } from '@tanstack/react-query';
import { billingApi } from '@/api/endpoints/billing.api';
import { whatsappApi } from '@/api/endpoints/whatsapp.api';
import { Button } from '@/components/ui/Button';
import { colors, radius, spacing, typography } from '@/theme';
import { inr } from '@/utils/format';
import { BillReminder, whatsappUrl } from '@/utils/reminders';

/** Open WhatsApp on a ready-made message. Falls back to the share sheet-free wa.me page if the app cannot be reached. */
export async function openWhatsApp(reminder: Pick<BillReminder, 'message' | 'residentPhone'>) {
  try {
    await Linking.openURL(whatsappUrl(reminder.message, reminder.residentPhone));
  } catch {
    Alert.alert('WhatsApp', 'WhatsApp could not be opened on this phone.');
  }
}

/**
 * Every unpaid flat of a period, who a reminder goes to (the tenant when the flat has one, otherwise the owner), and
 * a one-tap WhatsApp message worded from the society's template. "Notify all in the app" sends a notification with
 * a sound to every one of them at once.
 */
export function RemindAllModal({ periodId, onClose }: { periodId: string; onClose: () => void }) {
  const { data, isLoading } = useQuery({
    queryKey: ['billing-period-reminders', periodId],
    queryFn: () => billingApi.getReminders(periodId),
  });
  const list = data ?? [];

  // With the society's own number linked and switched on, WhatsApp goes out of it (in batches) rather than from this phone.
  const { data: wa } = useQuery({ queryKey: ['whatsapp-status'], queryFn: () => whatsappApi.status() });
  const fromSociety = !!wa && wa.allowed && wa.enabled && wa.hasSession;

  const whatsappRemind = useMutation({
    mutationFn: (billIds?: string[]) => billingApi.sendWhatsappReminders(periodId, billIds),
    onSuccess: (r) =>
      Alert.alert(
        r.queued > 0 ? 'Reminders queued' : 'Nothing new to send',
        [
          r.queued > 0
            ? `${r.queued} reminder${r.queued === 1 ? '' : 's'} will go out of the society's WhatsApp number` +
              (r.batches > 1 ? `, in ${r.batches} batches of ${r.batchSize}, ${r.gapMinutes} minutes apart` : '') +
              ', between 9am and 8pm.'
            : '',
          r.alreadyQueued ? `${r.alreadyQueued} already reminded today.` : '',
          r.withoutNumber.length ? `No number saved for: ${r.withoutNumber.join(', ')}.` : '',
        ]
          .filter(Boolean)
          .join('\n\n'),
      ),
    onError: (e: any) => Alert.alert('Could not queue the reminders', e?.response?.data?.message ?? 'Please try again.'),
  });
  const confirmWhatsapp = () =>
    Alert.alert(
      'WhatsApp all unpaid flats',
      `Send a WhatsApp reminder to ${list.length} flat${list.length === 1 ? '' : 's'} from the society's number? Batches of 40 go out 20 minutes apart.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Send', onPress: () => whatsappRemind.mutate(undefined) },
      ],
    );
  const remindFlat = (item: BillReminder) => (fromSociety ? whatsappRemind.mutate([item.billId]) : openWhatsApp(item));

  const notifyAll = useMutation({
    mutationFn: () => billingApi.sendReminders(periodId),
    onSuccess: (r) =>
      Alert.alert(
        'Reminders sent',
        `Sent to ${r.sent} of ${r.unpaid} unpaid flat${r.unpaid === 1 ? '' : 's'}.` +
          (r.withoutResident.length ? `\n\nNo resident registered yet in: ${r.withoutResident.join(', ')}.` : ''),
      ),
    onError: (e: any) => Alert.alert('Error', e?.response?.data?.message ?? 'Could not send the reminders.'),
  });

  const confirmNotify = () =>
    Alert.alert('Notify all unpaid flats', `Send a reminder notification to ${list.length} flat${list.length === 1 ? '' : 's'} now?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Send', onPress: () => notifyAll.mutate() },
    ]);

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
        <View style={s.header}>
          <View style={{ flex: 1 }}>
            <Text style={s.title}>Remind unpaid flats</Text>
            <Text style={s.meta}>
              {list.length} unpaid · {list.filter((r) => !!r.residentPhone).length} with a saved number · goes to the tenant, else the owner
            </Text>
          </View>
          <TouchableOpacity onPress={onClose} hitSlop={12} accessibilityLabel="Close">
            <Ionicons name="close" size={22} color={colors.text} />
          </TouchableOpacity>
        </View>

        {isLoading ? (
          <View style={s.center}><ActivityIndicator color={colors.primary} /></View>
        ) : (
          <FlatList
            data={list}
            keyExtractor={(r) => r.billId}
            ListHeaderComponent={
              list.length > 0 ? (
                <View style={s.notifyBox}>
                  {fromSociety && (
                    <Button label={`WhatsApp all ${list.length} from the society number`} onPress={confirmWhatsapp} loading={whatsappRemind.isPending} fullWidth />
                  )}
                  <Button label={`Notify all ${list.length} in the app`} onPress={confirmNotify} loading={notifyAll.isPending} fullWidth variant={fromSociety ? 'outline' : undefined} />
                  <Text style={s.hint}>
                    {fromSociety
                      ? "WhatsApp goes out of the society's linked number, 40 at a time with a pause between batches. Nothing is sent from this phone."
                      : "Sends a notification, with a sound, to every unpaid flat at once. The society's WhatsApp number is not linked or switched on, so each Send opens WhatsApp on this phone."}
                  </Text>
                </View>
              ) : null
            }
            ListEmptyComponent={<Text style={s.empty}>Every flat has paid. Nothing to remind.</Text>}
            renderItem={({ item }) => (
              <View style={s.row}>
                <View style={{ flex: 1 }}>
                  <Text style={s.flat}>{item.flatCode}</Text>
                  {item.residentName ? (
                    <Text style={s.who} numberOfLines={1}>
                      {item.residentName} · {item.residentType === 'TENANT' ? 'Tenant' : 'Owner'}
                    </Text>
                  ) : (
                    <Text style={s.warn}>No resident registered</Text>
                  )}
                  {item.residentPhone ? <Text style={s.phone}>{item.residentPhone}</Text> : null}
                </View>
                <Text style={s.amount}>{inr(item.pendingAmount)}</Text>
                <TouchableOpacity
                  style={[s.wa, !item.residentPhone && s.waNoNumber]}
                  onPress={() => remindFlat(item)}
                  accessibilityLabel={`WhatsApp Flat ${item.flatCode}`}
                >
                  <Ionicons name="logo-whatsapp" size={16} color="#128C5E" />
                  <Text style={s.waText}>{item.residentPhone ? 'Send' : 'Pick contact'}</Text>
                </TouchableOpacity>
              </View>
            )}
            ItemSeparatorComponent={() => <View style={s.sep} />}
            ListFooterComponent={<View style={{ height: spacing['3xl'] }} />}
          />
        )}
      </SafeAreaView>
    </Modal>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.base,
    borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface,
  },
  title: { ...typography.headingSmall, color: colors.text },
  meta: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 2 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  notifyBox: { padding: spacing.base, gap: spacing.sm },
  hint: { ...typography.bodySmall, color: colors.textSecondary },
  empty: { ...typography.bodyMedium, color: colors.textSecondary, textAlign: 'center', padding: spacing['2xl'] },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.base, paddingVertical: spacing.md, backgroundColor: colors.surface },
  sep: { height: 1, backgroundColor: colors.borderLight },
  flat: { ...typography.labelLarge, color: colors.text },
  who: { ...typography.bodySmall, color: colors.textSecondary, marginTop: 1 },
  warn: { ...typography.bodySmall, color: colors.warning, marginTop: 1 },
  phone: { ...typography.bodySmall, color: '#128C5E', marginTop: 1 },
  amount: { ...typography.labelLarge, color: colors.warning },
  wa: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.md, paddingVertical: spacing.sm,
    borderRadius: radius.md, backgroundColor: colors.secondaryLight, borderWidth: 1, borderColor: '#25D366',
  },
  waNoNumber: { borderColor: colors.border },
  waText: { ...typography.labelMedium, color: '#128C5E' },
});
