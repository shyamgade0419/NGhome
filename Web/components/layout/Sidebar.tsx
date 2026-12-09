'use client';
import { LookSwitch } from '@/components/LookSwitch';
import { areaForPath } from '@/lib/areas';
import { tint, tones } from '@/lib/tones';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import {
  LayoutDashboard,
  Receipt,
  CreditCard,
  Wallet,
  BarChart3,
  Megaphone,
  Settings,
  LogOut,
  Building2,
  Users,
  Home,
  Landmark,
  Bell,
  Droplets,
  FileText,
  UserCircle,
  CalendarDays,
  FolderOpen,
  ShieldCheck,
  Wrench,
  LayoutList,
  HelpCircle,
  PiggyBank,
  CalendarCheck,
  DoorOpen,
  Package,
  UserCheck,
  Car,
  ClipboardCheck,
  BookOpen,
  BadgePercent,
  Zap,
} from 'lucide-react';
import { cn, initials } from '@/lib/utils';
import { useAuth } from '@/lib/auth/AuthContext';
import { useSidebar } from './SidebarContext';
import { useBranding } from '@/components/BrandingProvider';
import { useFeatures } from '@/lib/useFeatures';

/* Admin + Staff nav */
const ADMIN_NAV = [
  { href: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/billing', icon: Receipt, label: 'Billing' },
  { href: '/billing/statement', icon: LayoutList, label: 'Maintenance Sheet' },
  { href: '/billing/report', icon: FileText, label: 'Monthly Report' },
  { href: '/billing/opening', icon: BookOpen, label: 'Opening Balances' },
  { href: '/billing/discounts', icon: BadgePercent, label: 'Flat Discounts' },
  { href: '/billing/advances', icon: PiggyBank, label: 'Advance Credit' },
  { href: '/billing/my', icon: FileText, label: 'My Bills' },
  { href: '/payments', icon: CreditCard, label: 'Payments' },
  { href: '/expenses', icon: Wallet, label: 'Expenses' },
  { href: '/accounts', icon: Landmark, label: 'Accounts' },
  { href: '/residents', icon: Users, label: 'Residents' },
  { href: '/flats', icon: Home, label: 'Flats' },
  { href: '/water', icon: Droplets, label: 'Water Billing' },
  { href: '/reports', icon: BarChart3, label: 'Reports' },
  { href: '/community', icon: Megaphone, label: 'Community' },
  { href: '/helpdesk', icon: Wrench, label: 'Helpdesk' },
  { href: '/meetings', icon: CalendarDays, label: 'Meetings' },
  { href: '/documents', icon: FolderOpen, label: 'Documents' },
  { href: '/amenities', icon: CalendarCheck, label: 'Amenities' },
  { href: '/visitors', icon: DoorOpen, label: 'Visitors' },
  { href: '/parcels', icon: Package, label: 'Parcels' },
  { href: '/household-help', icon: UserCheck, label: 'Household Help' },
  { href: '/vehicles', icon: Car, label: 'Vehicles & Parking' },
  { href: '/staff-attendance', icon: ClipboardCheck, label: 'Staff Attendance' },
  { href: '/salaries', icon: UserCircle, label: 'Salaries' },
  { href: '/audit-logs', icon: ShieldCheck, label: 'Audit Logs' },
  { href: '/notifications', icon: Bell, label: 'Notifications' },
  { href: '/settings', icon: Settings, label: 'Settings' },
];

/* Resident-only nav */
const RESIDENT_NAV = [
  { href: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { href: '/billing/my', icon: FileText, label: 'My Bills' },
  { href: '/billing/statement', icon: LayoutList, label: 'Maintenance Sheet' },
  { href: '/billing/report', icon: FileText, label: 'Monthly Report' },
  { href: '/finances', icon: PiggyBank, label: 'Society Finances' },
  { href: '/meetings', icon: CalendarDays, label: 'Meetings' },
  { href: '/community', icon: Megaphone, label: 'Community' },
  { href: '/helpdesk', icon: Wrench, label: 'Helpdesk' },
  { href: '/electricity', icon: Zap, label: 'Electricity' },
  { href: '/documents', icon: FolderOpen, label: 'Documents' },
  { href: '/notifications', icon: Bell, label: 'Notifications' },
];

const ADMIN_ROLES = ['SOCIETY_ADMIN', 'SOCIETY_ACCOUNTANT', 'SOCIETY_STAFF', 'PLATFORM_ADMIN'];

export function Sidebar() {
  const pathname = usePathname();
  const { user, activeMembership, logout } = useAuth();
  const { isOpen, close } = useSidebar();
  const branding = useBranding();
  const { pathOn } = useFeatures();

  // Auto-close on mobile when navigating to a new route
  useEffect(() => {
    close();
  }, [pathname, close]);

  const role = activeMembership?.role ?? user?.currentRole ?? '';
  const isAdmin = ADMIN_ROLES.includes(role) || !!user?.isPlatformAdmin;
  // Gate staff work in the mobile app: there is nothing for them to open on the web.
  const NAV = role === 'SECURITY_GUARD' && !user?.isPlatformAdmin ? [] : isAdmin ? ADMIN_NAV : RESIDENT_NAV;

  return (
    <>
      {/* Mobile backdrop — tap to close */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
          onClick={close}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          // Base — fixed overlay on mobile
          'fixed inset-y-0 left-0 z-50 flex h-full w-64 flex-col',
          'border-r border-slate-200 bg-white',
          'transition-transform duration-300 ease-in-out',
          // Desktop — back in the flex flow, always visible, no transform
          'lg:static lg:h-screen lg:w-60 lg:translate-x-0 lg:transition-none lg:z-auto',
          // Mobile open / closed
          isOpen ? 'translate-x-0 shadow-xl' : '-translate-x-full',
        )}
      >
        {/* Logo */}
        <div className="flex h-16 flex-shrink-0 items-center gap-2.5 border-b border-slate-100 px-5">
          {branding?.logoDataUri ? (
            // eslint-disable-next-line @next/next/no-img-element -- a small data URI; next/image adds nothing here
            <img src={branding.logoDataUri} alt="" className="h-8 w-8 flex-shrink-0 rounded-lg object-contain" />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-600">
              <Building2 size={16} className="text-white" />
            </div>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900 leading-none">{branding?.appName ?? 'NG Home'}</p>
            <p className="text-[10px] text-slate-400 leading-none mt-0.5">
              {branding?.appName ? 'Powered by NovaGade' : 'by NovaGade'}
            </p>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-0.5 scrollbar-thin">
          {NAV.filter((item) => pathOn(item.href)).map(({ href, icon: Icon, label }) => {
            // Exact match for '/', prefix match for everything else.
            // /billing/my must not match /billing, so check prefix with trailing slash.
            const active =
              href === '/'
                ? pathname === '/'
                : pathname === href || pathname.startsWith(href + '/');
            return (
              <Link
                key={href}
                href={href}
                className={cn(
                  'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary-50 text-primary-700'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
                )}
                style={active && areaForPath(href) ? { backgroundColor: tint(tones[areaForPath(href)!.tone], 0.88) } : undefined}
              >
                <Icon size={18} style={{ color: areaForPath(href)?.tone ? tones[areaForPath(href)!.tone] : undefined }} />
                {label}
              </Link>
            );
          })}
        </nav>

        {/* Help shortcut */}
        <div className="flex-shrink-0 px-3 pb-1">
          <Link
            href="/help"
            className={cn(
              'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              pathname === '/help'
                ? 'bg-primary-50 text-primary-700'
                : 'text-slate-500 hover:bg-slate-100 hover:text-slate-700',
            )}
          >
            <HelpCircle size={16} />
            Help Center
          </Link>
        </div>

        {/* User footer */}
        <div className="flex-shrink-0 border-t border-slate-100 p-3">
          <div className="mb-2 flex items-center justify-between px-2">
            <span className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Look</span>
            <LookSwitch />
          </div>
          <div className="flex items-center gap-2.5 rounded-lg px-2 py-2">
            <Link
              href="/profile"
              className="flex min-w-0 flex-1 items-center gap-2.5 hover:opacity-80 transition-opacity"
              title="My Profile"
            >
              <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-primary-100 text-xs font-bold text-primary-700">
                {user ? initials(user.displayName) : '…'}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-slate-900">{user?.displayName}</p>
                <p className="truncate text-[10px] text-slate-400">
                  {(role || 'User').replace(/_/g, ' ')}
                </p>
              </div>
            </Link>
            <button
              onClick={logout}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              title="Sign out"
            >
              <LogOut size={15} />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
