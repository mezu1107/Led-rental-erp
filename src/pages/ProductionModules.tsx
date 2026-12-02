import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatCompactCurrency, formatCurrency } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { ErpCrudModule } from '../components/ErpCrudModule';
import { StatusTag } from '../components/ui/StatusTag';
import { Modal } from '../components/ui/Modal';

export function ProductsPage() {
  return (
    <ErpCrudModule
      title="LED Products & Display Models"
      subtitle="Indoor fine-pitch, outdoor IP65 cabinets, transparent mesh & die-cast LED models"
      endpoint="/products"
      moduleKey="products"
      entityLabel="LED Product"
      searchKeys={['sku', 'name', 'pitch', 'category_name']}
      filterKey="status"
      filterOptions={['Active', 'Low Stock', 'Discontinued']}
      headerBanner={
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-slate-950 text-white">
            <img
              src="/src/assets/images/led_cabinet_p25_1796220589715.jpg"
              alt="Indoor P2.5 Fine Pitch LED Cabinet"
              className="h-32 w-full object-cover opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent p-4 flex flex-col justify-end">
              <div className="text-[11px] font-medium text-sky-300">Indoor Fine-Pitch Architecture</div>
              <div className="font-display text-sm font-semibold">Die-Cast Aluminum Cabinets · 3840Hz Refresh</div>
            </div>
          </div>
          <div className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-slate-950 text-white">
            <img
              src="/src/assets/images/led_outdoor_p39_1796220589763.jpg"
              alt="Outdoor P3.9 High Brightness Weatherproof LED Panel"
              className="h-32 w-full object-cover opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent p-4 flex flex-col justify-end">
              <div className="text-[11px] font-medium text-emerald-300">Outdoor Weatherproof IP65</div>
              <div className="font-display text-sm font-semibold">5,500+ Nits High-Luminance Stadium & Billboard Modules</div>
            </div>
          </div>
        </div>
      }
      kpis={[
        { label: 'Total Models', compute: (r) => String(r.length) },
        { label: 'Warehouse Units', compute: (r) => String(r.reduce((s, x) => s + Number(x.finished_stock || 0), 0)) },
        {
          label: 'Inventory Cost Value',
          compute: (r) =>
            formatCompactCurrency(
              r.reduce((s, x) => s + Number(x.finished_stock || 0) * Number(x.manufacturing_cost || 0), 0)
            ),
        },
        {
          label: 'Low Stock Models',
          compute: (r) => String(r.filter((x) => Number(x.finished_stock) <= Number(x.reorder_level)).length),
        },
      ]}
      columns={[
        {
          key: 'name',
          label: 'LED Model',
          render: (r) => (
            <div className="flex items-center gap-3">
              <img
                src={String(r.image_url || '/src/assets/images/led_cabinet_p25_1796220589715.jpg')}
                alt={String(r.name)}
                className="h-9 w-12 rounded-md border border-[var(--border)] object-cover shrink-0"
              />
              <div>
                <div className="font-medium">{String(r.name)}</div>
                <div className="text-[11px] text-[var(--muted-foreground)] font-mono">
                  {String(r.sku)} · {String(r.category_name)}
                </div>
              </div>
            </div>
          ),
        },
        { key: 'pitch', label: 'Pitch', render: (r) => <StatusTag tone="primary">{String(r.pitch)}</StatusTag> },
        { key: 'brightness_nits', label: 'Nits', align: 'right', render: (r) => `${Number(r.brightness_nits)} nits` },
        { key: 'manufacturing_cost', label: 'Mfg Cost', align: 'right', render: (r) => formatCurrency(Number(r.manufacturing_cost)) },
        { key: 'unit_price', label: 'Sell Price', align: 'right', render: (r) => formatCurrency(Number(r.unit_price)) },
        { key: 'finished_stock', label: 'Stock', align: 'right' },
        {
          key: 'status',
          label: 'Status',
          render: (r) => (
            <StatusTag tone={r.status === 'Active' ? 'success' : r.status === 'Low Stock' ? 'warning' : 'neutral'}>
              {String(r.status)}
            </StatusTag>
          ),
        },
      ]}
      fields={[
        { key: 'sku', label: 'SKU Code', type: 'text', required: true, placeholder: 'LF-P25-IN' },
        { key: 'name', label: 'Model Name', type: 'text', required: true },
        {
          key: 'category_id',
          label: 'Product Category',
          type: 'select',
          required: true,
          optionsEndpoint: '/categories',
          optionLabelKey: 'name',
          optionValueKey: 'id',
        },
        { key: 'pitch', label: 'Pixel Pitch', type: 'text', required: true, defaultValue: 'P2.5' },
        { key: 'brightness_nits', label: 'Brightness (Nits)', type: 'number', defaultValue: 1200 },
        { key: 'refresh_rate_hz', label: 'Refresh Rate (Hz)', type: 'number', defaultValue: 3840 },
        { key: 'resolution', label: 'Module Resolution', type: 'text', defaultValue: '200×200 px' },
        { key: 'cabinet_size', label: 'Cabinet Dimensions', type: 'text', defaultValue: '500×500mm' },
        { key: 'manufacturing_cost', label: 'Manufacturing Cost (PKR)', type: 'number', required: true },
        { key: 'unit_price', label: 'Selling Price (PKR)', type: 'number', required: true },
        { key: 'finished_stock', label: 'Finished Stock', type: 'number', defaultValue: 0 },
        { key: 'reorder_level', label: 'Reorder Threshold', type: 'number', defaultValue: 20 },
      ]}
    />
  );
}

export function CategoriesPage() {
  return (
    <ErpCrudModule
      title="LED Categories & Engineering Variants"
      subtitle="Standardize pixel pitch ranges, IP ingress ratings, PWM driver ICs, and cabinet frames"
      endpoint="/categories"
      moduleKey="categories"
      entityLabel="Category"
      searchKeys={['name', 'pitch_range', 'driver_ic', 'ip_rating']}
      filterKey="status"
      filterOptions={['Active', 'Archived']}
      columns={[
        { key: 'name', label: 'Category Name' },
        { key: 'pitch_range', label: 'Pitch Range' },
        { key: 'ip_rating', label: 'IP Rating', render: (r) => <StatusTag tone="primary">{String(r.ip_rating)}</StatusTag> },
        { key: 'driver_ic', label: 'Driver IC Spec' },
        { key: 'cabinet_standard', label: 'Cabinet Frame' },
        { key: 'product_count', label: 'Models', align: 'right' },
        { key: 'status', label: 'Status', render: (r) => <StatusTag tone="success">{String(r.status)}</StatusTag> },
      ]}
      fields={[
        { key: 'name', label: 'Category Name', type: 'text', required: true },
        { key: 'pitch_range', label: 'Pixel Pitch Range', type: 'text', required: true, defaultValue: 'P1.8–P2.5' },
        { key: 'ip_rating', label: 'Ingress Protection', type: 'text', required: true, defaultValue: 'IP30 Indoor' },
        { key: 'driver_ic', label: 'PWM Driver IC', type: 'text', defaultValue: 'MBI5252' },
        { key: 'cabinet_standard', label: 'Cabinet Standard', type: 'text', defaultValue: '500×500mm Die-Cast' },
        {
          key: 'status',
          label: 'Status',
          type: 'select',
          defaultValue: 'Active',
          options: [
            { label: 'Active', value: 'Active' },
            { label: 'Archived', value: 'Archived' },
          ],
        },
        { key: 'description', label: 'Engineering Notes', type: 'text', colSpan2: true },
      ]}
    />
  );
}

export function BomPage() {
  return (
    <ErpCrudModule
      title="Bill of Materials (BOM)"
      subtitle="Multi-level SMD diode, driver IC, receiving card, SMPS & die-cast frame recipes per cabinet"
      endpoint="/bom"
      moduleKey="bom"
      entityLabel="BOM Line"
      searchKeys={['product_name', 'material_name', 'material_sku', 'notes']}
      headerBanner={
        <div className="relative overflow-hidden rounded-xl border border-[var(--border)] bg-slate-950 text-white">
          <img
            src="/src/assets/images/led_smt_pcb_1796220589831.jpg"
            alt="LED SMT PCB Board Assembly"
            className="h-32 w-full object-cover opacity-50"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/60 to-transparent p-4 flex flex-col justify-center">
            <div className="text-xs font-medium text-sky-300">Automatic MRP Material Deduction</div>
            <div className="font-display text-base font-semibold">
              Every Manufacturing Order consumes exact BOM quantities from Raw Materials upon production start.
            </div>
          </div>
        </div>
      }
      columns={[
        {
          key: 'product_name',
          label: 'LED Product',
          render: (r) => (
            <div>
              <div className="font-medium">{String(r.product_name)}</div>
              <div className="text-[11px] font-mono text-[var(--muted-foreground)]">{String(r.product_sku)}</div>
            </div>
          ),
        },
        {
          key: 'material_name',
          label: 'Component / Raw Material',
          render: (r) => (
            <div>
              <div className="font-medium">{String(r.material_name)}</div>
              <div className="text-[11px] font-mono text-[var(--muted-foreground)]">{String(r.material_sku)}</div>
            </div>
          ),
        },
        { key: 'qty_per_unit', label: 'Qty / Cabinet', align: 'right', render: (r) => `${Number(r.qty_per_unit)} ${String(r.unit || 'pcs')}` },
        { key: 'scrap_factor_pct', label: 'Scrap %', align: 'right', render: (r) => `${Number(r.scrap_factor_pct)}%` },
        {
          key: 'unit_cost',
          label: 'Line Cost / Unit',
          align: 'right',
          render: (r) => formatCurrency(Number(r.qty_per_unit) * Number(r.unit_cost || 0)),
        },
        { key: 'qty_on_hand', label: 'RM Stock', align: 'right' },
      ]}
      fields={[
        {
          key: 'product_id',
          label: 'Finished LED Product',
          type: 'select',
          required: true,
          optionsEndpoint: '/products',
          optionLabelKey: 'name',
          optionValueKey: 'id',
        },
        {
          key: 'raw_material_id',
          label: 'Raw Material / SMD Component',
          type: 'select',
          required: true,
          optionsEndpoint: '/raw-materials',
          optionLabelKey: 'name',
          optionValueKey: 'id',
        },
        { key: 'qty_per_unit', label: 'Quantity Per Cabinet', type: 'number', required: true, defaultValue: 1 },
        { key: 'scrap_factor_pct', label: 'Attrition / Scrap (%)', type: 'number', defaultValue: 1.5 },
        { key: 'notes', label: 'Assembly Stage Note', type: 'text', colSpan2: true },
      ]}
    />
  );
}

export function WorkstationsPage() {
  return (
    <ErpCrudModule
      title="Workstations & Assembly Lines"
      subtitle="SMT pick-and-place lines, reflow ovens, cabinet assembly bays, and 72h aging test racks"
      endpoint="/workstations"
      moduleKey="workstations"
      entityLabel="Workstation"
      searchKeys={['code', 'name', 'stage_type', 'supervisor']}
      filterKey="status"
      filterOptions={['Operational', 'Maintenance', 'Offline']}
      columns={[
        { key: 'code', label: 'Line Code', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.code)}</span> },
        { key: 'name', label: 'Workstation Name' },
        { key: 'stage_type', label: 'Stage Type' },
        { key: 'capacity_per_day', label: 'Daily Cap.', align: 'right', render: (r) => `${Number(r.capacity_per_day)} units/day` },
        { key: 'supervisor', label: 'Line Supervisor' },
        {
          key: 'status',
          label: 'Status',
          render: (r) => (
            <StatusTag tone={r.status === 'Operational' ? 'success' : r.status === 'Maintenance' ? 'warning' : 'danger'}>
              {String(r.status)}
            </StatusTag>
          ),
        },
      ]}
      fields={[
        { key: 'code', label: 'Line Code', type: 'text', required: true, placeholder: 'SMT-L2' },
        { key: 'name', label: 'Workstation Name', type: 'text', required: true },
        {
          key: 'stage_type',
          label: 'Manufacturing Stage',
          type: 'select',
          defaultValue: 'SMT Assembly',
          options: [
            { label: 'SMT Assembly', value: 'SMT Assembly' },
            { label: 'Reflow & Wave Solder', value: 'Reflow & Wave Solder' },
            { label: 'Cabinet Fabrication', value: 'Cabinet Fabrication' },
            { label: '72h Burn-in & Aging', value: '72h Burn-in & Aging' },
            { label: 'Calibration & QC', value: 'Calibration & QC' },
          ],
        },
        { key: 'capacity_per_day', label: 'Capacity (Units/Day)', type: 'number', defaultValue: 60 },
        { key: 'supervisor', label: 'Lead Supervisor', type: 'text', required: true },
        {
          key: 'status',
          label: 'Operational Status',
          type: 'select',
          defaultValue: 'Operational',
          options: [
            { label: 'Operational', value: 'Operational' },
            { label: 'Maintenance', value: 'Maintenance' },
            { label: 'Offline', value: 'Offline' },
          ],
        },
      ]}
    />
  );
}

export function ManufacturingOrdersPage() {
  const { notify } = useAuth();
  return (
    <ErpCrudModule
      title="Manufacturing Orders (MO)"
      subtitle="Plan production batches, reserve & consume BOM raw materials, and track cabinet yield"
      endpoint="/manufacturing-orders"
      moduleKey="manufacturing"
      entityLabel="Manufacturing Order"
      searchKeys={['mo_number', 'product_name', 'workstation_name', 'status']}
      filterKey="status"
      filterOptions={['Planned', 'In Progress', 'QC Pending', 'Completed']}
      kpis={[
        { label: 'Total Batches', compute: (r) => String(r.length) },
        { label: 'In Progress / Planned', compute: (r) => String(r.filter((x) => x.status !== 'Completed').length) },
        { label: 'Target Units', compute: (r) => String(r.reduce((s, x) => s + Number(x.quantity || 0), 0)) },
        { label: 'Passed Units', compute: (r) => String(r.reduce((s, x) => s + Number(x.completed_qty || 0), 0)) },
      ]}
      rowActions={[
        {
          label: 'Start & Consume BOM',
          visible: (r) => r.status === 'Planned',
          onClick: async (row, reload) => {
            await apiRequest(`/manufacturing-orders/${row.id}/start`, { method: 'POST' });
            notify(`Started ${String(row.mo_number)}: BOM raw materials deducted & SMT Work Order launched`);
            await reload();
          },
        },
      ]}
      columns={[
        { key: 'mo_number', label: 'MO #', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.mo_number)}</span> },
        { key: 'product_name', label: 'LED Product' },
        { key: 'quantity', label: 'Target', align: 'right' },
        { key: 'completed_qty', label: 'Completed', align: 'right' },
        { key: 'workstation_name', label: 'Line' },
        { key: 'due_date', label: 'Due Date' },
        {
          key: 'materials_consumed',
          label: 'BOM Issued',
          render: (r) => (
            <StatusTag tone={Number(r.materials_consumed) === 1 ? 'success' : 'neutral'}>
              {Number(r.materials_consumed) === 1 ? 'Consumed' : 'Pending'}
            </StatusTag>
          ),
        },
        {
          key: 'status',
          label: 'Status',
          render: (r) => (
            <StatusTag tone={r.status === 'Completed' ? 'success' : r.status === 'In Progress' ? 'primary' : 'warning'}>
              {String(r.status)}
            </StatusTag>
          ),
        },
      ]}
      fields={[
        {
          key: 'product_id',
          label: 'LED Product Model',
          type: 'select',
          required: true,
          optionsEndpoint: '/products',
          optionLabelKey: 'name',
          optionValueKey: 'id',
        },
        { key: 'quantity', label: 'Batch Quantity (Cabinets)', type: 'number', required: true, defaultValue: 24 },
        {
          key: 'workstation_id',
          label: 'Assigned Line',
          type: 'select',
          optionsEndpoint: '/workstations',
          optionLabelKey: 'name',
          optionValueKey: 'id',
        },
        {
          key: 'priority',
          label: 'Priority',
          type: 'select',
          defaultValue: 'High',
          options: [
            { label: 'Urgent', value: 'Urgent' },
            { label: 'High', value: 'High' },
            { label: 'Normal', value: 'Normal' },
          ],
        },
        { key: 'start_date', label: 'Start Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
        { key: 'due_date', label: 'Target Due Date', type: 'date', defaultValue: new Date().toISOString().slice(0, 10) },
        { key: 'notes', label: 'Batch Instructions', type: 'text', colSpan2: true },
      ]}
    />
  );
}

export function WorkOrdersPage() {
  return (
    <ErpCrudModule
      title="Production Work Orders"
      subtitle="Floor-level progress across SMT Pick & Place, Cabinet Assembly, Calibration & 72h Aging"
      endpoint="/work-orders"
      moduleKey="work_orders"
      entityLabel="Work Order"
      searchKeys={['wo_number', 'mo_number', 'stage_name', 'assigned_operator']}
      filterKey="status"
      filterOptions={['Active', 'Completed', 'Paused']}
      columns={[
        { key: 'wo_number', label: 'WO #', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.wo_number)}</span> },
        { key: 'mo_number', label: 'Linked MO' },
        { key: 'stage_name', label: 'Stage' },
        { key: 'workstation_name', label: 'Workstation' },
        { key: 'assigned_operator', label: 'Operator' },
        {
          key: 'progress_pct',
          label: 'Completion',
          render: (r) => (
            <div className="flex items-center gap-2 min-w-[120px]">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--muted)]">
                <div className="h-full bg-[var(--primary)]" style={{ width: `${Number(r.progress_pct || 0)}%` }} />
              </div>
              <span className="font-mono text-xs tabular-nums">{Number(r.progress_pct || 0)}%</span>
            </div>
          ),
        },
        {
          key: 'status',
          label: 'Status',
          render: (r) => <StatusTag tone={r.status === 'Completed' ? 'success' : 'primary'}>{String(r.status)}</StatusTag>,
        },
      ]}
      fields={[
        {
          key: 'mo_id',
          label: 'Manufacturing Order',
          type: 'select',
          required: true,
          optionsEndpoint: '/manufacturing-orders',
          optionLabelKey: 'mo_number',
          optionValueKey: 'id',
        },
        {
          key: 'workstation_id',
          label: 'Workstation',
          type: 'select',
          required: true,
          optionsEndpoint: '/workstations',
          optionLabelKey: 'name',
          optionValueKey: 'id',
        },
        {
          key: 'stage_name',
          label: 'Production Stage',
          type: 'select',
          defaultValue: 'SMT Assembly',
          options: [
            { label: 'SMT Assembly', value: 'SMT Assembly' },
            { label: 'Cabinet Wiring & Assembly', value: 'Cabinet Wiring & Assembly' },
            { label: 'NovaStar Calibration', value: 'NovaStar Calibration' },
            { label: '72h Aging Burn-in', value: '72h Aging Burn-in' },
          ],
        },
        { key: 'assigned_operator', label: 'Assigned Operator', type: 'text', required: true },
        { key: 'target_qty', label: 'Target Qty', type: 'number', required: true, defaultValue: 24 },
        { key: 'completed_qty', label: 'Completed Qty', type: 'number', defaultValue: 0 },
        {
          key: 'status',
          label: 'Status',
          type: 'select',
          defaultValue: 'Active',
          options: [
            { label: 'Active', value: 'Active' },
            { label: 'Completed', value: 'Completed' },
            { label: 'Paused', value: 'Paused' },
          ],
        },
      ]}
    />
  );
}

export function QualityControlPage() {
  const { notify, user, hasPermission } = useAuth();
  const canInspect = hasPermission('quality');
  const [mos, setMos] = useState<Array<{ id: string; mo_number: string; product_name: string; quantity: number }>>([]);
  const [inspectOpen, setInspectOpen] = useState(false);
  const [moId, setMoId] = useState('');
  const [passedQty, setPassedQty] = useState(10);
  const [rejectedQty, setRejectedQty] = useState(0);
  const [deadPixelPass, setDeadPixelPass] = useState(true);
  const [colorUniformityPass, setColorUniformityPass] = useState(true);
  const [burnInPass, setBurnInPass] = useState(true);
  const [ipSealPass, setIpSealPass] = useState(true);
  const [defectType, setDefectType] = useState('Dead SMD Pixel Cluster');
  const [notes, setNotes] = useState('');
  const [reloadFn, setReloadFn] = useState<(() => Promise<void>) | null>(null);

  const loadMos = useCallback(async () => {
    try {
      const list = await apiRequest<Array<{ id: string; mo_number: string; product_name: string; quantity: number }>>('/manufacturing-orders');
      setMos(list);
      if (list[0]) setMoId((prev) => prev || list[0].id);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void loadMos();
  }, [loadMos]);

  const submitInspection = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/quality-control', {
        method: 'POST',
        body: JSON.stringify({
          mo_id: moId,
          inspector: user?.name || 'Ayesha Siddiqui',
          inspected_qty: passedQty + rejectedQty,
          passed_qty: passedQty,
          rejected_qty: rejectedQty,
          dead_pixel_pass: deadPixelPass,
          color_uniformity_pass: colorUniformityPass,
          burn_in_72h_pass: burnInPass,
          ip_seal_pass: ipSealPass,
          defect_type: defectType,
          notes,
        }),
      });
      notify(`QC release logged: ${passedQty} units added to finished warehouse${rejectedQty > 0 ? `, ${rejectedQty} logged to Wastage` : ''}`);
      setInspectOpen(false);
      if (reloadFn) await reloadFn();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to record QC inspection', 'error');
    }
  };

  return (
    <>
      <ErpCrudModule
        title="Quality Control & 72h Aging Verification"
        subtitle="Inspect LED batches for dead pixels, color uniformity, 72h burn-in & IP65 seal; passed units auto-enter finished stock"
        endpoint="/quality-control"
        moduleKey="quality"
        entityLabel="QC Inspection"
        allowCreate={false}
        allowEdit={false}
        searchKeys={['qc_number', 'mo_number', 'product_name', 'inspector']}
        filterKey="status"
        filterOptions={['Passed', 'Passed with Notes', 'Failed']}
        extraHeaderAction={(reload) =>
          canInspect ? (
            <button
              type="button"
              onClick={() => {
                setReloadFn(() => reload);
                setInspectOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-[var(--primary-foreground)] hover:opacity-90"
            >
              <ClipboardCheck className="h-4 w-4" />
              Log QC Release
            </button>
          ) : null
        }
        columns={[
          { key: 'qc_number', label: 'QC #', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.qc_number)}</span> },
          { key: 'mo_number', label: 'MO Ref' },
          { key: 'product_name', label: 'LED Model' },
          { key: 'passed_qty', label: 'Passed', align: 'right' },
          { key: 'rejected_qty', label: 'Rejected', align: 'right' },
          {
            key: 'burn_in_72h_pass',
            label: '72h Aging',
            render: (r) => (
              <StatusTag tone={Number(r.burn_in_72h_pass) === 1 ? 'success' : 'danger'}>
                {Number(r.burn_in_72h_pass) === 1 ? 'Pass' : 'Fail'}
              </StatusTag>
            ),
          },
          { key: 'inspector', label: 'Inspector' },
          {
            key: 'status',
            label: 'Result',
            render: (r) => (
              <StatusTag tone={r.status === 'Passed' ? 'success' : r.status === 'Passed with Notes' ? 'warning' : 'danger'}>
                {String(r.status)}
              </StatusTag>
            ),
          },
        ]}
        fields={[]}
      />

      <Modal
        open={inspectOpen}
        onClose={() => setInspectOpen(false)}
        title="Record LED Batch QC Inspection"
        description="Passed cabinets increment Finished Goods stock immediately; rejected units auto-open a Wastage/Rework ticket."
      >
        <form onSubmit={submitInspection} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-medium">Manufacturing Order</label>
            <select
              value={moId}
              onChange={(e) => setMoId(e.target.value)}
              required
              className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm"
            >
              {mos.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.mo_number} — {m.product_name} ({m.quantity} units)
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium">Passed Qty (To Warehouse)</label>
              <input
                type="number"
                min={0}
                value={passedQty}
                onChange={(e) => setPassedQty(Math.max(0, Number(e.target.value) || 0))}
                className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium">Rejected Qty (To Rework)</label>
              <input
                type="number"
                min={0}
                value={rejectedQty}
                onChange={(e) => setRejectedQty(Math.max(0, Number(e.target.value) || 0))}
                className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm tabular-nums"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {[
              ['Dead Pixel Test Passed', deadPixelPass, setDeadPixelPass],
              ['Color Calibration Uniform', colorUniformityPass, setColorUniformityPass],
              ['72h Burn-in Completed', burnInPass, setBurnInPass],
              ['IP65 / Gasket Seal Passed', ipSealPass, setIpSealPass],
            ].map(([lbl, val, setter]) => (
              <label key={String(lbl)} className="flex items-center gap-2 rounded-md border border-[var(--border)] p-2.5">
                <input
                  type="checkbox"
                  checked={Boolean(val)}
                  onChange={(e) => (setter as React.Dispatch<React.SetStateAction<boolean>>)(e.target.checked)}
                  className="h-4 w-4 accent-[var(--primary)]"
                />
                <span>{String(lbl)}</span>
              </label>
            ))}
          </div>
          {rejectedQty > 0 && (
            <div>
              <label className="mb-1 block text-xs font-medium">Defect Classification</label>
              <input
                type="text"
                value={defectType}
                onChange={(e) => setDefectType(e.target.value)}
                className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm"
              />
            </div>
          )}
          <div>
            <label className="mb-1 block text-xs font-medium">Calibration & Aging Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Brightness delta < 2%, white-balance calibrated"
              className="h-9 w-full rounded-md border border-[var(--input)] bg-[var(--background)] px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 border-t border-[var(--border)] pt-3">
            <button type="button" onClick={() => setInspectOpen(false)} className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-medium">
              Cancel
            </button>
            <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] px-4 py-2 text-xs font-medium text-[var(--primary-foreground)]">
              <CheckCircle2 className="h-4 w-4" /> Submit Inspection
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export function WastagePage() {
  return (
    <ErpCrudModule
      title="Rejected Units & Manufacturing Wastage"
      subtitle="Track defective LED modules, SMD solder bridges, rework recovery & scrap valuation"
      endpoint="/wastage"
      moduleKey="wastage"
      entityLabel="Wastage Ticket"
      searchKeys={['ticket_number', 'item_name', 'defect_type', 'source_ref']}
      filterKey="status"
      filterOptions={['Open', 'Reworked', 'Scrapped']}
      kpis={[
        { label: 'Tickets', compute: (r) => String(r.length) },
        { label: 'Open Rework', compute: (r) => String(r.filter((x) => x.status === 'Open').length) },
        { label: 'Rejected Units', compute: (r) => String(r.reduce((s, x) => s + Number(x.qty || 0), 0)) },
        { label: 'Estimated Loss', compute: (r) => formatCompactCurrency(r.reduce((s, x) => s + Number(x.estimated_loss || 0), 0)) },
      ]}
      columns={[
        { key: 'ticket_number', label: 'Ticket #', render: (r) => <span className="font-mono text-xs font-semibold">{String(r.ticket_number)}</span> },
        { key: 'item_name', label: 'Item / Module' },
        { key: 'source_ref', label: 'Source Ref' },
        { key: 'qty', label: 'Qty', align: 'right' },
        { key: 'defect_type', label: 'Defect Reason' },
        { key: 'disposition', label: 'Disposition' },
        { key: 'estimated_loss', label: 'Est. Loss', align: 'right', render: (r) => formatCurrency(Number(r.estimated_loss)) },
        {
          key: 'status',
          label: 'Status',
          render: (r) => (
            <StatusTag tone={r.status === 'Reworked' ? 'success' : r.status === 'Open' ? 'warning' : 'danger'}>
              {String(r.status)}
            </StatusTag>
          ),
        },
      ]}
      fields={[
        { key: 'item_name', label: 'Affected LED Module / Component', type: 'text', required: true },
        { key: 'source_type', label: 'Origin Stage', type: 'text', defaultValue: 'SMT Line' },
        { key: 'source_ref', label: 'Reference Batch / QC #', type: 'text', defaultValue: 'MO-2026' },
        { key: 'qty', label: 'Rejected Quantity', type: 'number', required: true, defaultValue: 1 },
        { key: 'defect_type', label: 'Defect Type', type: 'text', required: true },
        {
          key: 'disposition',
          label: 'Disposition',
          type: 'select',
          defaultValue: 'Rework',
          options: [
            { label: 'Rework', value: 'Rework' },
            { label: 'Component Salvage', value: 'Component Salvage' },
            { label: 'Write-off Scrap', value: 'Write-off Scrap' },
          ],
        },
        { key: 'estimated_loss', label: 'Estimated Loss (PKR)', type: 'number', defaultValue: 5000 },
        {
          key: 'status',
          label: 'Ticket Status',
          type: 'select',
          defaultValue: 'Open',
          options: [
            { label: 'Open', value: 'Open' },
            { label: 'Reworked', value: 'Reworked' },
            { label: 'Scrapped', value: 'Scrapped' },
          ],
        },
      ]}
    />
  );
}
