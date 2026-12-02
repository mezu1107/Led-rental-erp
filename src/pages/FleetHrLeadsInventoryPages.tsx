import React from 'react';
import { ErpCrudModule } from '../components/ErpCrudModule';
import { StatusTag } from '../components/ui/StatusTag';
import { formatCurrency } from '../lib/format';

export function InventoryPage() {
  return (
    <ErpCrudModule
      title="Warehouse Inventory & Asset Control"
      subtitle="Track warehouse zones, total LED cabinet counts, reserved stock, damaged units & barcode/QR identifiers"
      endpoint="/inventory"
      moduleKey="inventory"
      entityLabel="Inventory Asset"
      detailTitleKey="asset_code"
      searchKeys={['asset_code', 'barcode', 'product_name', 'category', 'warehouse_zone']}
      filterKey="condition_status"
      filterOptions={['Operational', 'Maintenance', 'Damaged']}
      kpis={[
        { label: 'Asset Batches', compute: (r) => String(r.length) },
        {
          label: 'Total Units',
          compute: (r) => String(r.reduce((s, x) => s + Number(x.total_qty || 0), 0)),
        },
        {
          label: 'Available Ready',
          compute: (r) => String(r.reduce((s, x) => s + Number(x.available_qty || 0), 0)),
        },
        {
          label: 'Damaged / In Repair',
          compute: (r) => String(r.reduce((s, x) => s + Number(x.damaged_qty || 0), 0)),
        },
      ]}
      columns={[
        {
          key: 'asset_code',
          label: 'Asset Code',
          render: (r) => <span className="font-mono font-semibold text-[#2563EB]">{String(r.asset_code)}</span>,
        },
        { key: 'product_name', label: 'Equipment / LED Model' },
        { key: 'warehouse_zone', label: 'Warehouse Zone' },
        { key: 'barcode', label: 'Barcode' },
        { key: 'available_qty', label: 'Available', align: 'right' },
        { key: 'reserved_qty', label: 'Reserved', align: 'right' },
        { key: 'damaged_qty', label: 'Damaged', align: 'right' },
        {
          key: 'condition_status',
          label: 'Condition',
          render: (r) => (
            <StatusTag
              tone={
                r.condition_status === 'Operational'
                  ? 'success'
                  : r.condition_status === 'Maintenance'
                  ? 'warning'
                  : 'danger'
              }
            >
              {String(r.condition_status)}
            </StatusTag>
          ),
        },
      ]}
      fields={[
        { key: 'asset_code', label: 'Asset Code', type: 'text', placeholder: 'Auto AST-XXXX', hideOnEdit: true },
        { key: 'product_name', label: 'Equipment Name', type: 'text', required: true },
        { key: 'category', label: 'Category', type: 'text', defaultValue: 'Indoor LED Screen' },
        { key: 'warehouse_zone', label: 'Warehouse Zone', type: 'text', defaultValue: 'Main Warehouse Bay A' },
        { key: 'total_qty', label: 'Total Quantity', type: 'number', required: true },
        { key: 'reserved_qty', label: 'Reserved Qty', type: 'number', defaultValue: 0 },
        { key: 'damaged_qty', label: 'Damaged Qty', type: 'number', defaultValue: 0 },
        { key: 'unit_cost', label: 'Unit Cost (PKR)', type: 'number', defaultValue: 50000 },
        {
          key: 'condition_status',
          label: 'Condition',
          type: 'select',
          options: [
            { label: 'Operational', value: 'Operational' },
            { label: 'Maintenance', value: 'Maintenance' },
            { label: 'Damaged', value: 'Damaged' },
          ],
        },
      ]}
    />
  );
}

export function TripsVehiclesPage() {
  return (
    <ErpCrudModule
      title="Trips & Fleet Vehicles"
      subtitle="Manage LED transport trucks, driver dispatches, route mileage & fuel expenses"
      endpoint="/trips"
      moduleKey="trips"
      entityLabel="Vehicle Trip"
      detailTitleKey="trip_code"
      searchKeys={['trip_code', 'vehicle_number', 'driver_name', 'destination', 'booking_number']}
      filterKey="status"
      filterOptions={['Scheduled', 'In Transit', 'Returned']}
      kpis={[
        { label: 'Total Trips', compute: (r) => String(r.length) },
        { label: 'In Transit', compute: (r) => String(r.filter((x) => x.status === 'In Transit').length) },
        { label: 'Total Distance (km)', compute: (r) => String(r.reduce((s, x) => s + Number(x.distance_km || 0), 0)) },
        { label: 'Total Fuel Cost', compute: (r) => formatCurrency(r.reduce((s, x) => s + Number(x.fuel_cost || 0), 0)) },
      ]}
      columns={[
        {
          key: 'trip_code',
          label: 'Trip #',
          render: (r) => <span className="font-mono font-semibold text-[#2563EB]">{String(r.trip_code)}</span>,
        },
        {
          key: 'vehicle_number',
          label: 'Vehicle',
          render: (r) => (
            <div>
              <div className="font-semibold text-[#172554]">{String(r.vehicle_number)}</div>
              <div className="text-[11px] text-[var(--muted-foreground)]">{String(r.vehicle_type)}</div>
            </div>
          ),
        },
        { key: 'driver_name', label: 'Driver' },
        { key: 'destination', label: 'Destination' },
        { key: 'departure_date', label: 'Departure' },
        { key: 'fuel_cost', label: 'Fuel Cost', align: 'right', render: (r) => formatCurrency(Number(r.fuel_cost || 0)) },
        {
          key: 'status',
          label: 'Status',
          render: (r) => (
            <StatusTag tone={r.status === 'Returned' ? 'success' : r.status === 'In Transit' ? 'warning' : 'primary'}>
              {String(r.status)}
            </StatusTag>
          ),
        },
      ]}
      fields={[
        { key: 'vehicle_number', label: 'Vehicle Plate #', type: 'text', required: true, placeholder: 'LEA-4492' },
        { key: 'vehicle_type', label: 'Vehicle Type', type: 'text', defaultValue: '20ft Closed Box Truck' },
        { key: 'driver_name', label: 'Driver Name', type: 'text', required: true },
        { key: 'driver_phone', label: 'Driver Phone', type: 'text' },
        {
          key: 'booking_id',
          label: 'Linked Booking (Optional)',
          type: 'select',
          optionsEndpoint: '/bookings',
          optionLabelKey: 'booking_number',
          optionValueKey: 'id',
          hideOnEdit: true,
        },
        { key: 'origin', label: 'Origin', type: 'text', defaultValue: 'Gulberg Warehouse' },
        { key: 'destination', label: 'Destination Venue / City', type: 'text', required: true },
        { key: 'departure_date', label: 'Departure Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
        { key: 'return_date', label: 'Return Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
        { key: 'distance_km', label: 'Distance (km)', type: 'number', defaultValue: 40 },
        { key: 'fuel_cost', label: 'Fuel Cost (PKR)', type: 'number', defaultValue: 6500 },
        {
          key: 'status',
          label: 'Status',
          type: 'select',
          options: [
            { label: 'Scheduled', value: 'Scheduled' },
            { label: 'In Transit', value: 'In Transit' },
            { label: 'Returned', value: 'Returned' },
          ],
        },
      ]}
    />
  );
}

export function VehicleMaintenancePage() {
  return (
    <ErpCrudModule
      title="Vehicle Maintenance & Service Logs"
      subtitle="Preventive truck servicing, hydraulic tail-lift checks, tire replacement & workshop billing"
      endpoint="/vehicle-maintenance"
      moduleKey="vehicle_maintenance"
      entityLabel="Maintenance Log"
      detailTitleKey="maint_code"
      searchKeys={['maint_code', 'vehicle_number', 'service_type', 'workshop']}
      filterKey="status"
      filterOptions={['Completed', 'Scheduled', 'In Progress']}
      kpis={[
        { label: 'Service Records', compute: (r) => String(r.length) },
        { label: 'Total Maintenance Cost', compute: (r) => formatCurrency(r.reduce((s, x) => s + Number(x.cost || 0), 0)) },
      ]}
      columns={[
        {
          key: 'maint_code',
          label: 'Code',
          render: (r) => <span className="font-mono font-semibold text-[#2563EB]">{String(r.maint_code)}</span>,
        },
        { key: 'vehicle_number', label: 'Vehicle #' },
        { key: 'service_type', label: 'Service Type' },
        { key: 'workshop', label: 'Workshop' },
        { key: 'service_date', label: 'Service Date' },
        { key: 'next_service_date', label: 'Next Due' },
        { key: 'cost', label: 'Cost', align: 'right', render: (r) => formatCurrency(Number(r.cost || 0)) },
        {
          key: 'status',
          label: 'Status',
          render: (r) => (
            <StatusTag tone={r.status === 'Completed' ? 'success' : 'warning'}>{String(r.status)}</StatusTag>
          ),
        },
      ]}
      fields={[
        { key: 'vehicle_number', label: 'Vehicle Plate #', type: 'text', required: true },
        { key: 'service_type', label: 'Service Type', type: 'text', required: true },
        { key: 'workshop', label: 'Workshop Name', type: 'text', required: true },
        { key: 'service_date', label: 'Service Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
        { key: 'next_service_date', label: 'Next Service Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
        { key: 'cost', label: 'Cost (PKR)', type: 'number', required: true },
        {
          key: 'status',
          label: 'Status',
          type: 'select',
          options: [
            { label: 'Completed', value: 'Completed' },
            { label: 'Scheduled', value: 'Scheduled' },
            { label: 'In Progress', value: 'In Progress' },
          ],
        },
        { key: 'notes', label: 'Service Notes', type: 'text', colSpan2: true },
      ]}
    />
  );
}

export function StaffPage() {
  return (
    <ErpCrudModule
      title="Staff & Technical Crew Directory"
      subtitle="Manage LED video engineers, Novastar technicians, truss riggers, fleet drivers & sales officers"
      endpoint="/staff"
      moduleKey="staff"
      entityLabel="Staff Member"
      detailTitleKey="name"
      searchKeys={['emp_code', 'name', 'role_title', 'department', 'phone']}
      filterKey="status"
      filterOptions={['Active', 'On Leave']}
      kpis={[
        { label: 'Total Staff', compute: (r) => String(r.length) },
        { label: 'Active Crew', compute: (r) => String(r.filter((x) => x.status === 'Active').length) },
        { label: 'Monthly Base Payroll', compute: (r) => formatCurrency(r.reduce((s, x) => s + Number(x.base_salary || 0), 0)) },
      ]}
      columns={[
        {
          key: 'emp_code',
          label: 'Emp Code',
          render: (r) => <span className="font-mono font-semibold text-[#2563EB]">{String(r.emp_code)}</span>,
        },
        { key: 'name', label: 'Full Name' },
        { key: 'role_title', label: 'Role Title' },
        { key: 'department', label: 'Department' },
        { key: 'phone', label: 'Phone' },
        { key: 'base_salary', label: 'Base Salary', align: 'right', render: (r) => formatCurrency(Number(r.base_salary || 0)) },
        {
          key: 'status',
          label: 'Status',
          render: (r) => <StatusTag tone={r.status === 'Active' ? 'success' : 'warning'}>{String(r.status)}</StatusTag>,
        },
      ]}
      fields={[
        { key: 'name', label: 'Full Name', type: 'text', required: true },
        { key: 'role_title', label: 'Role Title', type: 'text', defaultValue: 'LED Video Technician', required: true },
        { key: 'department', label: 'Department', type: 'text', defaultValue: 'Technical Operations' },
        { key: 'phone', label: 'Phone', type: 'text', required: true },
        { key: 'email', label: 'Email', type: 'text' },
        { key: 'cnic', label: 'CNIC', type: 'text' },
        { key: 'base_salary', label: 'Base Salary (PKR)', type: 'number', defaultValue: 85000 },
        { key: 'daily_allowance', label: 'Event Daily Allowance (PKR)', type: 'number', defaultValue: 2500 },
        {
          key: 'status',
          label: 'Status',
          type: 'select',
          options: [
            { label: 'Active', value: 'Active' },
            { label: 'On Leave', value: 'On Leave' },
          ],
        },
      ]}
    />
  );
}

export function SalariesPage() {
  return (
    <ErpCrudModule
      title="Salaries & Crew Payroll"
      subtitle="Process monthly payroll with base salary, site event bonuses, overtime & deductions"
      endpoint="/salaries"
      moduleKey="salaries"
      entityLabel="Payroll Run"
      detailTitleKey="payroll_code"
      searchKeys={['payroll_code', 'staff_name', 'month_label', 'payment_method']}
      filterKey="status"
      filterOptions={['Paid', 'Pending']}
      kpis={[
        { label: 'Payroll Runs', compute: (r) => String(r.length) },
        { label: 'Total Net Paid', compute: (r) => formatCurrency(r.reduce((s, x) => s + Number(x.net_salary || 0), 0)) },
        { label: 'Event Bonuses', compute: (r) => formatCurrency(r.reduce((s, x) => s + Number(x.event_bonuses || 0), 0)) },
      ]}
      columns={[
        {
          key: 'payroll_code',
          label: 'Payroll #',
          render: (r) => <span className="font-mono font-semibold text-[#2563EB]">{String(r.payroll_code)}</span>,
        },
        { key: 'staff_name', label: 'Staff Member' },
        { key: 'month_label', label: 'Month' },
        { key: 'base_salary', label: 'Base', align: 'right', render: (r) => formatCurrency(Number(r.base_salary || 0)) },
        { key: 'event_bonuses', label: 'Bonuses', align: 'right', render: (r) => formatCurrency(Number(r.event_bonuses || 0)) },
        { key: 'net_salary', label: 'Net Salary', align: 'right', render: (r) => <span className="font-semibold">{formatCurrency(Number(r.net_salary || 0))}</span> },
        {
          key: 'status',
          label: 'Status',
          render: (r) => <StatusTag tone={r.status === 'Paid' ? 'success' : 'warning'}>{String(r.status)}</StatusTag>,
        },
      ]}
      fields={[
        {
          key: 'staff_id',
          label: 'Staff Member',
          type: 'select',
          required: true,
          optionsEndpoint: '/staff',
          optionLabelKey: 'name',
          optionValueKey: 'id',
          hideOnEdit: true,
        },
        { key: 'month_label', label: 'Month', type: 'text', defaultValue: 'December 2026', required: true },
        { key: 'base_salary', label: 'Base Salary (PKR)', type: 'number', defaultValue: 85000 },
        { key: 'event_bonuses', label: 'Event Bonuses (PKR)', type: 'number', defaultValue: 0 },
        { key: 'overtime_pay', label: 'Overtime Pay (PKR)', type: 'number', defaultValue: 0 },
        { key: 'deductions', label: 'Deductions (PKR)', type: 'number', defaultValue: 0 },
        { key: 'payment_date', label: 'Payment Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
        {
          key: 'payment_method',
          label: 'Payment Method',
          type: 'select',
          options: [
            { label: 'Bank Transfer', value: 'Bank Transfer' },
            { label: 'Cash', value: 'Cash' },
            { label: 'Cheque', value: 'Cheque' },
          ],
        },
        {
          key: 'status',
          label: 'Status',
          type: 'select',
          options: [
            { label: 'Paid', value: 'Paid' },
            { label: 'Pending', value: 'Pending' },
          ],
        },
      ]}
    />
  );
}

export function SalesLeadsPage() {
  return (
    <ErpCrudModule
      title="Sales Leads & Event Pipeline"
      subtitle="Qualify incoming LED rental inquiries, track estimated Sq.Ft & deal values, and follow up"
      endpoint="/leads"
      moduleKey="leads"
      entityLabel="Sales Lead"
      detailTitleKey="company"
      searchKeys={['lead_code', 'contact_name', 'company', 'event_type', 'assigned_to']}
      filterKey="status"
      filterOptions={['New', 'Qualified', 'Proposal Sent', 'Won', 'Lost']}
      kpis={[
        { label: 'Total Leads', compute: (r) => String(r.length) },
        { label: 'Pipeline Value', compute: (r) => formatCurrency(r.reduce((s, x) => s + Number(x.estimated_value || 0), 0)) },
        { label: 'Estimated Sq.Ft', compute: (r) => String(r.reduce((s, x) => s + Number(x.estimated_sqft || 0), 0)) },
      ]}
      columns={[
        {
          key: 'lead_code',
          label: 'Lead #',
          render: (r) => <span className="font-mono font-semibold text-[#2563EB]">{String(r.lead_code)}</span>,
        },
        {
          key: 'company',
          label: 'Company / Prospect',
          render: (r) => (
            <div>
              <div className="font-semibold text-[#172554]">{String(r.company)}</div>
              <div className="text-[11px] text-[var(--muted-foreground)]">{String(r.contact_name)} · {String(r.phone)}</div>
            </div>
          ),
        },
        { key: 'event_type', label: 'Event Type' },
        { key: 'estimated_sqft', label: 'Est. Sq.Ft', align: 'right' },
        { key: 'estimated_value', label: 'Est. Value', align: 'right', render: (r) => formatCurrency(Number(r.estimated_value || 0)) },
        { key: 'event_date', label: 'Target Date' },
        {
          key: 'status',
          label: 'Stage',
          render: (r) => (
            <StatusTag tone={r.status === 'Won' ? 'success' : r.status === 'Lost' ? 'danger' : 'primary'}>
              {String(r.status)}
            </StatusTag>
          ),
        },
      ]}
      fields={[
        { key: 'contact_name', label: 'Contact Name', type: 'text', required: true },
        { key: 'company', label: 'Company / Organization', type: 'text', required: true },
        { key: 'phone', label: 'Phone', type: 'text', required: true },
        { key: 'email', label: 'Email', type: 'text' },
        { key: 'event_type', label: 'Event Type', type: 'text', defaultValue: 'Corporate Conference' },
        { key: 'estimated_sqft', label: 'Estimated Sq.Ft', type: 'number', defaultValue: 250 },
        { key: 'estimated_value', label: 'Estimated Deal Value (PKR)', type: 'number', defaultValue: 350000 },
        { key: 'event_date', label: 'Target Event Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
        { key: 'source', label: 'Lead Source', type: 'text', defaultValue: 'Direct Inquiry' },
        { key: 'assigned_to', label: 'Assigned Sales Owner', type: 'text', defaultValue: 'Zara Qureshi' },
        {
          key: 'status',
          label: 'Pipeline Stage',
          type: 'select',
          options: [
            { label: 'New', value: 'New' },
            { label: 'Qualified', value: 'Qualified' },
            { label: 'Proposal Sent', value: 'Proposal Sent' },
            { label: 'Won', value: 'Won' },
            { label: 'Lost', value: 'Lost' },
          ],
        },
        { key: 'notes', label: 'Notes', type: 'text', colSpan2: true },
      ]}
    />
  );
}
