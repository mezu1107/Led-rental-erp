from pydantic import BaseModel, EmailStr, Field


class ClaimAdminRequest(BaseModel):
    password: str = Field(min_length=6)
    name: str | None = None
    email: EmailStr | None = None


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class CategoryPayload(BaseModel):
    name: str
    pitch_range: str = "P2.5"
    ip_rating: str = "IP30"
    driver_ic: str = "MBI5252"
    cabinet_standard: str = "500×500mm"
    description: str = ""
    status: str = "Active"


class ProductPayload(BaseModel):
    sku: str
    name: str
    category_id: str
    pitch: str = "P2.5"
    brightness_nits: int = 1100
    refresh_rate_hz: int = 3840
    resolution: str = "200×200 px"
    cabinet_size: str = "500×500mm"
    unit_price: float = Field(ge=0)
    manufacturing_cost: float = Field(ge=0)
    finished_stock: int = Field(ge=0, default=0)
    reorder_level: int = Field(ge=1, default=20)
    status: str = "Active"
    image_url: str = ""


class RawMaterialPayload(BaseModel):
    sku: str
    name: str
    category: str = "LED Diodes"
    unit: str = "pcs"
    qty_on_hand: float = Field(ge=0, default=0)
    reorder_level: float = Field(ge=1, default=25)
    unit_cost: float = Field(ge=0, default=0)
    warehouse_bin: str = "BIN-A01"
    supplier_id: str | None = None


class BomItemPayload(BaseModel):
    product_id: str
    raw_material_id: str
    qty_per_unit: float = Field(gt=0)
    scrap_factor_pct: float = Field(ge=0, default=0)
    notes: str = ""


class WorkstationPayload(BaseModel):
    code: str
    name: str
    stage_type: str = "SMT Assembly"
    capacity_per_day: int = Field(ge=1, default=50)
    supervisor: str = "Usman Tariq"
    status: str = "Operational"


class ManufacturingOrderPayload(BaseModel):
    product_id: str
    quantity: int = Field(ge=1)
    workstation_id: str = "WS-01"
    priority: str = "Normal"
    start_date: str | None = None
    due_date: str | None = None
    status: str = "Planned"
    notes: str = ""


class WorkOrderPayload(BaseModel):
    mo_id: str
    stage_name: str = "SMT Assembly"
    workstation_id: str = "WS-01"
    assigned_operator: str = "Usman Tariq"
    target_qty: int = Field(ge=1)
    completed_qty: int = Field(ge=0, default=0)
    status: str = "Active"


class QcInspectionPayload(BaseModel):
    mo_id: str
    inspector: str = "Ayesha Siddiqui"
    inspected_qty: int = Field(ge=1)
    passed_qty: int = Field(ge=0)
    rejected_qty: int = Field(ge=0)
    dead_pixel_pass: bool = True
    color_uniformity_pass: bool = True
    burn_in_72h_pass: bool = True
    ip_seal_pass: bool = True
    defect_type: str = "Dead Pixel / Calibration Fail"
    notes: str = ""


class WastagePayload(BaseModel):
    item_name: str
    source_type: str = "Production Line"
    source_ref: str = "MANUAL"
    qty: int = Field(ge=1)
    defect_type: str = "Dead LEDs"
    disposition: str = "Rework"
    estimated_loss: float = Field(ge=0, default=0)
    reported_by: str = "Operator"
    status: str = "Open"


class WarehouseAdjustPayload(BaseModel):
    item_type: str
    item_id: str
    adjustment_type: str
    qty: float = Field(gt=0)
    ref_code: str | None = None
    notes: str | None = None


class SupplierPayload(BaseModel):
    name: str
    contact_person: str = ""
    phone: str = ""
    email: str = ""
    category: str = "Electronics"
    rating: float = Field(ge=1, le=5, default=4.5)
    payable_balance: float = Field(ge=0, default=0)
    status: str = "Active"


class PurchaseOrderPayload(BaseModel):
    supplier_id: str
    raw_material_id: str
    qty: float = Field(gt=0)
    unit_cost: float = Field(ge=0)
    expected_date: str | None = None


class CustomerPayload(BaseModel):
    name: str
    company_type: str = "Corporate"
    contact_person: str = ""
    phone: str = ""
    email: str = ""
    city: str = ""
    credit_limit: float = Field(ge=0, default=1000000)
    outstanding_balance: float = Field(ge=0, default=0)
    status: str = "Active"


class QuotationPayload(BaseModel):
    customer_id: str
    product_id: str
    qty: int = Field(ge=1)
    sq_ft: float = Field(ge=1, default=100)
    unit_price: float = Field(ge=0)
    controller_fee: float = Field(ge=0, default=0)
    installation_fee: float = Field(ge=0, default=0)
    discount: float = Field(ge=0, default=0)
    valid_until: str | None = None
    notes: str = ""


class SalesOrderPayload(BaseModel):
    customer_id: str
    product_id: str
    qty: int = Field(ge=1)
    unit_price: float = Field(ge=0)
    delivery_date: str | None = None
    status: str = "Confirmed"
    notes: str = ""


class PosCartLine(BaseModel):
    product_id: str
    qty: int = Field(ge=1)


class PosCheckoutPayload(BaseModel):
    customer_name: str = "Walk-in Integrator"
    discount: float = Field(ge=0, default=0)
    payment_method: str = "Bank Transfer"
    items: list[PosCartLine]


class InvoicePayload(BaseModel):
    customer_id: str
    so_id: str = "DIRECT"
    due_date: str | None = None
    total_amount: float = Field(gt=0)
    paid_amount: float = Field(ge=0, default=0)


class PaymentPayload(BaseModel):
    amount: float = Field(gt=0)
    method: str = "Bank Transfer"
    reference_no: str = "TXN-REF"


class ExpensePayload(BaseModel):
    category: str
    description: str
    amount: float = Field(gt=0)
    expense_date: str | None = None
    vendor_or_payee: str = ""
    payment_status: str = "Paid"
    approved_by: str = "Admin"


class EmployeePayload(BaseModel):
    name: str
    role_title: str = "SMT Operator"
    department: str = "SMT & Assembly"
    workstation_id: str | None = None
    shift: str = "Morning (08:00–16:00)"
    phone: str = ""
    monthly_salary: float = Field(ge=0, default=85000)
    overtime_allowance: float = Field(ge=0, default=0)
    attendance_status: str = "On Duty"


class CreateUserPayload(BaseModel):
    name: str
    email: EmailStr
    role: str = "Production Manager"
    password: str = Field(min_length=6)


class UpdateUserPayload(BaseModel):
    name: str | None = None
    role: str | None = None
    status: str | None = None
