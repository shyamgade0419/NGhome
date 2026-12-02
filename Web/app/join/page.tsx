'use client';

import { LookSwitch } from '@/components/LookSwitch';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Building2, Eye, EyeOff, Home } from 'lucide-react';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Select } from '@/components/ui/Select';
import { HERO_GRADIENT } from '@/lib/tones';

interface SocietyInfo {
  id: string;
  name: string;
  displayName?: string | null;
  flats: { id: string; flatCode: string; unitNumber?: string; buildingName?: string }[];
}

export default function JoinPage() {
  const router = useRouter();
  const [step, setStep] = useState<'code' | 'details'>('code');
  const [loading, setLoading] = useState(false);

  // Step 1: invite code
  const [code, setCode] = useState('');
  const [society, setSociety] = useState<SocietyInfo | null>(null);

  // Step 2: personal details
  const [flatId, setFlatId] = useState('');
  const [flatSearch, setFlatSearch] = useState('');
  const [residencyType, setResidencyType] = useState<'OWNER' | 'TENANT'>('OWNER');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // A personal link (/join?invite=…) fills in the society, flat, name and phone. Everything stays editable.
  useEffect(() => {
    const token = new URLSearchParams(window.location.search).get('invite');
    if (!token) return;
    (async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/societies/invite?token=${encodeURIComponent(token)}`);
        const body = await res.json();
        if (!res.ok) throw new Error(body?.message ?? 'This link is no longer valid');
        const invite = body?.data ?? body;
        if (!(await lookupCode(invite.joinCode))) return;
        setCode(invite.joinCode);
        setFlatId(invite.flatId);
        setResidencyType(invite.residencyType);
        setFirstName(invite.firstName);
        setLastName(invite.lastName);
        setPhone(invite.phone);
      } catch (err: any) {
        toast.error(err.message ?? 'This link is no longer valid', { duration: 6000 });
      } finally {
        setLoading(false);
      }
    })();
    // Once, when the page opens.
  }, []);

  const lookupCode = async (inviteCode?: string): Promise<boolean> => {
    const wanted = (inviteCode ?? code).trim().toUpperCase();
    if (!wanted) { toast.error('Enter your invite code'); return false; }
    setLoading(true);
    try {
      const res = await fetch(`/api/societies/by-code?code=${encodeURIComponent(wanted)}`);
      const body = await res.json();
      if (!res.ok) throw new Error(Array.isArray(body?.message) ? body.message.join(', ') : (body?.message ?? 'Invalid invite code'));
      // The API wraps every reply as { success, data }. Reading the wrapper itself as the society left
      // it with no name and no flats, so the flat picker never appeared.
      const info: SocietyInfo = body?.data ?? body;
      setSociety({ ...info, flats: info.flats ?? [] });
      // Left empty on purpose: pre-selecting the first flat would sign someone up to the wrong one if they missed it.
      setFlatId('');
      setFlatSearch('');
      setStep('details');
      return true;
    } catch (err: any) {
      toast.error(err.message ?? 'Could not find society');
      return false;
    } finally {
      setLoading(false);
    }
  };

  const submitJoin = async () => {
    if (!flatId) { toast.error('Select your flat'); return; }
    if (!firstName.trim() || !lastName.trim()) { toast.error('Enter your name'); return; }
    if (!email.includes('@')) { toast.error('Enter a valid email'); return; }
    if (!phone.match(/^\+?\d{7,15}$/)) { toast.error('Enter a valid phone number'); return; }
    if (password.length < 8) { toast.error('Password must be at least 8 characters'); return; }
    if (password !== confirmPassword) { toast.error('Passwords do not match'); return; }

    setLoading(true);
    try {
      const res = await fetch('/api/auth/join-society', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          joinCode: code.trim().toUpperCase(),
          flatId,
          residencyType,
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          password,
        }),
      });
      const envelope = await res.json();
      if (!res.ok) throw new Error(
        Array.isArray(envelope?.message) ? envelope.message.join(', ') : (envelope?.message ?? 'Registration failed')
      );

      // Someone else is already an active resident on this flat — the
      // membership was created PENDING, not ACTIVE. No session was issued;
      // send them to sign in later once an admin approves.
      if (envelope?.data?.requiresApproval) {
        toast.success(
          'Request submitted! This flat already has a resident, so the society admin needs to approve your request before you can sign in.',
          { duration: 6000 },
        );
        router.replace('/login');
        return;
      }

      toast.success('Welcome to ' + society?.name + '! Please sign in.');
      router.replace('/login');
    } catch (err: any) {
      toast.error(err.message ?? 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const allFlats = society?.flats ?? [];
  // Past a dozen or so flats a plain dropdown is slow to scan, so a search box narrows it. The chosen flat
  // is always kept in the list so typing in the box never silently drops the selection.
  const showFlatSearch = allFlats.length > 12;
  const q = flatSearch.trim().toLowerCase();
  const flatOptions = allFlats
    .filter((f) => !q || f.id === flatId || f.flatCode.toLowerCase().includes(q) || (f.buildingName ?? '').toLowerCase().includes(q))
    .map((f) => ({
      value: f.id,
      label: `${f.flatCode}${f.buildingName ? ' · ' + f.buildingName : ''}`,
    }));

  return (
    <div className="flex min-h-screen bg-slate-50">
      <LookSwitch floating />
      {/* Left branding */}
      <div className="hidden lg:flex lg:w-5/12 relative flex-col items-center justify-center overflow-hidden px-12 text-white g-hero" style={{ background: HERO_GRADIENT }}>
        <div aria-hidden className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-white/10" />
        <div aria-hidden className="pointer-events-none absolute -bottom-24 -left-16 h-60 w-60 rounded-full bg-white/5" />
        <div className="max-w-sm text-center">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-white/20 backdrop-blur">
            <Home size={32} className="text-white" />
          </div>
          <h1 className="text-3xl font-bold">NG Home</h1>
          <p className="mt-2 text-sm text-primary-200">Resident Portal</p>
          <p className="mt-8 text-base text-primary-100 leading-relaxed">
            Join your apartment society to view your maintenance bills, raise helpdesk requests, and stay connected with community announcements.
          </p>
          <div className="mt-10 space-y-4 text-left">
            {[
              { emoji: '🔑', title: 'Use your invite code', desc: 'Get it from your society admin or notice board' },
              { emoji: '🏠', title: 'Pick your flat', desc: 'Select your unit from the registered list' },
              { emoji: '📱', title: 'Instant access', desc: 'Bills, payments, helpdesk — all in one place' },
            ].map((f) => (
              <div key={f.title} className="flex items-start gap-3 rounded-xl bg-white/10 p-4">
                <span className="text-xl">{f.emoji}</span>
                <div>
                  <p className="text-sm font-semibold">{f.title}</p>
                  <p className="mt-0.5 text-xs text-primary-200">{f.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-md">
          {/* Mobile logo */}
          <div className="mb-6 lg:hidden flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary-600">
              <Building2 size={20} className="text-white" />
            </div>
            <div>
              <p className="font-bold text-slate-900">NG Home</p>
              <p className="text-xs text-slate-500">Resident Portal</p>
            </div>
          </div>

          {step === 'code' ? (
            <>
              <h2 className="text-2xl font-bold text-slate-900">Join your society</h2>
              <p className="mt-1 text-sm text-slate-500">
                Enter the invite code shared by your society admin to create your resident account.
              </p>
              <div className="mt-8 space-y-5">
                <Input
                  label="Invite Code *"
                  placeholder="e.g. CQV6-P9ZD"
                  value={code}
                  onChange={(e) => setCode(e.target.value.toUpperCase())}
                  onKeyDown={(e) => { if (e.key === 'Enter') void lookupCode(); }}
                  className="uppercase font-mono tracking-widest"
                />
                <Button onClick={() => void lookupCode()} loading={loading} className="w-full" size="lg">
                  Continue
                </Button>
              </div>
            </>
          ) : (
            <>
              <div className="mb-6 flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary-100">
                  <Building2 size={18} className="text-primary-600" />
                </div>
                <div>
                  <p className="font-semibold text-slate-900">{society?.name}</p>
                  <button
                    onClick={() => setStep('code')}
                    className="text-xs text-primary-600 hover:underline"
                  >
                    Change code
                  </button>
                </div>
              </div>

              <h2 className="text-2xl font-bold text-slate-900">Create your account</h2>
              <p className="mt-1 text-sm text-slate-500">Fill in your details to complete registration.</p>

              <div className="mt-6 space-y-4">
                {allFlats.length === 0 && (
                  <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                    <p className="font-semibold">{society?.displayName || society?.name} has not added its flats yet.</p>
                    <p className="mt-1 text-amber-800">
                      There is nothing to choose from, so you cannot join just now. Ask your society admin to add the flats
                      (Flats page), then come back with the same code.
                    </p>
                  </div>
                )}
                {allFlats.length > 0 && (
                  <div className="space-y-2">
                    {showFlatSearch && (
                      <Input
                        label={`Find your flat (${allFlats.length} flats)`}
                        placeholder="Type a flat number or building"
                        value={flatSearch}
                        onChange={(e) => setFlatSearch(e.target.value)}
                      />
                    )}
                    <Select
                      label="Your Flat *"
                      value={flatId}
                      onChange={(e) => setFlatId(e.target.value)}
                      options={flatOptions}
                      placeholder="Select your flat"
                    />
                    {showFlatSearch && q && flatOptions.length === 0 && (
                      <p className="text-xs text-red-600">No flat matches &ldquo;{flatSearch}&rdquo;.</p>
                    )}
                  </div>
                )}
                <Select
                  label="I am the flat's *"
                  value={residencyType}
                  onChange={(e) => setResidencyType(e.target.value as 'OWNER' | 'TENANT')}
                  options={[
                    { value: 'OWNER', label: 'Owner' },
                    { value: 'TENANT', label: 'Tenant (renting)' },
                  ]}
                />
                <div className="grid grid-cols-2 gap-4">
                  <Input label="First Name *" placeholder="Ravi" value={firstName} onChange={(e) => setFirstName(e.target.value)} />
                  <Input label="Last Name *" placeholder="Kumar" value={lastName} onChange={(e) => setLastName(e.target.value)} />
                </div>
                <Input label="Email *" type="email" placeholder="ravi@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
                <Input label="Phone *" type="tel" placeholder="+91 9876543210" value={phone} onChange={(e) => setPhone(e.target.value)} />
                <div className="relative">
                  <Input
                    label="Password *"
                    type={showPw ? 'text' : 'password'}
                    placeholder="Minimum 8 characters"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="new-password"
                  />
                  <button type="button" className="absolute right-3 top-8 text-slate-400 hover:text-slate-600" onClick={() => setShowPw(v => !v)}>
                    {showPw ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <div className="relative">
                  <Input
                    label="Confirm Password *"
                    type={showConfirm ? 'text' : 'password'}
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    error={confirmPassword.length > 0 && password !== confirmPassword ? 'Passwords do not match' : undefined}
                  />
                  <button type="button" className="absolute right-3 top-8 text-slate-400 hover:text-slate-600" onClick={() => setShowConfirm(v => !v)}>
                    {showConfirm ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <Button onClick={submitJoin} loading={loading} disabled={allFlats.length === 0} className="w-full" size="lg">
                  Join Society
                </Button>
              </div>
            </>
          )}

          <p className="mt-8 text-center text-sm text-slate-500">
            Already have an account?{' '}
            <Link href="/login" className="text-primary-600 font-medium hover:underline">Sign in</Link>
          </p>
          <p className="mt-2 text-center text-sm text-slate-500">
            Setting up a new society?{' '}
            <Link href="/register" className="text-primary-600 font-medium hover:underline">Register here</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
