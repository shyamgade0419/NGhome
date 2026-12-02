'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, MessageSquare, Pencil, Plus, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { flatContactsApi, type UnregisteredFlat } from '@/lib/api/endpoints';

function ContactModal({ flat, onClose }: { flat: UnregisteredFlat; onClose: () => void }) {
  const qc = useQueryClient();
  const [firstName, setFirstName] = useState(flat.contact?.firstName ?? '');
  const [lastName, setLastName] = useState(flat.contact?.lastName ?? '');
  const [phone, setPhone] = useState(flat.contact?.phone ?? '');
  const [residencyType, setResidencyType] = useState<'OWNER' | 'TENANT'>(flat.contact?.residencyType ?? 'OWNER');

  const save = useMutation({
    mutationFn: () => flatContactsApi.save(flat.flatId, { firstName: firstName.trim(), lastName: lastName.trim(), phone: phone.trim(), residencyType }),
    onSuccess: () => {
      toast.success(`Contact saved for ${flat.flatCode}`);
      qc.invalidateQueries({ queryKey: ['flat-contacts'] });
      onClose();
    },
    onError: (e: any) => {
      const m = e?.response?.data?.message;
      toast.error(Array.isArray(m) ? m.join(', ') : (m ?? 'Could not save'));
    },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4" onClick={onClose}>
      <div role="dialog" aria-label={`Contact for flat ${flat.flatCode}`} className="w-full max-w-sm rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="text-base font-semibold text-slate-900">Contact for flat {flat.flatCode}</h3>
          <button onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100">
            <X size={16} />
          </button>
        </div>
        <div className="space-y-4 px-5 py-5">
          <div className="grid grid-cols-2 gap-3">
            <Input label="First Name *" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
            <Input label="Last Name" value={lastName} onChange={(e) => setLastName(e.target.value)} />
          </div>
          <Input label="Phone (WhatsApp) *" type="tel" placeholder="+91 9876543210" value={phone} onChange={(e) => setPhone(e.target.value)} />
          <Select
            label="Owner or tenant"
            value={residencyType}
            onChange={(e) => setResidencyType(e.target.value as 'OWNER' | 'TENANT')}
            options={[{ value: 'OWNER', label: 'Owner' }, { value: 'TENANT', label: 'Tenant (renting)' }]}
          />
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Add a number only if this person has agreed to get society messages on WhatsApp.
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-slate-100 px-5 py-4">
          <Button variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
          <Button
            size="sm"
            loading={save.isPending}
            onClick={() => {
              if (!firstName.trim() || !phone.trim()) { toast.error('Enter a name and a phone number'); return; }
              save.mutate();
            }}
          >
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Flats nobody has registered on: save a name and number so they still get messages, and invite them. Admin only. */
export function UnregisteredFlats() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<UnregisteredFlat | null>(null);
  const { data: flats = [] } = useQuery({ queryKey: ['flat-contacts'], queryFn: () => flatContactsApi.list().then((r) => r.data) });

  const remove = useMutation({
    mutationFn: (flatId: string) => flatContactsApi.remove(flatId),
    onSuccess: () => {
      toast.success('Contact removed');
      qc.invalidateQueries({ queryKey: ['flat-contacts'] });
    },
    onError: (e: any) => toast.error(e?.response?.data?.message ?? 'Could not remove'),
  });

  const sendInvite = (f: UnregisteredFlat) => {
    const digits = f.contact!.phone.replace(/\D/g, '');
    const to = digits.length === 10 ? `91${digits}` : digits;
    window.open(`https://wa.me/${to}?text=${encodeURIComponent(f.inviteMessage!)}`, '_blank', 'noopener');
  };

  const copyLink = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy the link');
    }
  };

  if (flats.length === 0) return null;

  return (
    <section className="mt-8" aria-label="Flats not registered yet">
      <h2 className="text-sm font-semibold text-slate-900">Flats not registered yet ({flats.length})</h2>
      <p className="mt-1 max-w-2xl text-xs text-slate-500">
        Save a name and number so these flats still get WhatsApp bills and reminders. Send each person their own link and
        their details are filled in when they register.
      </p>
      <div className="mt-3 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
        {flats.map((f) => (
          <div key={f.flatId} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-slate-900">
                {f.flatCode}
                {f.contact ? ` · ${f.contact.firstName} ${f.contact.lastName}`.trimEnd() : ''}
              </p>
              <p className="text-xs text-slate-500">
                {f.contact ? `${f.contact.phone} · ${f.contact.residencyType === 'TENANT' ? 'Tenant' : 'Owner'}` : 'No contact saved'}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-1">
              {f.contact && f.inviteUrl && (
                <>
                  <Button variant="ghost" size="sm" className="text-green-700 hover:bg-green-50" onClick={() => sendInvite(f)}>
                    <MessageSquare size={13} className="mr-1" /> Send link
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => copyLink(f.inviteUrl!)}>
                    <Copy size={13} className="mr-1" /> Copy
                  </Button>
                </>
              )}
              <Button variant="ghost" size="sm" onClick={() => setEditing(f)}>
                {f.contact ? <Pencil size={13} className="mr-1" /> : <Plus size={13} className="mr-1" />}
                {f.contact ? 'Edit' : 'Add contact'}
              </Button>
              {f.contact && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-red-600 hover:bg-red-50"
                  onClick={() => { if (confirm(`Remove the saved contact for ${f.flatCode}? Its link will stop working.`)) remove.mutate(f.flatId); }}
                >
                  Remove
                </Button>
              )}
            </div>
          </div>
        ))}
      </div>
      {editing && <ContactModal flat={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}
