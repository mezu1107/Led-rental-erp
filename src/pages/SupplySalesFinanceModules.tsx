import React, { useCallback, useEffect, useState } from 'react';
import { ArrowUpDown, CreditCard } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatCompactCurrency, formatCurrency } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { ErpCrudModule } from '../components/ErpCrudModule';
import { StatusTag } from '../components/ui/StatusTag';
import { Modal } from '../components/ui/Modal';

export function RawMaterialsPage() {
  return (
    <ErpCrudModule
      title="Raw Materials & SMD Components"
      subtitle="Manage SMD2121 LEDs, PWM driver ICs, NovaStar receiving cards, SMPS units, and die-cast frames"
      endpoint="/raw-materials"
      moduleKey="raw_materials"
      entityLabel="Raw Material"
      searchKeys={['sku', 'name', 'category', 'warehouse_bin']}
      filterKey="status"
      filterOptions={['In Stock', 'Low Stock']}
      kpis={[
        { label: 'Component SKUs', compute: (r) => String(r.length) },
        { label: 'Low Stock Items', compute: (r) => String(r.filter((x) => Number(x.qty_on_hand) <= Number(x.reorder_level)).length) },
        {
          label: 'Raw Stock Value',
          compute: (r) =>
            formatCompactCurrency(r.reduce((s, x) => s + Number(x.qty_on_hand || 0) * Number(x.unit_cost || 0), 0)),
        },
        { label: 'Total Units On Hand', compute: (r) => String(r.reduce((s, x) => s + Number(x.qty_on_hand || 0), 0)) },
      ]}
      columns={[
        { key: 'sku', label: 'SKU', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.sku)}</span> },
        { key: 'name', label: 'Material Name' },
        { key: 'category', label: 'Category' },
        { key: 'warehouse_bin', label: 'Bin' },
        { key: 'qty_on_hand', label: 'On Hand', align: 'right', render: (r) => `${Number(r.qty_on_hand)} ${String(r.unit)}` },
        { key: 'reorder_level', label: 'Min Level', align: 'right' },
        { key: 'unit_cost', label: 'Unit Cost', align: 'right', render: (r) => formatCurrency(Number(r.unit_cost)) },
        {
          key: 'status',
          label: 'Status',
          render: (r) => <StatusTag tone={r.status === 'In Stock' ? 'success' : 'warning'}>{String(r.status)}</StatusTag>,
        },
      ]}
      fields={[
        { key: 'sku', label: 'SKU', type: 'text', required: true },
        { key: 'name', label: 'Component Name', type: 'text', required: true },
        { key: 'category', label: 'Category', type: 'text', defaultValue: 'LED Diodes' },
        { key: 'unit', label: 'Unit of Measure', type: 'text', defaultValue: 'pcs' },
        { key: 'qty_on_hand', label: 'Qty On Hand', type: 'number', required: true, defaultValue: 100 },
        { key: 'reorder_level', label: 'Reorder Threshold', type: 'number', required: true, defaultValue: 25 },
        { key: 'unit_cost', label: 'Unit Cost (PKR)', type: 'number', required: true, defaultValue: 500 },
        { key: 'warehouse_bin', label: 'Warehouse Bin', type: 'text', defaultValue: 'BIN-A01' },
        {
          key: 'supplier_id',
          label: 'Preferred Supplier',
          type: 'select',
          optionsEndpoint: '/suppliers',
          optionLabelKey: 'name',
          optionValueKey: 'id',
        },
      ]}
    />
  );
}

export function WarehousePage() {
  const { notify, hasPermission } = useAuth();
  const canAdjust = hasPermission('warehouse');
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [products, setProducts] = useState<Array<{ id: string; name: string }>>([]);
  const [materials, setMaterials] = useState<Array<{ id: string; name: string }>>([]);
  const [itemType, setItemType] = useState<'Finished Good' | 'Raw Material'>('Finished Good');
  const [itemId, setItemId] = useState('');
  const [adjType, setAdjType] = useState<'IN' | 'OUT'>('IN');
  const [qty, setQty] = useState(5);
  const [notes, setNotes] = useState('');
  const [reloadFn, setReloadFn] = useState<(() => Promise<void>) | null>(null);

  useEffect(() => {
    Promise.all([
      apiRequest<Array<{ id: string; name: string }>>('/products'),
      apiRequest<Array<{ id: string; name: string }>>('/raw-materials'),
    ])
      .then(([p, m]) => {
        setProducts(p);
        setMaterials(m);
        if (p[0]) setItemId(p[0].id);
      })
      .catch(() => {});
  }, []);

  const handleAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/warehouse/adjust', {
        method: 'POST',
        body: JSON.stringify({ item_type: itemType, item_id: itemId, adjustment_type: adjType, qty, notes }),
      });
      notify(`Warehouse stock ${adjType === 'IN' ? 'increased' : 'decreased'} by ${qty}`);
      setAdjustOpen(false);
      if (reloadFn) await reloadFn();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Stock adjustment failed', 'error');
    }
  };

  return (
    <>
      <ErpCrudModule
        title="Finished Goods Warehouse"
        subtitle="Calibrated LED display stock available for B2B dispatch and factory counter checkout"
        endpoint="/warehouse"
        moduleKey="warehouse"
        entityLabel="Cabinet Stock"
        allowCreate={false}
        allowEdit={false}
        allowDelete={false}
        searchKeys={['sku', 'name', 'pitch', 'category_name']}
        filterKey="status"
        filterOptions={['Active', 'Low Stock']}
        extraHeaderAction={(reload) =>
          canAdjust ? (
            <button
              type="button"
              onClick={() => {
                setReloadFn(() => reload);
                setAdjustOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-[var(--primary-foreground)] hover:opacity-90"
            >
              <ArrowUpDown className="h-4 w-4" />
              Adjust Stock
            </button>
          ) : null
        }
        columns={[
          { key: 'sku', label: 'SKU', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.sku)}</span> },
          { key: 'name', label: 'LED Display Model' },
          { key: 'pitch', label: 'Pitch' },
          { key: 'finished_stock', label: 'On Hand', align: 'right' },
          { key: 'produced_total', label: 'QC Produced', align: 'right' },
          { key: 'dispatched_total', label: 'Dispatched', align: 'right' },
          {
            key: 'status',
            label: 'Stock Health',
            render: (r) => <StatusTag tone={r.status === 'Active' ? 'success' : 'warning'}>{String(r.status)}</StatusTag>,
          },
        ]}
        fields={[]}
      />

      <Modal open={adjustOpen} onClose={() => setAdjustOpen(false)} title="Manual Warehouse Stock Adjustment">
        <form onSubmit={handleAdjust} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Inventory Scope</label>
              <select
                value={itemType}
                onChange={(e) => {
                  const next = e.target.value as 'Finished Good' | 'Raw Material';
                  setItemType(next);
                  setItemId(next === 'Finished Good' ? products[0]?.id || '' : materials[0]?.id || '');
                }}
                className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm"
              >
                <option value="Finished Good">Finished Good</option>
                <option value="Raw Material">Raw Material</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Direction</label>
              <select
                value={adjType}
                onChange={(e) => setAdjType(e.target.value as 'IN' | 'OUT')}
                className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm"
              >
                <option value="IN">Stock IN (+)</option>
                <option value="OUT">Stock OUT (-)</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Select Item</label>
            <select
              value={itemId}
              onChange={(e) => setItemId(e.target.value)}
              className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm"
            >
              {(itemType === 'Finished Good' ? products : materials).map((it) => (
                <option key={it.id} value={it.id}>{it.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Quantity</label>
            <input
              type="number"
              min={1}
              value={qty}
              onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))}
              className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm tabular-nums"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium">Reason / Audit Note</label>
            <input
              type="text"
              required
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Physical cycle count reconciliation"
              className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border)]">
            <button type="button" onClick={() => setAdjustOpen(false)} className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-medium">Cancel</button>
            <button type="submit" className="rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-[var(--primary-foreground)]">Apply Adjustment</button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export function StockMovementsPage() {
  return (
    <ErpCrudModule
      title="Stock Movements Ledger"
      subtitle="Immutable audit trail of GRNs, BOM consumption, QC releases, POS & Sales dispatches"
      endpoint="/stock-movements"
      moduleKey="stock_movements"
      entityLabel="Movement"
      allowCreate={false}
      allowEdit={false}
      searchKeys={['ref_code', 'item_name', 'actor', 'notes']}
      filterKey="movement_type"
      filterOptions={['PRODUCTION_IN', 'CONSUMPTION', 'PURCHASE_IN', 'SALES_OUT', 'POS_OUT', 'ADJUSTMENT_IN', 'ADJUSTMENT_OUT']}
      columns={[
        { key: 'movement_date', label: 'Date' },
        { key: 'ref_code', label: 'Ref #', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.ref_code)}</span> },
        { key: 'item_name', label: 'Item' },
        { key: 'item_type', label: 'Scope' },
        {
          key: 'movement_type',
          label: 'Type',
          render: (r) => {
            const t = String(r.movement_type);
            return <StatusTag tone={t.endsWith('_IN') ? 'success' : 'primary'}>{t}</StatusTag>;
          },
        },
        { key: 'qty', label: 'Qty', align: 'right' },
        { key: 'balance_after', label: 'Balance', align: 'right' },
        { key: 'actor', label: 'Actor' },
      ]}
      fields={[]}
    />
  );
}

export function PurchasingPage() {
  const { notify } = useAuth();
  const [tab, setTab] = useState<'po' | 'suppliers'>('po');

  return (
    <div>
      <div className="border-b border-[var(--border)] bg-[var(--card)] px-4 pt-3 md:px-6">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('po')}
            className={`border-b-2 px-3 py-2 text-xs font-medium ${tab === 'po' ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-transparent text-[var(--muted-foreground)]'}`}
          >
            Purchase Orders & GRN Receiving
          </button>
          <button
            type="button"
            onClick={() => setTab('suppliers')}
            className={`border-b-2 px-3 py-2 text-xs font-medium ${tab === 'suppliers' ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-transparent text-[var(--muted-foreground)]'}`}
          >
            Suppliers Directory
          </button>
        </div>
      </div>

      {tab === 'po' ? (
        <ErpCrudModule
          title="Purchase Orders (Procurement & GRN)"
          subtitle="Procure SMD diodes, ICs, NovaStar cards & aluminum cabinets; receiving GRN increments raw stock"
          endpoint="/purchase-orders"
          moduleKey="purchase_orders"
          entityLabel="Purchase Order"
          allowEdit={false}
          searchKeys={['po_number', 'supplier_name', 'raw_material_name']}
          filterKey="status"
          filterOptions={['Ordered', 'Received']}
          rowActions={[
            {
              label: 'Receive GRN',
              visible: (r) => r.status !== 'Received',
              onClick: async (row, reload) => {
                await apiRequest(`/purchase-orders/${row.id}/receive`, { method: 'POST' });
                notify(`GRN received for ${String(row.po_number)}: Raw material stock updated`);
                await reload();
              },
            },
          ]}
          columns={[
            { key: 'po_number', label: 'PO #', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.po_number)}</span> },
            { key: 'supplier_name', label: 'Supplier' },
            { key: 'raw_material_name', label: 'Material' },
            { key: 'qty', label: 'Qty', align: 'right' },
            { key: 'total_amount', label: 'Total', align: 'right', render: (r) => formatCurrency(Number(r.total_amount)) },
            { key: 'expected_date', label: 'Expected' },
            {
              key: 'status',
              label: 'Status',
              render: (r) => <StatusTag tone={r.status === 'Received' ? 'success' : 'warning'}>{String(r.status)}</StatusTag>,
            },
          ]}
          fields={[
            { key: 'supplier_id', label: 'Supplier', type: 'select', required: true, optionsEndpoint: '/suppliers', optionLabelKey: 'name', optionValueKey: 'id' },
            { key: 'raw_material_id', label: 'Raw Material', type: 'select', required: true, optionsEndpoint: '/raw-materials', optionLabelKey: 'name', optionValueKey: 'id' },
            { key: 'qty', label: 'Order Qty', type: 'number', required: true, defaultValue: 50 },
            { key: 'expected_date', label: 'Expected Delivery', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
          ]}
        />
      ) : (
        <ErpCrudModule
          title="Electronics & Hardware Suppliers"
          subtitle="Manage LED diode vendors, IC distributors, PCB houses & cabinet fabricators"
          endpoint="/suppliers"
          moduleKey="suppliers"
          entityLabel="Supplier"
          searchKeys={['name', 'contact_person', 'category', 'email']}
          filterKey="status"
          filterOptions={['Active', 'On Hold']}
          columns={[
            { key: 'name', label: 'Supplier Name' },
            { key: 'category', label: 'Specialty' },
            { key: 'contact_person', label: 'Contact' },
            { key: 'phone', label: 'Phone' },
            { key: 'rating', label: 'Rating', align: 'right' },
            { key: 'payable_balance', label: 'Payable', align: 'right', render: (r) => formatCurrency(Number(r.payable_balance)) },
            { key: 'status', label: 'Status', render: (r) => <StatusTag tone="success">{String(r.status)}</StatusTag> },
          ]}
          fields={[
            { key: 'name', label: 'Vendor Name', type: 'text', required: true },
            { key: 'category', label: 'Component Specialty', type: 'text', defaultValue: 'SMD LEDs & ICs' },
            { key: 'contact_person', label: 'Contact Person', type: 'text', required: true },
            { key: 'phone', label: 'Phone', type: 'text', required: true },
            { key: 'email', label: 'Email', type: 'text', required: true },
            { key: 'rating', label: 'Vendor Rating (1–5)', type: 'number', defaultValue: 4.8 },
          ]}
        />
      )}
    </div>
  );
}

export function CustomersPage() {
  return (
    <ErpCrudModule
      title="B2B Customers & Integrators Directory"
      subtitle="Corporate clients, stadium operators, DOOH media networks, and rental houses"
      endpoint="/customers"
      moduleKey="customers"
      entityLabel="Customer"
      searchKeys={['name', 'company_type', 'city', 'contact_person']}
      filterKey="status"
      filterOptions={['Active', 'Credit Hold']}
      columns={[
        { key: 'name', label: 'Company Name' },
        { key: 'company_type', label: 'Segment' },
        { key: 'city', label: 'City' },
        { key: 'contact_person', label: 'Primary Contact' },
        { key: 'credit_limit', label: 'Credit Limit', align: 'right', render: (r) => formatCurrency(Number(r.credit_limit)) },
        { key: 'outstanding_balance', label: 'Receivable', align: 'right', render: (r) => formatCurrency(Number(r.outstanding_balance)) },
        { key: 'status', label: 'Status', render: (r) => <StatusTag tone="success">{String(r.status)}</StatusTag> },
      ]}
      fields={[
        { key: 'name', label: 'Company Name', type: 'text', required: true },
        { key: 'company_type', label: 'Client Segment', type: 'text', defaultValue: 'DOOH Media Network' },
        { key: 'contact_person', label: 'Contact Person', type: 'text', required: true },
        { key: 'phone', label: 'Phone', type: 'text', required: true },
        { key: 'email', label: 'Email', type: 'text', required: true },
        { key: 'city', label: 'City', type: 'text', defaultValue: 'Lahore' },
        { key: 'credit_limit', label: 'Credit Limit (PKR)', type: 'number', defaultValue: 3000000 },
      ]}
    />
  );
}

export function QuotationsPage() {
  const { notify } = useAuth();
  return (
    <ErpCrudModule
      title="Quotations & Turnkey Estimation"
      subtitle="Build LED wall proposals with controller & installation costing; convert to Sales Orders & auto-plan MOs"
      endpoint="/quotations"
      moduleKey="quotations"
      entityLabel="Quotation"
      allowEdit={false}
      searchKeys={['quote_number', 'customer_name', 'product_name']}
      filterKey="status"
      filterOptions={['Sent', 'Approved', 'Converted']}
      rowActions={[
        {
          label: 'Convert to Sales Order',
          visible: (r) => r.status !== 'Converted',
          onClick: async (row, reload) => {
            await apiRequest(`/quotations/${row.id}/convert`, { method: 'POST' });
            notify(`Converted ${String(row.quote_number)} into a Sales Order (and auto-planned MO if needed)`);
            await reload();
          },
        },
      ]}
      columns={[
        { key: 'quote_number', label: 'Quote #', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.quote_number)}</span> },
        { key: 'customer_name', label: 'Customer' },
        { key: 'product_name', label: 'LED Model' },
        { key: 'qty', label: 'Cabinets', align: 'right' },
        { key: 'sq_ft', label: 'Sq.Ft', align: 'right' },
        { key: 'total_amount', label: 'Proposal Total', align: 'right', render: (r) => formatCurrency(Number(r.total_amount)) },
        { key: 'valid_until', label: 'Valid Until' },
        {
          key: 'status',
          label: 'Status',
          render: (r) => <StatusTag tone={r.status === 'Converted' ? 'success' : 'primary'}>{String(r.status)}</StatusTag>,
        },
      ]}
      fields={[
        { key: 'customer_id', label: 'Customer', type: 'select', required: true, optionsEndpoint: '/customers', optionLabelKey: 'name', optionValueKey: 'id' },
        { key: 'product_id', label: 'LED Product Model', type: 'select', required: true, optionsEndpoint: '/products', optionLabelKey: 'name', optionValueKey: 'id' },
        { key: 'qty', label: 'Cabinets Qty', type: 'number', required: true, defaultValue: 16 },
        { key: 'sq_ft', label: 'Total Screen Area (Sq.Ft)', type: 'number', defaultValue: 86 },
        { key: 'controller_fee', label: 'Processor & Sending Box (PKR)', type: 'number', defaultValue: 125000 },
        { key: 'installation_fee', label: 'Rigging & Commissioning (PKR)', type: 'number', defaultValue: 80000 },
        { key: 'discount', label: 'Discount (PKR)', type: 'number', defaultValue: 0 },
        { key: 'valid_until', label: 'Valid Until', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
      ]}
    />
  );
}

export function SalesOrdersPage() {
  const { notify } = useAuth();
  return (
    <ErpCrudModule
      title="Sales Orders & Dispatch"
      subtitle="Fulfill B2B LED orders; dispatching deducts Finished Warehouse stock and auto-generates an Invoice"
      endpoint="/sales-orders"
      moduleKey="sales_orders"
      entityLabel="Sales Order"
      searchKeys={['so_number', 'customer_name', 'product_name']}
      filterKey="status"
      filterOptions={['Confirmed', 'In Production', 'Dispatched', 'Delivered']}
      rowActions={[
        {
          label: 'Dispatch & Invoice',
          visible: (r) => r.status !== 'Dispatched' && r.status !== 'Delivered',
          onClick: async (row, reload) => {
            await apiRequest(`/sales-orders/${row.id}/dispatch`, { method: 'POST' });
            notify(`Dispatched ${String(row.so_number)}: Finished stock deducted & customer invoice generated`);
            await reload();
          },
        },
      ]}
      columns={[
        { key: 'so_number', label: 'SO #', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.so_number)}</span> },
        { key: 'customer_name', label: 'Customer' },
        { key: 'product_name', label: 'LED Model' },
        { key: 'qty', label: 'Qty', align: 'right' },
        { key: 'total_amount', label: 'Total', align: 'right', render: (r) => formatCurrency(Number(r.total_amount)) },
        { key: 'delivery_date', label: 'Delivery Date' },
        {
          key: 'status',
          label: 'Status',
          render: (r) => (
            <StatusTag tone={r.status === 'Dispatched' || r.status === 'Delivered' ? 'success' : r.status === 'In Production' ? 'warning' : 'primary'}>
              {String(r.status)}
            </StatusTag>
          ),
        },
      ]}
      fields={[
        { key: 'customer_id', label: 'Customer', type: 'select', required: true, optionsEndpoint: '/customers', optionLabelKey: 'name', optionValueKey: 'id' },
        { key: 'product_id', label: 'LED Product', type: 'select', required: true, optionsEndpoint: '/products', optionLabelKey: 'name', optionValueKey: 'id' },
        { key: 'qty', label: 'Quantity (Cabinets)', type: 'number', required: true, defaultValue: 10 },
        { key: 'delivery_date', label: 'Target Delivery Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
        {
          key: 'status',
          label: 'Order Status',
          type: 'select',
          defaultValue: 'Confirmed',
          options: [
            { label: 'Confirmed', value: 'Confirmed' },
            { label: 'In Production', value: 'In Production' },
          ],
        },
        { key: 'notes', label: 'Shipping & Packing Notes', type: 'text', colSpan2: true },
      ]}
    />
  );
}

export function InvoicesPaymentsPage() {
  const { notify } = useAuth();
  const [tab, setTab] = useState<'invoices' | 'payments'>('invoices');
  const [payTarget, setPayTarget] = useState<Record<string, unknown> | null>(null);
  const [payAmount, setPayAmount] = useState(0);
  const [payMethod, setPayMethod] = useState('Bank Transfer');
  const [payRef, setPayRef] = useState('IBFT-9921');
  const [reloadInvoices, setReloadInvoices] = useState<(() => Promise<void>) | null>(null);

  const submitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payTarget) return;
    try {
      await apiRequest(`/invoices/${String(payTarget.id)}/payments`, {
        method: 'POST',
        body: JSON.stringify({ amount: payAmount, method: payMethod, reference_no: payRef }),
      });
      notify(`Payment of ${formatCurrency(payAmount)} recorded on ${String(payTarget.invoice_number)}`);
      setPayTarget(null);
      if (reloadInvoices) await reloadInvoices();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Payment recording failed', 'error');
    }
  };

  return (
    <div>
      <div className="border-b border-[var(--border)] bg-[var(--card)] px-4 pt-3 md:px-6">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('invoices')}
            className={`border-b-2 px-3 py-2 text-xs font-medium ${tab === 'invoices' ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-transparent text-[var(--muted-foreground)]'}`}
          >
            Customer Invoices
          </button>
          <button
            type="button"
            onClick={() => setTab('payments')}
            className={`border-b-2 px-3 py-2 text-xs font-medium ${tab === 'payments' ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-transparent text-[var(--muted-foreground)]'}`}
          >
            Payments Ledger
          </button>
        </div>
      </div>

      {tab === 'invoices' ? (
        <ErpCrudModule
          title="Customer Invoices & Receivables"
          subtitle="Track issued GST invoices, outstanding balances & record partial or full customer settlements"
          endpoint="/invoices"
          moduleKey="invoices"
          entityLabel="Invoice"
          allowEdit={false}
          searchKeys={['invoice_number', 'customer_name']}
          filterKey="status"
          filterOptions={['Unpaid', 'Partial', 'Paid']}
          rowActions={[
            {
              label: 'Record Payment',
              visible: (r) => r.status !== 'Paid',
              onClick: (row, reload) => {
                const due = Math.max(0, Number(row.total_amount) - Number(row.paid_amount));
                setPayTarget(row);
                setPayAmount(due);
                setReloadInvoices(() => reload);
              },
            },
          ]}
          columns={[
            { key: 'invoice_number', label: 'Invoice #', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.invoice_number)}</span> },
            { key: 'customer_name', label: 'Customer' },
            { key: 'issue_date', label: 'Issued' },
            { key: 'total_amount', label: 'Total', align: 'right', render: (r) => formatCurrency(Number(r.total_amount)) },
            { key: 'paid_amount', label: 'Paid', align: 'right', render: (r) => formatCurrency(Number(r.paid_amount)) },
            {
              key: 'status',
              label: 'Status',
              render: (r) => <StatusTag tone={r.status === 'Paid' ? 'success' : r.status === 'Partial' ? 'warning' : 'danger'}>{String(r.status)}</StatusTag>,
            },
          ]}
          fields={[
            { key: 'customer_id', label: 'Customer', type: 'select', required: true, optionsEndpoint: '/customers', optionLabelKey: 'name', optionValueKey: 'id' },
            { key: 'total_amount', label: 'Invoice Amount (PKR)', type: 'number', required: true },
            { key: 'paid_amount', label: 'Advance Paid (PKR)', type: 'number', defaultValue: 0 },
            { key: 'due_date', label: 'Due Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
          ]}
        />
      ) : (
        <ErpCrudModule
          title="Payments Received Ledger"
          subtitle="Settled wire transfers, cheques & cash receipts linked to customer invoices"
          endpoint="/payments"
          moduleKey="invoices"
          entityLabel="Payment"
          allowCreate={false}
          allowEdit={false}
          allowDelete={false}
          searchKeys={['payment_number', 'customer_name', 'reference_no']}
          columns={[
            { key: 'payment_number', label: 'Receipt #', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.payment_number)}</span> },
            { key: 'customer_name', label: 'Customer' },
            { key: 'method', label: 'Method' },
            { key: 'reference_no', label: 'Reference #' },
            { key: 'paid_at', label: 'Date' },
            { key: 'amount', label: 'Amount', align: 'right', render: (r) => formatCurrency(Number(r.amount)) },
          ]}
          fields={[]}
        />
      )}

      <Modal
        open={!!payTarget}
        onClose={() => setPayTarget(null)}
        title={`Record Payment · ${String(payTarget?.invoice_number || '')}`}
      >
        <form onSubmit={submitPayment} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-medium">Payment Amount (PKR)</label>
            <input
              type="number"
              min={1}
              value={payAmount}
              onChange={(e) => setPayAmount(Math.max(1, Number(e.target.value) || 0))}
              className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm tabular-nums"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Method</label>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value)}
                className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm"
              >
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="Company Cheque">Company Cheque</option>
                <option value="Cash">Cash</option>
                <option value="LC / Wire">LC / Wire</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Reference #</label>
              <input
                type="text"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-3 border-t border-[var(--border)]">
            <button type="button" onClick={() => setPayTarget(null)} className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-medium">Cancel</button>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-[var(--primary-foreground)]">
              <CreditCard className="h-4 w-4" /> Post Payment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function ExpensesPage() {
  return (
    <ErpCrudModule
      title="Factory Expenses & Operating Costing"
      subtitle="Track SMT maintenance, factory power utilities, cleanroom HVAC, logistics & overheads"
      endpoint="/expenses"
      moduleKey="expenses"
      entityLabel="Expense"
      searchKeys={['expense_number', 'category', 'description', 'vendor_or_payee']}
      filterKey="payment_status"
      filterOptions={['Paid', 'Pending']}
      columns={[
        { key: 'expense_number', label: 'Expense #', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.expense_number)}</span> },
        { key: 'category', label: 'Category' },
        { key: 'description', label: 'Description' },
        { key: 'vendor_or_payee', label: 'Payee' },
        { key: 'expense_date', label: 'Date' },
        { key: 'amount', label: 'Amount', align: 'right', render: (r) => formatCurrency(Number(r.amount)) },
        { key: 'payment_status', label: 'Status', render: (r) => <StatusTag tone={r.payment_status === 'Paid' ? 'success' : 'warning'}>{String(r.payment_status)}</StatusTag> },
      ]}
      fields={[
        {
          key: 'category',
          label: 'Expense Category',
          type: 'select',
          defaultValue: 'Factory Utilities',
          options: [
            { label: 'Factory Utilities', value: 'Factory Utilities' },
            { label: 'SMT Maintenance', value: 'SMT Maintenance' },
            { label: 'Logistics & Freight', value: 'Logistics & Freight' },
            { label: 'Cleanroom & Safety', value: 'Cleanroom & Safety' },
            { label: 'Admin & Overheads', value: 'Admin & Overheads' },
          ],
        },
        { key: 'amount', label: 'Amount (PKR)', type: 'number', required: true },
        { key: 'vendor_or_payee', label: 'Vendor / Payee', type: 'text', required: true },
        { key: 'expense_date', label: 'Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
        {
          key: 'payment_status',
          label: 'Payment Status',
          type: 'select',
          defaultValue: 'Paid',
          options: [
            { label: 'Paid', value: 'Paid' },
            { label: 'Pending', value: 'Pending' },
          ],
        },
        { key: 'description', label: 'Description', type: 'text', required: true, colSpan2: true },
      ]}
    />
  );
}

export function EmployeesPage() {
  return (
    <ErpCrudModule
      title="Employees & Factory Workforce"
      subtitle="Assign SMT operators, calibration engineers & QC inspectors to workstations and shifts"
      endpoint="/employees"
      moduleKey="employees"
      entityLabel="Employee"
      searchKeys={['emp_code', 'name', 'role_title', 'department']}
      filterKey="attendance_status"
      filterOptions={['On Duty', 'Shift Off', 'On Leave']}
      columns={[
        { key: 'emp_code', label: 'Code', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.emp_code)}</span> },
        { key: 'name', label: 'Employee Name' },
        { key: 'role_title', label: 'Role' },
        { key: 'department', label: 'Department' },
        { key: 'workstation_name', label: 'Assigned Line' },
        { key: 'shift', label: 'Shift' },
        { key: 'monthly_salary', label: 'Salary', align: 'right', render: (r) => formatCurrency(Number(r.monthly_salary)) },
        {
          key: 'attendance_status',
          label: 'Status',
          render: (r) => <StatusTag tone={r.attendance_status === 'On Duty' ? 'success' : 'neutral'}>{String(r.attendance_status)}</StatusTag>,
        },
      ]}
      fields={[
        { key: 'name', label: 'Full Name', type: 'text', required: true },
        { key: 'role_title', label: 'Job Title', type: 'text', required: true, defaultValue: 'SMT Line Technician' },
        { key: 'department', label: 'Department', type: 'text', defaultValue: 'SMT & Assembly' },
        {
          key: 'workstation_id',
          label: 'Assigned Workstation',
          type: 'select',
          optionsEndpoint: '/workstations',
          optionLabelKey: 'name',
          optionValueKey: 'id',
        },
        {
          key: 'shift',
          label: 'Shift Schedule',
          type: 'select',
          defaultValue: 'Morning (08:00–16:00)',
          options: [
            { label: 'Morning (08:00–16:00)', value: 'Morning (08:00–16:00)' },
            { label: 'Evening (16:00–00:00)', value: 'Evening (16:00–00:00)' },
            { label: 'Night (00:00–08:00)', value: 'Night (00:00–08:00)' },
          ],
        },
        { key: 'phone', label: 'Phone', type: 'text', required: true },
        { key: 'monthly_salary', label: 'Monthly Salary (PKR)', type: 'number', defaultValue: 95000 },
        { key: 'overtime_allowance', label: 'Overtime Allowance (PKR)', type: 'number', defaultValue: 0 },
        {
          key: 'attendance_status',
          label: 'Attendance Status',
          type: 'select',
          defaultValue: 'On Duty',
          options: [
            { label: 'On Duty', value: 'On Duty' },
            { label: 'Shift Off', value: 'Shift Off' },
            { label: 'On Leave', value: 'On Leave' },
          ],
        },
      ]}
    />
  );
}
