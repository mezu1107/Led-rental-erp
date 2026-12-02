import React, { useState } from 'react';
import {
  BarChart3,
  Boxes,
  Building2,
  CalendarCheck,
  CalendarClock,
  Cloud,
  CreditCard,
  DatabaseBackup,
  DownloadCloud,
  FileSpreadsheet,
  FileText,
  HardDriveDownload,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  Printer,
  QrCode,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Target,
  Truck,
  UserCheck,
  Users,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CameraScannerModal, type ScanResolveResult } from './CameraScannerModal';

export interface NavItem {
  title: string;
  url: string;
  icon: React.ComponentType<{ className?: string }>;
}

export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Overview & Sales',
    items: [
      { title: 'Dashboard & Overview', url: '/', icon: LayoutDashboard },
      { title: 'POS Terminal', url: '/pos', icon: ShoppingCart },
      { title: 'Bookings (Events)', url: '/bookings', icon: CalendarCheck },
      { title: 'Sales Leads', url: '/leads', icon: Target },
      { title: 'Quotations', url: '/quotations', icon: FileText },
      { title: 'Invoices', url: '/invoices', icon: Receipt },
      { title: 'Clients Directory', url: '/clients', icon: Building2 },
    ],
  },
  {
    label: 'Catalog & Inventory',
    items: [
      { title: 'Products & Models', url: '/products', icon: Package },
      { title: 'Warehouse Inventory', url: '/inventory', icon: Boxes },
    ],
  },
  {
    label: 'Finance & Expenses',
    items: [
      { title: 'Payments & Receipts', url: '/payments', icon: CreditCard },
      { title: 'Payment Vouchers', url: '/vouchers', icon: FileSpreadsheet },
      { title: 'Event Expenses', url: '/event-expenses', icon: CalendarClock },
      { title: 'Monthly Expenses', url: '/monthly-expenses', icon: Wallet },
    ],
  },
  {
    label: 'Fleet & Workforce',
    items: [
      { title: 'Trips & Vehicles', url: '/trips', icon: Truck },
      { title: 'Vehicle Maintenance', url: '/vehicle-maintenance', icon: Wrench },
      { title: 'Staff Directory', url: '/staff', icon: Users },
      { title: 'Salaries & Payroll', url: '/salaries', icon: UserCheck },
    ],
  },
  {
    label: 'Reports & Print',
    items: [
      { title: 'Reports & Analytics', url: '/reports', icon: BarChart3 },
      { title: 'Printing Hub', url: '/printing', icon: Printer },
      { title: 'Excel Backup', url: '/excel-backup', icon: HardDriveDownload },
      { title: 'Backup & Restore', url: '/backup-restore', icon: DatabaseBackup },
    ],
  },
  {
    label: 'Administration & Cloud',
    items: [
      { title: 'Users & Roles', url: '/users-roles', icon: ShieldCheck },
      { title: 'Company Settings', url: '/settings', icon: Settings },
      { title: 'Updates System', url: '/updates', icon: DownloadCloud },
      { title: 'Online Cloud System', url: '/cloud-system', icon: Cloud },
    ],
  },
];

interface LayoutProps {
  currentPath: string;
  navigate: (path: string) => void;
  children: React.ReactNode;
}

export function Layout({ currentPath, navigate, children }: LayoutProps) {
  const { user, settings, logout, notify } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const basePath = currentPath.split('?')[0];

  const isActive = (url: string) => {
    if (url === '/') return basePath === '/';
    return basePath === url;
  };

  const handleGlobalScanResult = (res: ScanResolveResult) => {
    setScannerOpen(false);
    const label =
      String(res.record.name || res.record.booking_number || res.record.invoice_number || res.record.quote_number || res.record.receipt_number || res.record.asset_code || '');
    notify(`Scanned ${res.type.replace('_', ' ')}: ${label}`);
    navigate(`${res.route}?code=${encodeURIComponent(String(res.record.product_code || res.record.booking_number || res.record.invoice_number || res.record.quote_number || res.record.receipt_number || res.record.asset_code || ''))}`);
  };

  const renderSidebar = (isMobile: boolean) => {
    const isCollapsed = collapsed && !isMobile;
    return (
      <div className="glass-surface flex h-full flex-col border-r text-[#172554]">
        <div className="flex h-14 items-center justify-between border-b border-[var(--border)] px-3">
          <button
            type="button"
            onClick={() => {
              navigate('/');
              setMobileOpen(false);
            }}
            className="flex items-center gap-2.5 rounded-xl p-1 text-left"
          >
            <img
              src="/assets/aistudio/image_99f3bdb5.png"
              alt="VisionTech LED Display Rental"
              referrerPolicy="no-referrer"
              className="h-9 w-9 shrink-0 rounded-xl border border-[var(--border)] bg-white object-cover shadow-2xs"
            />
            {!isCollapsed && (
              <div className="flex flex-col leading-tight">
                <span className="font-display text-sm font-bold tracking-tight whitespace-nowrap text-[#172554]">
                  VisionTech
                </span>
                <span className="text-[11px] text-[var(--muted-foreground)] whitespace-nowrap">
                  LED Screen Rental ERP
                </span>
              </div>
            )}
          </button>
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl hover:bg-[var(--accent)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3.5" aria-label="VisionTech LED Rental ERP Modules">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              {!isCollapsed && (
                <div className="mb-1 px-2.5 text-[11px] font-semibold tracking-wide text-[var(--muted-foreground)]">
                  {group.label}
                </div>
              )}
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = isActive(item.url);
                  return (
                    <li key={item.url}>
                      <button
                        type="button"
                        onClick={() => {
                          navigate(item.url);
                          setMobileOpen(false);
                        }}
                        title={isCollapsed ? item.title : undefined}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 ${
                          isMobile ? 'py-2.5' : 'py-1.5'
                        } text-xs transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-blue-500/12 font-semibold text-[#2563EB] shadow-2xs'
                            : 'text-[#172554]/80 hover:bg-white/75 hover:text-[#172554]'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        {!isCollapsed && <span className="truncate text-left">{item.title}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="border-t border-[var(--border)] px-3 py-2.5 text-[11px] text-[var(--muted-foreground)]">
          {isMobile && user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-[#172554]">{user.name}</div>
                <div className="truncate text-[11px] text-[var(--muted-foreground)]">{user.role}</div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  logout();
                }}
                aria-label="Sign out"
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 text-xs font-semibold text-[#172554] hover:bg-[var(--accent)]"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            </div>
          ) : !isCollapsed ? (
            '22 Modules + POS, Products & Invoices'
          ) : (
            'VT'
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen w-full overflow-x-hidden text-[#172554]">
      <aside
        className={`no-print hidden shrink-0 transition-all duration-200 md:block ${
          collapsed ? 'w-[68px]' : 'w-[264px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebar(false)}</div>
      </aside>

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-[#0F172A]/35 backdrop-blur-xs" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 h-full w-[280px] max-w-[84vw]">{renderSidebar(true)}</aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print glass-surface sticky top-0 z-30 border-b">
          {/* Mobile Top Navbar: Hamburger (Left) · Logo Only (Center) · Scan QR Icon Only (Right), Zero Text */}
          <div className="flex h-14 items-center justify-between px-3 md:hidden">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#172554] hover:bg-white/75 active:scale-95 transition-transform"
            >
              <Menu className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => navigate('/')}
              aria-label="VisionTech Home"
              className="flex items-center justify-center rounded-xl p-1"
            >
              <img
                src="/assets/aistudio/image_99f3bdb5.png"
                alt="VisionTech LED Display Rental"
                referrerPolicy="no-referrer"
                className="h-10 w-auto max-w-[140px] rounded-lg object-contain"
              />
            </button>

            <button
              type="button"
              onClick={() => setScannerOpen(true)}
              aria-label="Scan QR or Barcode"
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-blue-200 bg-blue-50/90 text-[#2563EB] hover:bg-blue-100 active:scale-95 transition-transform"
            >
              <QrCode className="h-5 w-5" />
            </button>
          </div>

          {/* Desktop / Tablet Top Navbar */}
          <div className="hidden h-14 items-center justify-between gap-4 px-6 md:flex">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setCollapsed((c) => !c)}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="inline-flex rounded-lg p-2 text-[var(--muted-foreground)] hover:bg-[var(--accent)]"
              >
                {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
              </button>
              <img
                src="/assets/aistudio/image_99f3bdb5.png"
                alt="VisionTech LED Display Rental"
                referrerPolicy="no-referrer"
                className="h-8 w-8 shrink-0 rounded-lg border border-[var(--border)] bg-white object-cover"
              />
              <span className="font-display truncate text-sm font-semibold whitespace-nowrap text-[#172554]">
                {settings.company_name}
              </span>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => setScannerOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/90 px-3 py-1.5 text-xs font-semibold text-[#2563EB] hover:bg-blue-100 whitespace-nowrap"
              >
                <QrCode className="h-3.5 w-3.5" />
                Scan Code
              </button>
              <button
                type="button"
                onClick={() => navigate('/pos')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white/85 px-3 py-1.5 text-xs font-semibold text-[#172554] hover:bg-[var(--accent)] whitespace-nowrap"
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                POS
              </button>
              <button
                type="button"
                onClick={() => navigate('/printing')}
                className="hidden items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white/85 px-3 py-1.5 text-xs font-semibold text-[#172554] hover:bg-[var(--accent)] lg:inline-flex whitespace-nowrap"
              >
                <Printer className="h-3.5 w-3.5" />
                Print Hub
              </button>
              {user && (
                <div className="flex items-center gap-2 border-l border-[var(--border)] pl-2.5">
                  <div className="text-right text-xs leading-tight">
                    <div className="font-semibold text-[#172554] whitespace-nowrap">{user.name}</div>
                    <div className="text-[11px] text-[var(--muted-foreground)] whitespace-nowrap">
                      {user.role}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={logout}
                    aria-label="Sign out"
                    title="Sign out"
                    className="rounded-lg p-2 text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[#172554]"
                  >
                    <LogOut className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 overflow-x-hidden">{children}</main>

        <footer className="no-print glass-surface mt-auto border-t px-4 py-3 text-xs text-[var(--muted-foreground)] md:px-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>© {new Date().getFullYear()} Vision Tech · LED Screen Rental & Event Logistics ERP</span>
            <span>
              Powered by{' '}
              <a
                href="https://amenterprise.tech"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#2563EB] hover:underline"
              >
                AM Enterprise
              </a>
            </span>
          </div>
        </footer>
      </div>

      <CameraScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        title="Universal ERP Barcode & QR Scanner"
        onProductOrRecordFound={handleGlobalScanResult}
      />
    </div>
  );
}
