import React, { useState } from 'react';
import { ErpCrudModule } from '../components/ErpCrudModule';
import { ReceiptPreviewModal } from '../components/ReceiptPreviewModal';
import { StatusTag } from '../components/ui/StatusTag';
import { formatCurrency } from '../lib/format';
import type { PrintableReceiptData } from '../lib/pdfGenerator';

export function ClientsPage() {
  return (
    <ErpCrudModule
      title="Clients Directory & Credit Control"
      subtitle="Corporate event agencies, exhibition organizers, wedding planners & broadcast clients"
      endpoint="/clients"
      moduleKey="clients"
      entityLabel="Client"
      detailTitleKey="name"
      searchKeys={['client_code', 'name', 'contact_person', 'phone', 'city']}
      filterKey="status"
      filterOptions={['Active', 'On Hold']}
      kpis={[
        { label: 'Registered Clients', compute: (r) => String(r.length) },
        {
          label: 'Active Accounts',
          compute: (r) => String(r.filter((x) => x.status === 'Active').length),
        },
        {
          label: 'Total Receivables',
          compute: (r) =>
            formatCurrency(r.reduce((s, x) => s + Number(x.outstanding_balance || 0), 0)),
        },
        {
          label: 'Total Credit Limit',
          compute: (r) => formatCurrency(r.reduce((s, x) => s + Number(x.credit_limit || 0), 0)),
        },
      ]}
      columns={[
        {
          key: 'client_code',
          label: 'Code',
          render: (r) => <span className="font-mono font-semibold text-[#2563EB]">{String(r.client_code)}</span>,
        },
        {
          key: 'name',
          label: 'Client Name',
          render: (r) => (
            <div>
              <div className="font-semibold text-[#172554]">{String(r.name)}</div>
              <div className="text-[11px] text-[var(--muted-foreground)]">{String(r.company_type)}</div>
            </div>
          ),
        },
        { key: 'contact_person', label: 'Contact Person' },
        { key: 'phone', label: 'Phone' },
        { key: 'city', label: 'City' },
        {
          key: 'outstanding_balance',
          label: 'Balance Due',
          align: 'right',
          render: (r) => (
            <span className={Number(r.outstanding_balance) > 0 ? 'font-semibold text-rose-600' : 'text-emerald-700'}>
              {formatCurrency(Number(r.outstanding_balance || 0))}
            </span>
          ),
        },
        {
          key: 'status',
          label: 'Status',
          render: (r) => (
            <StatusTag tone={r.status === 'Active' ? 'success' : 'warning'}>{String(r.status)}</StatusTag>
          ),
        },
      ]}
      fields={[
        { key: 'name', label: 'Client / Agency Name', type: 'text', required: true },
        {
          key: 'company_type',
          label: 'Client Segment',
          type: 'select',
          options: [
            { label: 'Corporate Events', value: 'Corporate Events' },
            { label: 'Exhibition Organizer', value: 'Exhibition Organizer' },
            { label: 'Wedding & Stage Production', value: 'Wedding & Stage Production' },
            { label: 'Media & Broadcast', value: 'Media & Broadcast' },
            { label: 'Government / Public Sector', value: 'Government / Public Sector' },
          ],
        },
        { key: 'contact_person', label: 'Contact Person', type: 'text', required: true },
        { key: 'phone', label: 'Phone Number', type: 'text', required: true },
        { key: 'email', label: 'Email Address', type: 'text' },
        { key: 'city', label: 'City', type: 'text', defaultValue: 'Lahore' },
        { key: 'address', label: 'Office Address', type: 'text', colSpan2: true },
        { key: 'credit_limit', label: 'Credit Limit (PKR)', type: 'number', defaultValue: 2500000 },
        {
          key: 'status',
          label: 'Account Status',
          type: 'select',
          options: [
            { label: 'Active', value: 'Active' },
            { label: 'On Hold', value: 'On Hold' },
          ],
        },
      ]}
    />
  );
}

export function PaymentsPage() {
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<PrintableReceiptData | null>(null);

  return (
    <>
      <ErpCrudModule
        title="Payments & Client Receipts"
        subtitle="Record incoming rental advances & invoice settlements with instant printable A4/80mm/58mm receipts"
        endpoint="/payments"
        moduleKey="payments"
        entityLabel="Payment Receipt"
        detailTitleKey="receipt_number"
        searchKeys={['receipt_number', 'client_name', 'invoice_number', 'booking_number', 'reference_no']}
        filterKey="payment_method"
        filterOptions={['Bank Transfer', 'Cash', 'Cheque', 'Card']}
        kpis={[
          { label: 'Total Receipts', compute: (r) => String(r.length) },
          {
            label: 'Total Collected',
            compute: (r) => formatCurrency(r.reduce((s, x) => s + Number(x.paid_amount || 0), 0)),
          },
          {
            label: 'Verified Receipts',
            compute: (r) => String(r.filter((x) => x.status === 'Verified').length),
          },
          {
            label: 'Remaining Linked Balances',
            compute: (r) =>
              formatCurrency(r.reduce((s, x) => s + Number(x.remaining_balance || 0), 0)),
          },
        ]}
        columns={[
          {
            key: 'receipt_number',
            label: 'Receipt #',
            render: (r) => <span className="font-mono font-semibold text-[#2563EB]">{String(r.receipt_number)}</span>,
          },
          { key: 'client_name', label: 'Client' },
          {
            key: 'invoice_number',
            label: 'Reference',
            render: (r) => (
              <span className="font-mono text-xs text-[var(--muted-foreground)]">
                {String(r.invoice_number || r.booking_number || 'Direct Receipt')}
              </span>
            ),
          },
          { key: 'payment_date', label: 'Date' },
          { key: 'payment_method', label: 'Method' },
          {
            key: 'paid_amount',
            label: 'Paid Amount',
            align: 'right',
            render: (r) => (
              <span className="font-semibold text-emerald-700">
                {formatCurrency(Number(r.paid_amount || 0))}
              </span>
            ),
          },
          {
            key: 'status',
            label: 'Status',
            render: (r) => (
              <StatusTag tone={r.status === 'Verified' ? 'success' : 'warning'}>{String(r.status)}</StatusTag>
            ),
          },
        ]}
        rowActions={[
          {
            label: 'Receipt / PDF',
            onClick: (row) => {
              setActiveReceipt({
                title: 'Payment Receipt',
                receiptNumber: String(row.receipt_number),
                dateTime: String(row.payment_date),
                partyLabel: 'Received From',
                partyName: String(row.client_name),
                referenceLabel: 'Invoice / Booking',
                referenceValue: String(row.invoice_number || row.booking_number || row.reference_no || 'Direct'),
                paymentMethod: String(row.payment_method),
                totalAmount: Number(row.total_amount || row.paid_amount || 0),
                paidAmount: Number(row.paid_amount || 0),
                remainingBalance: Number(row.remaining_balance || 0),
                description: String(row.description || ''),
                qrValue: String(row.qr_code_value || `VT:RCPT:${String(row.receipt_number)}`),
              });
              setReceiptOpen(true);
            },
          },
        ]}
        fields={[
          {
            key: 'client_id',
            label: 'Client',
            type: 'select',
            required: true,
            optionsEndpoint: '/clients',
            optionLabelKey: 'name',
            optionValueKey: 'id',
            hideOnEdit: true,
          },
          {
            key: 'invoice_id',
            label: 'Linked Invoice (Optional)',
            type: 'select',
            optionsEndpoint: '/invoices',
            optionLabelKey: 'invoice_number',
            optionValueKey: 'id',
            hideOnEdit: true,
          },
          {
            key: 'booking_id',
            label: 'Linked Booking (Optional)',
            type: 'select',
            optionsEndpoint: '/bookings',
            optionLabelKey: 'booking_number',
            optionValueKey: 'id',
            hideOnEdit: true,
          },
          { key: 'paid_amount', label: 'Paid Amount (PKR)', type: 'number', required: true, hideOnEdit: true },
          {
            key: 'payment_method',
            label: 'Payment Method',
            type: 'select',
            options: [
              { label: 'Bank Transfer', value: 'Bank Transfer' },
              { label: 'Cash', value: 'Cash' },
              { label: 'Cheque', value: 'Cheque' },
              { label: 'Card', value: 'Card' },
            ],
          },
          { key: 'reference_no', label: 'Transaction / Cheque Ref', type: 'text' },
          { key: 'description', label: 'Notes / Description', type: 'text', colSpan2: true },
          {
            key: 'status',
            label: 'Status',
            type: 'select',
            options: [
              { label: 'Verified', value: 'Verified' },
              { label: 'Pending Clearance', value: 'Pending Clearance' },
            ],
          },
        ]}
      />
      <ReceiptPreviewModal open={receiptOpen} onClose={() => setReceiptOpen(false)} receipt={activeReceipt} />
    </>
  );
}

export function PaymentVouchersPage() {
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<PrintableReceiptData | null>(null);

  return (
    <>
      <ErpCrudModule
        title="Payment Vouchers (Outgoing Payouts)"
        subtitle="Issue approved cash & bank disbursement vouchers to rigging contractors, fleet vendors & suppliers"
        endpoint="/vouchers"
        moduleKey="vouchers"
        entityLabel="Payment Voucher"
        detailTitleKey="voucher_number"
        searchKeys={['voucher_number', 'payee_name', 'category', 'booking_number']}
        filterKey="status"
        filterOptions={['Approved', 'Paid', 'Pending']}
        kpis={[
          { label: 'Total Vouchers', compute: (r) => String(r.length) },
          {
            label: 'Total Disbursed',
            compute: (r) => formatCurrency(r.reduce((s, x) => s + Number(x.amount || 0), 0)),
          },
          {
            label: 'Approved / Paid',
            compute: (r) => String(r.filter((x) => x.status !== 'Pending').length),
          },
        ]}
        columns={[
          {
            key: 'voucher_number',
            label: 'Voucher #',
            render: (r) => <span className="font-mono font-semibold text-[#2563EB]">{String(r.voucher_number)}</span>,
          },
          { key: 'payee_name', label: 'Payee' },
          { key: 'payee_type', label: 'Payee Type' },
          { key: 'category', label: 'Category' },
          { key: 'voucher_date', label: 'Date' },
          {
            key: 'amount',
            label: 'Amount',
            align: 'right',
            render: (r) => formatCurrency(Number(r.amount || 0)),
          },
          {
            key: 'status',
            label: 'Status',
            render: (r) => (
              <StatusTag tone={r.status === 'Paid' || r.status === 'Approved' ? 'success' : 'warning'}>
                {String(r.status)}
              </StatusTag>
            ),
          },
        ]}
        rowActions={[
          {
            label: 'Voucher PDF',
            onClick: (row) => {
              setActiveReceipt({
                title: 'Payment Voucher',
                receiptNumber: String(row.voucher_number),
                dateTime: String(row.voucher_date),
                partyLabel: 'Pay To',
                partyName: `${String(row.payee_name)} (${String(row.payee_type)})`,
                referenceLabel: 'Booking / Category',
                referenceValue: `${String(row.booking_number || 'General')} · ${String(row.category)}`,
                paymentMethod: String(row.payment_method),
                totalAmount: Number(row.amount || 0),
                paidAmount: Number(row.amount || 0),
                remainingBalance: 0,
                description: String(row.description || ''),
                qrValue: String(row.qr_code_value || `VT:VCH:${String(row.voucher_number)}`),
              });
              setReceiptOpen(true);
            },
          },
        ]}
        fields={[
          { key: 'payee_name', label: 'Payee Name', type: 'text', required: true },
          {
            key: 'payee_type',
            label: 'Payee Type',
            type: 'select',
            options: [
              { label: 'Vendor', value: 'Vendor' },
              { label: 'Contractor', value: 'Contractor' },
              { label: 'Driver / Fleet', value: 'Driver / Fleet' },
              { label: 'Staff Reimbursement', value: 'Staff Reimbursement' },
            ],
          },
          { key: 'category', label: 'Expense Category', type: 'text', defaultValue: 'Stage Rigging & Power' },
          {
            key: 'booking_id',
            label: 'Linked Booking (Optional)',
            type: 'select',
            optionsEndpoint: '/bookings',
            optionLabelKey: 'booking_number',
            optionValueKey: 'id',
            hideOnEdit: true,
          },
          { key: 'amount', label: 'Amount (PKR)', type: 'number', required: true },
          {
            key: 'payment_method',
            label: 'Payment Method',
            type: 'select',
            options: [
              { label: 'Cash', value: 'Cash' },
              { label: 'Bank Transfer', value: 'Bank Transfer' },
              { label: 'Cheque', value: 'Cheque' },
            ],
          },
          { key: 'voucher_date', label: 'Voucher Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
          {
            key: 'status',
            label: 'Status',
            type: 'select',
            options: [
              { label: 'Approved', value: 'Approved' },
              { label: 'Paid', value: 'Paid' },
              { label: 'Pending', value: 'Pending' },
            ],
          },
          { key: 'description', label: 'Narration / Purpose', type: 'text', colSpan2: true },
        ]}
      />
      <ReceiptPreviewModal open={receiptOpen} onClose={() => setReceiptOpen(false)} receipt={activeReceipt} />
    </>
  );
}

export function EventExpensesPage() {
  return (
    <ErpCrudModule
      title="Event Expenses (Job Costing)"
      subtitle="Track site-level expenses per booking: generator fuel, rigging labor, crew meals & venue permits"
      endpoint="/event-expenses"
      moduleKey="event_expenses"
      entityLabel="Event Expense"
      detailTitleKey="expense_code"
      searchKeys={['expense_code', 'booking_number', 'event_name', 'category', 'description']}
      filterKey="status"
      filterOptions={['Approved', 'Reimbursed', 'Pending']}
      kpis={[
        { label: 'Expense Entries', compute: (r) => String(r.length) },
        {
          label: 'Total Event Cost',
          compute: (r) => formatCurrency(r.reduce((s, x) => s + Number(x.amount || 0), 0)),
        },
      ]}
      columns={[
        {
          key: 'expense_code',
          label: 'Code',
          render: (r) => <span className="font-mono font-semibold text-[#2563EB]">{String(r.expense_code)}</span>,
        },
        { key: 'booking_number', label: 'Booking #' },
        { key: 'event_name', label: 'Event' },
        { key: 'category', label: 'Category' },
        { key: 'expense_date', label: 'Date' },
        { key: 'paid_by', label: 'Paid By' },
        {
          key: 'amount',
          label: 'Amount',
          align: 'right',
          render: (r) => formatCurrency(Number(r.amount || 0)),
        },
        {
          key: 'status',
          label: 'Status',
          render: (r) => (
            <StatusTag tone={r.status === 'Approved' || r.status === 'Reimbursed' ? 'success' : 'warning'}>
              {String(r.status)}
            </StatusTag>
          ),
        },
      ]}
      fields={[
        {
          key: 'booking_id',
          label: 'Linked Event Booking',
          type: 'select',
          optionsEndpoint: '/bookings',
          optionLabelKey: 'event_name',
          optionValueKey: 'id',
          hideOnEdit: true,
        },
        { key: 'category', label: 'Category', type: 'text', defaultValue: 'Rigging Labor' },
        { key: 'amount', label: 'Amount (PKR)', type: 'number', required: true },
        { key: 'expense_date', label: 'Expense Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
        { key: 'paid_by', label: 'Paid By', type: 'text', defaultValue: 'Site Supervisor' },
        {
          key: 'status',
          label: 'Status',
          type: 'select',
          options: [
            { label: 'Approved', value: 'Approved' },
            { label: 'Reimbursed', value: 'Reimbursed' },
            { label: 'Pending', value: 'Pending' },
          ],
        },
        { key: 'description', label: 'Expense Description', type: 'text', colSpan2: true, required: true },
      ]}
    />
  );
}

export function MonthlyExpensesPage() {
  return (
    <ErpCrudModule
      title="Monthly Operating Expenses"
      subtitle="Warehouse rent, industrial power bills, internet, insurance & recurring overhead"
      endpoint="/monthly-expenses"
      moduleKey="monthly_expenses"
      entityLabel="Monthly Expense"
      detailTitleKey="expense_code"
      searchKeys={['expense_code', 'month_label', 'category', 'vendor', 'description']}
      filterKey="payment_status"
      filterOptions={['Paid', 'Due']}
      kpis={[
        { label: 'Recurring Bills', compute: (r) => String(r.length) },
        {
          label: 'Total Monthly Overhead',
          compute: (r) => formatCurrency(r.reduce((s, x) => s + Number(x.amount || 0), 0)),
        },
        {
          label: 'Unpaid / Due',
          compute: (r) =>
            formatCurrency(
              r.filter((x) => x.payment_status === 'Due').reduce((s, x) => s + Number(x.amount || 0), 0)
            ),
        },
      ]}
      columns={[
        {
          key: 'expense_code',
          label: 'Code',
          render: (r) => <span className="font-mono font-semibold text-[#2563EB]">{String(r.expense_code)}</span>,
        },
        { key: 'month_label', label: 'Billing Month' },
        { key: 'category', label: 'Category' },
        { key: 'vendor', label: 'Vendor' },
        { key: 'due_date', label: 'Due Date' },
        {
          key: 'amount',
          label: 'Amount',
          align: 'right',
          render: (r) => formatCurrency(Number(r.amount || 0)),
        },
        {
          key: 'payment_status',
          label: 'Status',
          render: (r) => (
            <StatusTag tone={r.payment_status === 'Paid' ? 'success' : 'warning'}>
              {String(r.payment_status)}
            </StatusTag>
          ),
        },
      ]}
      fields={[
        { key: 'month_label', label: 'Month Label', type: 'text', defaultValue: 'December 2026', required: true },
        { key: 'category', label: 'Category', type: 'text', defaultValue: 'Warehouse Rent', required: true },
        { key: 'vendor', label: 'Vendor / Utility', type: 'text', required: true },
        { key: 'amount', label: 'Amount (PKR)', type: 'number', required: true },
        { key: 'due_date', label: 'Due Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
        {
          key: 'payment_status',
          label: 'Payment Status',
          type: 'select',
          options: [
            { label: 'Paid', value: 'Paid' },
            { label: 'Due', value: 'Due' },
          ],
        },
        { key: 'description', label: 'Details', type: 'text', colSpan2: true },
      ]}
    />
  );
}
