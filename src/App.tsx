/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { AuthGate } from './components/AuthGate';
import { Layout } from './components/Layout';
import { ToastContainer } from './components/ui/ToastContainer';
import { DashboardPage } from './pages/DashboardPage';
import { PosCounterPage } from './pages/PosCounterPage';
import { ReportsPage } from './pages/ReportsPage';
import { RolesSecurityPage } from './pages/RolesSecurityPage';
import {
  BomPage,
  CategoriesPage,
  ManufacturingOrdersPage,
  ProductsPage,
  QualityControlPage,
  WastagePage,
  WorkOrdersPage,
  WorkstationsPage,
} from './pages/ProductionModules';
import {
  CustomersPage,
  EmployeesPage,
  ExpensesPage,
  InvoicesPaymentsPage,
  PurchasingPage,
  QuotationsPage,
  RawMaterialsPage,
  SalesOrdersPage,
  StockMovementsPage,
  WarehousePage,
} from './pages/SupplySalesFinanceModules';

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Manufacturing Dashboard | LumenForge LED ERP',
  '/sales-orders': 'Sales Orders & Dispatch | LumenForge LED ERP',
  '/pos': 'Quick Counter B2B POS | LumenForge LED ERP',
  '/quotations': 'Quotations & Estimation | LumenForge LED ERP',
  '/products': 'LED Products & Models | LumenForge LED ERP',
  '/categories': 'Categories & Variants | LumenForge LED ERP',
  '/bom': 'Bill of Materials | LumenForge LED ERP',
  '/workstations': 'Workstations & Assembly Lines | LumenForge LED ERP',
  '/manufacturing-orders': 'Manufacturing Orders | LumenForge LED ERP',
  '/work-orders': 'Production Work Orders | LumenForge LED ERP',
  '/quality-control': 'Quality Control & 72h Aging | LumenForge LED ERP',
  '/wastage': 'Rejected Units & Wastage | LumenForge LED ERP',
  '/raw-materials': 'Raw Materials & SMD | LumenForge LED ERP',
  '/warehouse': 'Finished Goods Warehouse | LumenForge LED ERP',
  '/stock-movements': 'Stock Movements Ledger | LumenForge LED ERP',
  '/purchasing': 'Suppliers & Purchase Orders | LumenForge LED ERP',
  '/customers': 'Customers Directory | LumenForge LED ERP',
  '/invoices': 'Invoices & Payments | LumenForge LED ERP',
  '/expenses': 'Expenses & Operating Costing | LumenForge LED ERP',
  '/reports': 'Reports & Analytics | LumenForge LED ERP',
  '/employees': 'Employees & Workforce | LumenForge LED ERP',
  '/roles': 'Roles, Users & Audit Logs | LumenForge LED ERP',
};

function normalizePath(fullPath: string): string {
  const [pathname, search] = fullPath.split('?');
  const cleanPath = !pathname || pathname === '/' ? '/' : pathname.replace(/\/+$/, '') || '/';
  return search ? `${cleanPath}?${search}` : cleanPath;
}

function RouterContent() {
  const { user } = useAuth();
  const [currentLocation, setCurrentLocation] = useState<string>(() =>
    normalizePath(
      typeof window !== 'undefined'
        ? `${window.location.pathname}${window.location.search}`
        : '/'
    )
  );

  const [basePath] = currentLocation.split('?');

  useEffect(() => {
    const onPopState = () => {
      setCurrentLocation(
        normalizePath(`${window.location.pathname}${window.location.search}`)
      );
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title =
      ROUTE_TITLES[basePath] ?? 'LumenForge LED Manufacturing ERP';
  }, [basePath]);

  const navigate = useCallback(
    (targetPath: string) => {
      const clean = normalizePath(targetPath);
      if (clean === currentLocation) return;
      window.history.pushState({}, '', clean);
      setCurrentLocation(clean);
      window.scrollTo(0, 0);
    },
    [currentLocation]
  );

  if (!user) {
    return <AuthGate />;
  }

  const renderPage = () => {
    switch (basePath) {
      case '/':
        return <DashboardPage navigate={navigate} />;
      case '/sales-orders':
        return <SalesOrdersPage />;
      case '/pos':
        return <PosCounterPage />;
      case '/quotations':
        return <QuotationsPage />;
      case '/products':
        return <ProductsPage />;
      case '/categories':
        return <CategoriesPage />;
      case '/bom':
        return <BomPage />;
      case '/workstations':
        return <WorkstationsPage />;
      case '/manufacturing-orders':
        return <ManufacturingOrdersPage />;
      case '/work-orders':
        return <WorkOrdersPage />;
      case '/quality-control':
        return <QualityControlPage />;
      case '/wastage':
        return <WastagePage />;
      case '/raw-materials':
        return <RawMaterialsPage />;
      case '/warehouse':
        return <WarehousePage />;
      case '/stock-movements':
        return <StockMovementsPage />;
      case '/purchasing':
        return <PurchasingPage />;
      case '/customers':
        return <CustomersPage />;
      case '/invoices':
        return <InvoicesPaymentsPage />;
      case '/expenses':
        return <ExpensesPage />;
      case '/reports':
        return <ReportsPage />;
      case '/employees':
        return <EmployeesPage />;
      case '/roles':
        return <RolesSecurityPage />;
      default:
        return <DashboardPage navigate={navigate} />;
    }
  };

  return (
    <Layout currentPath={currentLocation} navigate={navigate}>
      {renderPage()}
    </Layout>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <RouterContent />
      <ToastContainer />
    </AuthProvider>
  );
}
