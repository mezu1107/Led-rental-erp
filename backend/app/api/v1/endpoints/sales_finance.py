import random
from fastapi import APIRouter, Depends, HTTPException, status
from supabase import Client
from app.core.permissions import ensure_permission
from app.database.dependencies import get_current_user, get_db
from app.repositories.erp_repository import ErpRepository
from app.schemas.erp import (
    CustomerPayload,
    ExpensePayload,
    InvoicePayload,
    PaymentPayload,
    PosCheckoutPayload,
    QuotationPayload,
    SalesOrderPayload,
)
from app.services.erp_service import ErpService
from app.utils.helpers import gen_id, now_stamp, today_iso

router = APIRouter(tags=["Sales & Finance"])


@router.get("/customers")
def list_customers(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).customers.list_all("id")


@router.post("/customers", status_code=status.HTTP_201_CREATED)
def create_customer(payload: CustomerPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "customers")
    return ErpRepository(client).customers.insert({"id": gen_id("CUS"), **payload.model_dump()})


@router.put("/customers/{cust_id}")
def update_customer(cust_id: str, payload: CustomerPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "customers")
    return ErpRepository(client).customers.update(cust_id, payload.model_dump())


@router.delete("/customers/{cust_id}")
def delete_customer(cust_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "customers")
    ErpRepository(client).customers.delete(cust_id)
    return {"deleted": cust_id}


@router.get("/quotations")
def list_quotations(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).quotations.list_all("id", desc=True)


@router.post("/quotations", status_code=status.HTTP_201_CREATED)
def create_quotation(payload: QuotationPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "quotations")
    repo = ErpRepository(client)
    cust = repo.customers.get_by_id(payload.customer_id)
    prod = repo.products.get_by_id(payload.product_id)
    if not cust or not prod:
        raise HTTPException(status_code=400, detail="Valid customer and product required")
    total = max(0.0, payload.qty * payload.unit_price + payload.controller_fee + payload.installation_fee - payload.discount)
    return repo.quotations.insert({
        "id": gen_id("QT"),
        "quote_number": f"QT-2026-{random.randint(720, 999)}",
        "customer_id": cust["id"],
        "customer_name": cust["name"],
        "product_id": prod["id"],
        "product_name": prod["name"],
        "qty": payload.qty,
        "sq_ft": payload.sq_ft,
        "unit_price": payload.unit_price,
        "controller_fee": payload.controller_fee,
        "installation_fee": payload.installation_fee,
        "discount": payload.discount,
        "total_amount": total,
        "valid_until": payload.valid_until or today_iso(),
        "status": "Sent",
        "notes": payload.notes,
    })


@router.post("/quotations/{qt_id}/convert", status_code=status.HTTP_201_CREATED)
def convert_quotation(qt_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "quotations")
    repo = ErpRepository(client)
    qt = repo.quotations.get_by_id(qt_id)
    if not qt:
        raise HTTPException(status_code=404, detail="Quotation not found")
    so_row = repo.sales_orders.insert({
        "id": gen_id("SO"),
        "so_number": f"SO-2026-{random.randint(520, 999)}",
        "customer_id": qt["customer_id"],
        "customer_name": qt["customer_name"],
        "product_id": qt["product_id"],
        "product_name": qt["product_name"],
        "qty": qt["qty"],
        "unit_price": qt["unit_price"],
        "total_amount": qt["total_amount"],
        "delivery_date": qt["valid_until"],
        "status": "Confirmed",
        "notes": f"Converted from {qt['quote_number']}",
        "created_at": today_iso(),
    })
    repo.quotations.update(qt_id, {"status": "Converted"})
    return so_row


@router.delete("/quotations/{qt_id}")
def delete_quotation(qt_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "quotations")
    ErpRepository(client).quotations.delete(qt_id)
    return {"deleted": qt_id}


@router.get("/sales-orders")
def list_sales_orders(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).sales_orders.list_all("created_at", desc=True)


@router.post("/sales-orders", status_code=status.HTTP_201_CREATED)
def create_sales_order(payload: SalesOrderPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "sales_orders")
    repo = ErpRepository(client)
    cust = repo.customers.get_by_id(payload.customer_id)
    prod = repo.products.get_by_id(payload.product_id)
    if not cust or not prod:
        raise HTTPException(status_code=400, detail="Valid customer and product required")
    return repo.sales_orders.insert({
        "id": gen_id("SO"),
        "so_number": f"SO-2026-{random.randint(520, 999)}",
        "customer_id": cust["id"],
        "customer_name": cust["name"],
        "product_id": prod["id"],
        "product_name": prod["name"],
        "qty": payload.qty,
        "unit_price": payload.unit_price,
        "total_amount": payload.qty * payload.unit_price,
        "delivery_date": payload.delivery_date or today_iso(),
        "status": payload.status,
        "notes": payload.notes,
        "created_at": today_iso(),
    })


@router.post("/sales-orders/{so_id}/dispatch")
def dispatch_so(so_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "sales_orders")
    return ErpService(ErpRepository(client)).dispatch_sales_order(so_id, user)


@router.delete("/sales-orders/{so_id}")
def delete_so(so_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "sales_orders")
    ErpRepository(client).sales_orders.delete(so_id)
    return {"deleted": so_id}


@router.get("/pos/sales")
def list_pos_sales(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).pos_sales.list_all("created_at", desc=True)


@router.post("/pos/checkout", status_code=status.HTTP_201_CREATED)
def pos_checkout(payload: PosCheckoutPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "pos")
    repo = ErpRepository(client)
    subtotal = 0.0
    items_out = []
    for line in payload.items:
        prod = repo.products.get_by_id(line.product_id)
        if not prod or int(prod["finished_stock"]) < line.qty:
            raise HTTPException(status_code=400, detail=f"Insufficient stock for {line.product_id}")
        next_stock = int(prod["finished_stock"]) - line.qty
        repo.products.update(prod["id"], {"finished_stock": next_stock})
        subtotal += float(prod["unit_price"]) * line.qty
        items_out.append({"productId": prod["id"], "name": prod["name"], "qty": line.qty, "unitPrice": prod["unit_price"]})
    tax = round(max(0.0, subtotal - payload.discount) * 0.16)
    total = max(0.0, subtotal - payload.discount) + tax
    return repo.pos_sales.insert({
        "id": gen_id("POS"),
        "receipt_number": f"CNTR-{random.randint(1050, 9999)}",
        "customer_name": payload.customer_name,
        "items_json": items_out,
        "subtotal": subtotal,
        "tax_amount": tax,
        "discount": payload.discount,
        "total_amount": total,
        "payment_method": payload.payment_method,
        "created_at": now_stamp(),
    })


@router.get("/invoices")
def list_invoices(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).invoices.list_all("issue_date", desc=True)


@router.post("/invoices", status_code=status.HTTP_201_CREATED)
def create_invoice(payload: InvoicePayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "invoices")
    repo = ErpRepository(client)
    cust = repo.customers.get_by_id(payload.customer_id)
    if not cust:
        raise HTTPException(status_code=400, detail="Customer not found")
    status_val = "Paid" if payload.paid_amount >= payload.total_amount else ("Partial" if payload.paid_amount > 0 else "Unpaid")
    return repo.invoices.insert({
        "id": gen_id("INV"),
        "invoice_number": f"INV-2026-{random.randint(910, 999)}",
        "so_id": payload.so_id,
        "customer_id": cust["id"],
        "customer_name": cust["name"],
        "issue_date": today_iso(),
        "due_date": payload.due_date or today_iso(),
        "total_amount": payload.total_amount,
        "paid_amount": payload.paid_amount,
        "status": status_val,
    })


@router.post("/invoices/{inv_id}/payments")
def record_payment(inv_id: str, payload: PaymentPayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "invoices")
    repo = ErpRepository(client)
    inv = repo.invoices.get_by_id(inv_id)
    if not inv:
        raise HTTPException(status_code=404, detail="Invoice not found")
    next_paid = min(float(inv["total_amount"]), float(inv["paid_amount"]) + payload.amount)
    next_status = "Paid" if next_paid >= float(inv["total_amount"]) else "Partial"
    repo.payments.insert({
        "id": gen_id("PAY"),
        "payment_number": f"RCPT-{random.randint(4500, 9999)}",
        "invoice_id": inv_id,
        "customer_name": inv["customer_name"],
        "amount": payload.amount,
        "method": payload.method,
        "reference_no": payload.reference_no,
        "paid_at": today_iso(),
    })
    return repo.invoices.update(inv_id, {"paid_amount": next_paid, "status": next_status})


@router.delete("/invoices/{inv_id}")
def delete_invoice(inv_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "invoices")
    ErpRepository(client).invoices.delete(inv_id)
    return {"deleted": inv_id}


@router.get("/payments")
def list_payments(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).payments.list_all("paid_at", desc=True)


@router.get("/expenses")
def list_expenses(_user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    return ErpRepository(client).expenses.list_all("expense_date", desc=True)


@router.post("/expenses", status_code=status.HTTP_201_CREATED)
def create_expense(payload: ExpensePayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "expenses")
    return ErpRepository(client).expenses.insert({
        "id": gen_id("EXP"),
        "expense_number": f"EXP-2026-{random.randint(310, 999)}",
        **payload.model_dump(),
        "expense_date": payload.expense_date or today_iso(),
    })


@router.put("/expenses/{exp_id}")
def update_expense(exp_id: str, payload: ExpensePayload, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "expenses")
    return ErpRepository(client).expenses.update(exp_id, payload.model_dump(exclude_none=True))


@router.delete("/expenses/{exp_id}")
def delete_expense(exp_id: str, user: dict[str, str] = Depends(get_current_user), client: Client = Depends(get_db)):
    ensure_permission(user["role"], "expenses")
    ErpRepository(client).expenses.delete(exp_id)
    return {"deleted": exp_id}
