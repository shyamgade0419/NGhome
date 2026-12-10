'use client';

import { useQuery } from '@tanstack/react-query';
import { societyApi } from '@/lib/api/endpoints';
import { addressLine, PDF_FOOTER } from '@/lib/monthlyReport';

/**
 * Shown only on paper: the society's letterhead (from Society Settings) with the document's title and month, and NG Home's
 * footer at the bottom of every page.
 */
export function PrintLetterhead({ title, period }: { title: string; period: string }) {
  const { data: society } = useQuery({
    queryKey: ['letterhead-society'],
    queryFn: () => societyApi.getMySociety().then((r: any) => r.data?.data ?? r.data ?? r),
    staleTime: 0,
  });
  const address = society ? addressLine(society) : '';
  return (
    <>
      <div className="hidden print:block text-center text-[#14213D]">
        <div className="border-b-4 border-double border-[#14213D] pb-2">
          <div className="text-[18pt] font-bold uppercase">{society?.name ?? 'Society'}</div>
          {address && <div className="text-[11px] text-black">{address}</div>}
          {society?.phone && <div className="text-[11px] text-black">Association contact: {society.phone}</div>}
        </div>
        <div className="my-3 text-black">
          <div className="text-sm font-bold uppercase">{title}</div>
          {period && <div className="text-[11px] text-slate-600">{period}</div>}
        </div>
      </div>
      <div className="hidden print:block fixed bottom-0 left-0 right-0 border-t border-[#14213D] bg-white pt-1 text-center text-[10px] text-slate-600">
        {PDF_FOOTER}
      </div>
    </>
  );
}
