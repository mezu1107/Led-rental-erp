import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthGate } from './components/AuthGate';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { PosPage } from './pages/PosPage';
import { ProductsPage } from './pages/ProductsPage';
import { BookingsPage } from './pages/BookingsPage';
import { InvoicesPage, QuotationsPage } from './pages/DocumentsPages';
import {
  ClientsPage,
  EventExpensesPage,
  MonthlyExpensesPage,
  PaymentsPage,
  PaymentVouchersPage,
} from './pages/FinanceModulesPages';
import {
  InventoryPage,
  SalariesPage,
  SalesLeadsPage,
  StaffPage,
  TripsVehiclesPage,
  VehicleMaintenancePage,
} from './pages/FleetHrLeadsInventoryPages';
import {
  BackupRestorePage,
  CloudSystemPage,
  ExcelBackupPage,
  PrintingHubPage,
  ReportsPage,
  SettingsPage,
  UpdatesSystemPage,
  UsersRolesPage,
} from './pages/SystemAdminPages';

function ToastStack() {
  const { toasts, dismissToast } = useAuth();
  if (toasts.length === 0) return null;

  return (
    <div className="no-print fixed right-4 bottom-4 z-50 flex max-w-sm flex-col gap-2">
      {toasts.map((t) => (
        <div
          key={t.id}
          className="glass-card flex items-start gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs text-[#172554]"
        >
          {t.tone === 'success' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />}
          {t.tone === 'error' && <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />}
          {t.tone === 'info' && <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" />}
          <span className="flex-1 font-medium">{t.title}</span>
          <button
            type="button"
            onClick={() => dismissToast(t.id)}
            aria-label="Dismiss notification"
            className="rounded-lg p-0.5 text-[var(--muted-foreground)] hover:text-[#172554]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

function ErpRouter() {
  const { user } = useAuth();
  const [path, setPath] = useState<string>(() => window.location.pathname + window.location.search || '/');

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname + window.location.search || '/');
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((next: string) => {
    const target = next.startsWith('/') ? next : `/${next}`;
    window.history.pushState({}, '', target);
    setPath(target);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  if (!user) {
    return (
      <>
        <AuthGate />
        <ToastStack />
      </>
    );
  }

  const basePath = path.split('?')[0];

  const renderPage = () => {
    switch (basePath) {
      case '/':
        return <DashboardPage navigate={navigate} />;
      case '/pos':
        return <PosPage />;
      case '/products':
        return <ProductsPage />;
      case '/bookings':
        return <BookingsPage />;
      case '/clients':
        return <ClientsPage />;
      case '/payments':
        return <PaymentsPage />;
      case '/vouchers':
        return <PaymentVouchersPage />;
      case '/event-expenses':
        return <EventExpensesPage />;
      case '/monthly-expenses':
        return <MonthlyExpensesPage />;
      case '/trips':
        return <TripsVehiclesPage />;
      case '/vehicle-maintenance':
        return <VehicleMaintenancePage />;
      case '/staff':
        return <StaffPage />;
      case '/salaries':
        return <SalariesPage />;
      case '/leads':
        return <SalesLeadsPage />;
      case '/quotations':
        return <QuotationsPage />;
      case '/invoices':
        return <InvoicesPage />;
      case '/inventory':
        return <InventoryPage />;
      case '/reports':
        return <ReportsPage />;
      case '/excel-backup':
        return <ExcelBackupPage />;
      case '/backup-restore':
        return <BackupRestorePage />;
      case '/users-roles':
        return <UsersRolesPage />;
      case '/settings':
        return <SettingsPage />;
      case '/updates':
        return <UpdatesSystemPage />;
      case '/printing':
        return <PrintingHubPage />;
      case '/cloud-system':
        return <CloudSystemPage />;
      default:
        return <DashboardPage navigate={navigate} />;
    }
  };

  return (
    <>
      <Layout currentPath={path} navigate={navigate}>
        {renderPage()}
      </Layout>
      <ToastStack />
    </>
  );
}

export function App() {
  return (
    <AuthProvider>
      <ErpRouter />
    </AuthProvider>
  );
}

export default App;
