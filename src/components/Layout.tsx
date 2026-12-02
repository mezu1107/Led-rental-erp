import React, { useState } from 'react';
import {
  Activity,
  BarChart3,
  Boxes,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Cpu,
  CreditCard,
  Database,
  Factory,
  FileSpreadsheet,
  FileText,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Moon,
  PackageCheck,
  PanelLeftClose,
  PanelLeftOpen,
  Receipt,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sun,
  Trash2,
  Truck,
  Users,
  Warehouse,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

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
    label: 'Operations & Executive',
    items: [
      { title: 'Manufacturing Dashboard', url: '/', icon: LayoutDashboard },
      { title: 'Sales Orders & Dispatch', url: '/sales-orders', icon: ShoppingBag },
      { title: 'Quick Counter B2B POS', url: '/pos', icon: ShoppingCart },
      { title: 'Quotations & Estimation', url: '/quotations', icon: FileText },
    ],
  },
  {
    label: 'Product & Engineering',
    items: [
      { title: 'LED Products & Models', url: '/products', icon: Monitor },
      { title: 'Categories & Variants', url: '/categories', icon: Layers },
      { title: 'Bill of Materials (BOM)', url: '/bom', icon: Cpu },
      { title: 'Workstations & Lines', url: '/workstations', icon: Factory },
    ],
  },
  {
    label: 'Production & Quality',
    items: [
      { title: 'Manufacturing Orders', url: '/manufacturing-orders', icon: Activity },
      { title: 'Production Work Orders', url: '/work-orders', icon: ClipboardCheck },
      { title: 'Quality Control & Test', url: '/quality-control', icon: CheckCircle2 },
      { title: 'Rejected Units & Wastage', url: '/wastage', icon: Trash2 },
    ],
  },
  {
    label: 'Inventory & Supply Chain',
    items: [
      { title: 'Raw Materials & SMD', url: '/raw-materials', icon: Boxes },
      { title: 'Finished Goods Warehouse', url: '/warehouse', icon: Warehouse },
      { title: 'Stock Movements Ledger', url: '/stock-movements', icon: Database },
      { title: 'Suppliers & Purchase Orders', url: '/purchasing', icon: Truck },
    ],
  },
  {
    label: 'CRM & Finance',
    items: [
      { title: 'Customers Directory', url: '/customers', icon: Building2 },
      { title: 'Invoices & Payments', url: '/invoices', icon: Receipt },
      { title: 'Expenses & Costing', url: '/expenses', icon: CreditCard },
      { title: 'Reports & Analytics', url: '/reports', icon: BarChart3 },
    ],
  },
  {
    label: 'HR & Governance',
    items: [
      { title: 'Employees & Workforce', url: '/employees', icon: Users },
      { title: 'Roles, Users & Audit', url: '/roles', icon: ShieldCheck },
    ],
  },
];

interface LayoutProps {
  currentPath: string;
  navigate: (path: string) => void;
  children: React.ReactNode;
}

export function Layout({ currentPath, navigate, children }: LayoutProps) {
  const { user, theme, toggleTheme, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const basePath = currentPath.split('?')[0];

  const isActive = (url: string) => {
    if (url === '/') return basePath === '/';
    return basePath === url;
  };

  const renderSidebar = (isMobile: boolean) => {
    const isCollapsed = collapsed && !isMobile;
    return (
      <div className="flex h-full flex-col bg-[var(--sidebar)] text-[var(--sidebar-foreground)]">
        <div className="flex h-14 items-center justify-between border-b border-[var(--sidebar-border)] px-3">
          <button
            type="button"
            onClick={() => {
              navigate('/');
              setMobileOpen(false);
            }}
            className="flex items-center gap-2.5 rounded-md p-1 text-left"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)]">
              <PackageCheck className="h-4 w-4" />
            </div>
            {!isCollapsed && (
              <div className="flex flex-col leading-tight">
                <span className="font-display text-sm font-semibold tracking-tight whitespace-nowrap">
                  LumenForge
                </span>
                <span className="text-[11px] text-[var(--muted-foreground)] whitespace-nowrap">
                  LED Manufacturing ERP
                </span>
              </div>
            )}
          </button>
          {isMobile && (
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="rounded-md p-1.5 hover:bg-[var(--sidebar-accent)]"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto px-2.5 py-3.5" aria-label="22 ERP Modules">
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
                        className={`flex w-full items-center gap-2.5 rounded-md px-2.5 py-1.5 text-xs transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[var(--primary)]/12 font-semibold text-[var(--primary)]'
                            : 'text-[var(--sidebar-foreground)]/85 hover:bg-[var(--sidebar-accent)]'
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

        <div className="border-t border-[var(--sidebar-border)] px-3 py-2.5 text-[11px] text-[var(--muted-foreground)]">
          {!isCollapsed ? '22 Modules · Production & Supply Chain' : 'LF'}
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen w-full bg-[var(--background)] text-[var(--foreground)]">
      <aside
        className={`no-print hidden shrink-0 border-r border-[var(--sidebar-border)] transition-all duration-200 md:block ${
          collapsed ? 'w-[68px]' : 'w-[262px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebar(false)}</div>
      </aside>

      {mobileOpen && (
        <div className="no-print fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/50" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 h-full w-[272px] border-r border-[var(--sidebar-border)]">
            {renderSidebar(true)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print glass-surface sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b px-4 md:px-6">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="rounded-md p-2 text-[var(--muted-foreground)] hover:bg-[var(--accent)] md:hidden"
            >
              <Menu className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              className="hidden rounded-md p-2 text-[var(--muted-foreground)] hover:bg-[var(--accent)] md:inline-flex"
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
            </button>
            <span className="font-display text-sm font-semibold whitespace-nowrap">
              LumenForge LED Manufacturing ERP
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => navigate('/reports')}
              className="hidden items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--card)] px-2.5 py-1.5 text-xs font-medium hover:bg-[var(--accent)] sm:inline-flex whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Analytics
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="rounded-md p-2 text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {user && (
              <div className="flex items-center gap-2 border-l border-[var(--border)] pl-2.5">
                <div className="hidden text-right text-xs leading-tight sm:block">
                  <div className="font-medium whitespace-nowrap">{user.name}</div>
                  <div className="text-[11px] text-[var(--muted-foreground)] whitespace-nowrap">
                    {user.role}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={logout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="rounded-md p-2 text-[var(--muted-foreground)] hover:bg-[var(--accent)] hover:text-[var(--foreground)]"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        </header>

        <main className="flex-1">{children}</main>
      </div>
    </div>
  );
}
