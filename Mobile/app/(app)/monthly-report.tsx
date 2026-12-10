/**
 * Monthly Report — shared by admins and residents.
 *
 * Once a month's maintenance sheet is closed, this shows what the month looked like: the maintenance collected, what was
 * spent item by item, and where the money stood on the day it was closed (corpus, regular maintenance, each fund). The
 * same report can be saved as a PDF to share in the group. A month that is still open has none.
 */
import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, ActivityIndicator, Alert } from 'react-native';
import { SafeAreaView } from '@/components/layout/GlassSafeArea';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { societiesApi } from '@/api/endpoints/societies.api';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system/legacy';
import apiClient from '@/api/client';
import { billingApi } from '@/api/endpoints/billing.api';
import { useAuth } from '@/hooks/useAuth';
import { useBranding } from '@/hooks/useBranding';
import { ScreenHeader } from '@/components/layout/ScreenHeader';
import { LoadingState } from '@/components/ui/LoadingState';
import { EmptyState } from '@/components/ui/EmptyState';
import { colors, spacing, typography, radius } from '@/theme';
import { buildMonthlyReportHtml, longDay, MonthlyReport, monthlyReportFileName, rupees, shortDay } from '@/utils/monthlyReport';
import { BillingPeriod, billingPeriodName } from '@/types/billing.types';

const Row = ({ label, value, strong, sub }: { label: string; value: string; strong?: boolean; sub?: boolean }) => (
  <View style={styles.row}>
    <Text style={[styles.rowLabel, strong && styles.strong, sub && styles.sub]} numberOfLines={2}>{label}</Text>
    <Text style={[styles.rowValue, strong && styles.strong, sub && styles.sub]}>{value}</Text>
  </View>
);

export default function MonthlyReportScreen() {
  const { user } = useAuth();
  const branding = useBranding();
  const qc = useQueryClient();
  const isAdmin = user?.currentRole === 'SOCIETY_ADMIN' || user?.currentRole === 'SOCIETY_ACCOUNTANT';
  const [picked, setPicked] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // The periods a resident may see; the closed ones are the months with a report.
  const { data: periods = [], isLoading: loadingPeriods } = useQuery({
    queryKey: ['billing-periods-report', isAdmin],
    queryFn: async () => {
      if (isAdmin) return (await billingApi.getBillingPeriods({ limit: 24 })).data ?? [];
      return billingApi.listPublishedPeriods();
    },
  });
  const closed: BillingPeriod[] = periods.filter((p) => p.status === 'CLOSED' && p.kind !== 'OPENING');
  const selectedId = picked ?? closed[0]?.id ?? null;

  const { data: report, isLoading, isError, refetch, isRefetching } = useQuery({
    queryKey: ['monthly-report', selectedId],
    queryFn: async () => {
      const res = await apiClient.get<{ data?: MonthlyReport } & Partial<MonthlyReport>>(`/statements/period/${selectedId}/report`);
      return ((res.data as any)?.data ?? res.data) as MonthlyReport;
    },
    enabled: !!selectedId,
  });

  const download = async () => {
    if (!report) return;
    setExporting(true);
    try {
      // The letterhead is whatever Society Settings says right now.
      const society = await qc
        .fetchQuery({ queryKey: ['letterhead-society'], queryFn: societiesApi.getMySociety, staleTime: 0 })
        .catch(() => null);
      const html = buildMonthlyReportHtml(report, society ?? { name: branding.appName });
      const printed = await Print.printToFileAsync({ html });
      let uri = printed.uri;
      try {
        const named = `${FileSystem.cacheDirectory}${monthlyReportFileName(report.period.title)}`;
        await FileSystem.copyAsync({ from: printed.uri, to: named });
        uri = named;
      } catch {
        // Keep the original file: a PDF with an odd name still beats none.
      }
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: `${report.period.title} — Monthly Report` });
      } else {
        Alert.alert('Saved', 'PDF generated, but sharing isn’t available on this device.');
      }
    } catch (e: any) {
      Alert.alert('Error', e?.message ?? 'Failed to generate PDF.');
    } finally {
      setExporting(false);
    }
  };

  const b = report?.balances;
  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScreenHeader
        title="Monthly Report"
        showBack
        rightAction={
          report ? (
            <TouchableOpacity onPress={download} hitSlop={8} disabled={exporting} testID="report-download">
              {exporting ? <ActivityIndicator size="small" color={colors.primary} /> : <Ionicons name="download-outline" size={20} color={colors.primary} />}
            </TouchableOpacity>
          ) : undefined
        }
      />
      {loadingPeriods ? (
        <LoadingState />
      ) : closed.length === 0 ? (
        <EmptyState
          icon="document-text-outline"
          title="No monthly report yet"
          description="A month's report appears here once its maintenance sheet is closed."
        />
      ) : (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.chips} contentContainerStyle={styles.chipRow}>
            {closed.map((p) => (
              <TouchableOpacity key={p.id} style={[styles.chip, selectedId === p.id && styles.chipOn]} onPress={() => setPicked(p.id)}>
                <Text style={[styles.chipText, selectedId === p.id && styles.chipTextOn]}>{billingPeriodName(p)}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
          {isLoading ? (
            <LoadingState />
          ) : isError || !report || !b ? (
            <EmptyState icon="alert-circle-outline" title="Couldn’t load the report" description="Pull down to try again." />
          ) : (
            <ScrollView
              contentContainerStyle={styles.body}
              refreshControl={<RefreshControl refreshing={isRefetching} onRefresh={refetch} />}
            >
              <Text style={styles.title}>{report.period.title}</Text>

              <Text style={styles.section}>Maintenance collected</Text>
              <View style={styles.card}>
                <Row label="Billed" value={rupees(report.collection.billed)} />
                <Row label="Collected" value={rupees(report.collection.collected)} strong />
                <Row label="Pending" value={rupees(report.collection.pending)} />
                <Row label="Flats paid" value={`${report.collection.flatsPaid} of ${report.collection.flatsTotal}`} />
              </View>

              <Text style={styles.section}>Expenses</Text>
              <View style={styles.card}>
                {report.expenses.categories.length === 0 && <Text style={styles.empty}>No expenses this month.</Text>}
                {report.expenses.categories.map((c) => (
                  <View key={c.name} style={styles.cat}>
                    <Row label={c.name} value={rupees(c.total)} strong />
                    {c.items.map((i, n) => (
                      <Row
                        key={`${c.name}-${n}`}
                        sub
                        label={`${shortDay(i.date)} · ${i.description}${i.payee ? ` — ${i.payee}` : ''}`}
                        value={rupees(i.amount)}
                      />
                    ))}
                  </View>
                ))}
                <View style={styles.total}><Row label="Total expenses" value={rupees(report.expenses.total)} strong /></View>
              </View>

              <Text style={styles.section}>Account balance as of {longDay(b.asOf)}</Text>
              <View style={styles.card}>
                <Row label="Corpus" value={rupees(b.corpus)} />
                <Row label="Regular maintenance" value={rupees(b.regular)} />
                {b.funds.map((f) => <Row key={f.name} label={f.name} value={rupees(f.balance)} />)}
                <View style={styles.total}><Row label="Total in the bank" value={rupees(b.bankTotal)} strong /></View>
              </View>
              {b.fundsExceedBank && (
                <Text style={styles.warn}>The funds add up to more than the bank holds; the books need a check.</Text>
              )}
              <Text style={styles.foot}>Balances are as on the day the month was closed.</Text>
            </ScrollView>
          )}
        </>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  chips: { flexGrow: 0, flexShrink: 0 },
  chipRow: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.sm },
  chip: { paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radius.full, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  chipOn: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { ...typography.bodySmall, color: colors.textSecondary },
  chipTextOn: { color: '#fff' },
  body: { padding: spacing.lg, paddingBottom: spacing["2xl"] },
  title: { ...typography.headingMedium, color: colors.text },
  section: { ...typography.labelMedium, color: colors.textSecondary, marginTop: spacing.lg, marginBottom: spacing.xs, textTransform: 'uppercase' },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, gap: spacing.md },
  rowLabel: { ...typography.bodyMedium, color: colors.text, flex: 1 },
  rowValue: { ...typography.bodyMedium, color: colors.text },
  strong: { fontWeight: '700' },
  sub: { color: colors.textSecondary, fontSize: 13 },
  cat: { marginBottom: spacing.sm },
  total: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.xs, paddingTop: spacing.xs },
  empty: { ...typography.bodyMedium, color: colors.textSecondary },
  warn: { ...typography.bodySmall, color: colors.error, marginTop: spacing.sm },
  foot: { ...typography.bodySmall, color: colors.textSecondary, marginTop: spacing.md },
});
