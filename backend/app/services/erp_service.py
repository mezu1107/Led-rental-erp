import random
from typing import Any
from app.exceptions.handlers import DomainValidationError
from app.repositories.erp_repository import ErpRepository
from app.utils.helpers import gen_id, now_stamp, today_iso


class ErpService:
    def __init__(self, repo: ErpRepository):
        self.repo = repo

    def log_audit(self, actor: dict[str, str], module: str, action: str, details: str) -> None:
        self.repo.audit_logs.insert({
            "id": gen_id("AUD"),
            "timestamp": now_stamp(),
            "actor_name": actor.get("name", "System"),
            "actor_role": actor.get("role", "System"),
            "module": module,
            "action": action,
            "details": details,
        })

    def get_dashboard_summary(self) -> dict[str, Any]:
        products = self.repo.products.list_all()
        materials = self.repo.raw_materials.list_all()
        suppliers = self.repo.suppliers.list_all()
        customers = self.repo.customers.list_all()
        pos = self.repo.purchase_orders.list_all()
        sos = self.repo.sales_orders.list_all()
        mos = self.repo.manufacturing_orders.list_all()
        wos = self.repo.work_orders.list_all()
        qcs = self.repo.qc_inspections.list_all()
        wastes = self.repo.wastage_logs.list_all()
        invoices = self.repo.invoices.list_all()
        pos_sales = self.repo.pos_sales.list_all()
        expenses = self.repo.expenses.list_all()

        low_products = [p for p in products if p["finished_stock"] <= p["reorder_level"]]
        low_materials = [m for m in materials if float(m["qty_on_hand"]) <= float(m["reorder_level"])]

        inspected_total = sum(int(q["inspected_qty"]) for q in qcs)
        passed_total = sum(int(q["passed_qty"]) for q in qcs)
        rejected_total = sum(int(q["rejected_qty"]) for q in qcs)

        total_revenue = sum(float(i["total_amount"]) for i in invoices) + sum(float(s["total_amount"]) for s in pos_sales)
        total_expenses = sum(float(e["amount"]) for e in expenses)
        pending_payments = sum(max(0.0, float(i["total_amount"]) - float(i["paid_amount"])) for i in invoices)
        avg_progress = round(sum(int(w["progress_pct"]) for w in wos) / len(wos)) if wos else 0

        return {
            "kpis": {
                "totalProducts": len(products),
                "totalRawMaterials": len(materials),
                "availableStock": sum(int(p["finished_stock"]) for p in products),
                "lowStockAlerts": len(low_products) + len(low_materials),
                "totalSuppliers": len(suppliers),
                "totalCustomers": len(customers),
                "activePurchaseOrders": len([p for p in pos if p["status"] not in ("Received", "Cancelled")]),
                "pendingSalesOrders": len([s for s in sos if s["status"] in ("Draft", "Confirmed", "In Production")]),
                "productionOrders": len(mos),
                "productionProgress": avg_progress,
                "completedManufacturingOrders": len([m for m in mos if m["status"] == "Completed"]),
                "qcPassRate": round((passed_total / inspected_total) * 100, 1) if inspected_total else 100.0,
                "rejectedUnits": sum(int(w["qty"]) for w in wastes),
                "totalRevenue": total_revenue,
                "totalExpenses": total_expenses,
                "outstandingInvoices": len([i for i in invoices if i["status"] != "Paid"]),
                "pendingPayments": pending_payments,
            },
            "alerts": {
                "lowStockProducts": low_products,
                "lowStockMaterials": low_materials,
            },
            "recentOrders": sos[:6],
            "recentMos": mos[:6],
        }

    def start_manufacturing_order(self, mo_id: str, actor: dict[str, str]) -> dict[str, Any]:
        mo = self.repo.manufacturing_orders.get_by_id(mo_id)
        if not mo:
            raise DomainValidationError("Manufacturing order not found", 404)
        if not mo.get("materials_consumed"):
            bom_lines = self.repo.find_bom_for_product(mo["product_id"])
            for line in bom_lines:
                rm = self.repo.raw_materials.get_by_id(line["raw_material_id"])
                needed = float(line["qty_per_unit"]) * int(mo["quantity"])
                if not rm or float(rm["qty_on_hand"]) < needed:
                    raise DomainValidationError(f"Insufficient raw material for {line['raw_material_id']}")
            for line in bom_lines:
                rm = self.repo.raw_materials.get_by_id(line["raw_material_id"])
                needed = float(line["qty_per_unit"]) * int(mo["quantity"])
                next_qty = float(rm["qty_on_hand"]) - needed
                next_status = "Low Stock" if next_qty <= float(rm["reorder_level"]) else "In Stock"
                self.repo.raw_materials.update(rm["id"], {"qty_on_hand": next_qty, "status": next_status})
                self.repo.stock_movements.insert({
                    "id": gen_id("MOV"),
                    "movement_date": today_iso(),
                    "ref_code": mo["mo_number"],
                    "item_type": "Raw Material",
                    "item_id": rm["id"],
                    "item_name": rm["name"],
                    "movement_type": "CONSUMPTION",
                    "qty": needed,
                    "balance_after": next_qty,
                    "actor": actor.get("name", "Production"),
                    "notes": f"BOM issue for {mo['mo_number']}",
                })
        updated = self.repo.manufacturing_orders.update(mo_id, {"status": "In Progress", "materials_consumed": True})
        self.log_audit(actor, "Manufacturing Orders", f"Started {mo['mo_number']}", "BOM materials consumed")
        return updated or mo

    def record_qc_inspection(self, payload: dict[str, Any], actor: dict[str, str]) -> dict[str, Any]:
        mo = self.repo.manufacturing_orders.get_by_id(payload["mo_id"])
        if not mo:
            raise DomainValidationError("Manufacturing order not found", 404)
        passed = int(payload["passed_qty"])
        rejected = int(payload["rejected_qty"])
        qc_id = gen_id("QC")
        qc_number = f"QC-2026-{random.randint(420, 990)}"
        status_label = "Passed" if rejected == 0 else ("Passed with Notes" if passed > 0 else "Failed")
        qc_row = self.repo.qc_inspections.insert({
            "id": qc_id,
            "qc_number": qc_number,
            "mo_id": mo["id"],
            "mo_number": mo["mo_number"],
            "product_id": mo["product_id"],
            "product_name": mo["product_name"],
            "inspector": payload.get("inspector", actor.get("name", "QC")),
            "inspected_qty": max(passed + rejected, int(payload["inspected_qty"])),
            "passed_qty": passed,
            "rejected_qty": rejected,
            "dead_pixel_pass": bool(payload.get("dead_pixel_pass", True)),
            "color_uniformity_pass": bool(payload.get("color_uniformity_pass", True)),
            "burn_in_72h_pass": bool(payload.get("burn_in_72h_pass", True)),
            "ip_seal_pass": bool(payload.get("ip_seal_pass", True)),
            "status": status_label,
            "notes": payload.get("notes", ""),
            "inspected_at": now_stamp(),
        })
        if passed > 0:
            prod = self.repo.products.get_by_id(mo["product_id"])
            if prod:
                next_stock = int(prod["finished_stock"]) + passed
                next_status = "Low Stock" if next_stock <= int(prod["reorder_level"]) else "Active"
                self.repo.products.update(prod["id"], {"finished_stock": next_stock, "status": next_status})
                self.repo.stock_movements.insert({
                    "id": gen_id("MOV"),
                    "movement_date": today_iso(),
                    "ref_code": qc_number,
                    "item_type": "Finished Good",
                    "item_id": prod["id"],
                    "item_name": prod["name"],
                    "movement_type": "PRODUCTION_IN",
                    "qty": passed,
                    "balance_after": next_stock,
                    "actor": qc_row["inspector"],
                    "notes": f"QC pass release from {mo['mo_number']}",
                })
        next_done = int(mo["completed_qty"]) + passed
        next_rej = int(mo["rejected_qty"]) + rejected
        mo_status = "Completed" if next_done + next_rej >= int(mo["quantity"]) else "In Progress"
        self.repo.manufacturing_orders.update(mo["id"], {"completed_qty": next_done, "rejected_qty": next_rej, "status": mo_status})
        if rejected > 0:
            self.repo.wastage_logs.insert({
                "id": gen_id("WST"),
                "ticket_number": f"WST-{random.randint(350, 990)}",
                "item_name": mo["product_name"],
                "source_type": "QC Inspection",
                "source_ref": qc_number,
                "qty": rejected,
                "defect_type": payload.get("defect_type", "Dead Pixel / Calibration Fail"),
                "disposition": "Rework",
                "estimated_loss": rejected * 15000,
                "reported_by": qc_row["inspector"],
                "status": "Open",
                "created_at": today_iso(),
            })
        self.log_audit(actor, "Quality Control", f"Recorded {qc_number}", f"Passed {passed}, Rejected {rejected}")
        return qc_row

    def receive_purchase_order(self, po_id: str, actor: dict[str, str]) -> dict[str, Any]:
        po = self.repo.purchase_orders.get_by_id(po_id)
        if not po:
            raise DomainValidationError("Purchase order not found", 404)
        if po["status"] == "Received":
            raise DomainValidationError("Purchase order already received")
        rm = self.repo.raw_materials.get_by_id(po["raw_material_id"])
        if rm:
            next_qty = float(rm["qty_on_hand"]) + float(po["qty"])
            next_status = "Low Stock" if next_qty <= float(rm["reorder_level"]) else "In Stock"
            self.repo.raw_materials.update(rm["id"], {"qty_on_hand": next_qty, "status": next_status})
            self.repo.stock_movements.insert({
                "id": gen_id("MOV"),
                "movement_date": today_iso(),
                "ref_code": po["po_number"],
                "item_type": "Raw Material",
                "item_id": rm["id"],
                "item_name": rm["name"],
                "movement_type": "PURCHASE_IN",
                "qty": po["qty"],
                "balance_after": next_qty,
                "actor": actor.get("name", "Warehouse"),
                "notes": f"GRN received from {po['supplier_name']}",
            })
        sup = self.repo.suppliers.get_by_id(po["supplier_id"])
        if sup:
            self.repo.suppliers.update(sup["id"], {"payable_balance": float(sup["payable_balance"]) + float(po["total_amount"])})
        updated = self.repo.purchase_orders.update(po_id, {"status": "Received"})
        self.log_audit(actor, "Purchase Orders", f"Received {po['po_number']}", f"Added {po['qty']} × {po['raw_material_name']}")
        return updated or po

    def dispatch_sales_order(self, so_id: str, actor: dict[str, str]) -> dict[str, Any]:
        so = self.repo.sales_orders.get_by_id(so_id)
        if not so:
            raise DomainValidationError("Sales order not found", 404)
        if so["status"] in ("Dispatched", "Delivered"):
            raise DomainValidationError("Sales order already dispatched")
        prod = self.repo.products.get_by_id(so["product_id"])
        if not prod or int(prod["finished_stock"]) < int(so["qty"]):
            raise DomainValidationError("Insufficient finished goods stock to dispatch")
        next_stock = int(prod["finished_stock"]) - int(so["qty"])
        next_status = "Low Stock" if next_stock <= int(prod["reorder_level"]) else "Active"
        self.repo.products.update(prod["id"], {"finished_stock": next_stock, "status": next_status})
        self.repo.stock_movements.insert({
            "id": gen_id("MOV"),
            "movement_date": today_iso(),
            "ref_code": so["so_number"],
            "item_type": "Finished Good",
            "item_id": prod["id"],
            "item_name": prod["name"],
            "movement_type": "SALES_OUT",
            "qty": so["qty"],
            "balance_after": next_stock,
            "actor": actor.get("name", "Dispatch"),
            "notes": f"Dispatched to {so['customer_name']}",
        })
        updated = self.repo.sales_orders.update(so_id, {"status": "Dispatched"})
        self.repo.invoices.insert({
            "id": gen_id("INV"),
            "invoice_number": f"INV-2026-{random.randint(910, 999)}",
            "so_id": so["id"],
            "customer_id": so["customer_id"],
            "customer_name": so["customer_name"],
            "issue_date": today_iso(),
            "due_date": so["delivery_date"],
            "total_amount": so["total_amount"],
            "paid_amount": 0,
            "status": "Unpaid",
        })
        cust = self.repo.customers.get_by_id(so["customer_id"])
        if cust:
            self.repo.customers.update(cust["id"], {"outstanding_balance": float(cust["outstanding_balance"]) + float(so["total_amount"])})
        self.log_audit(actor, "Sales Orders", f"Dispatched {so['so_number']}", f"Deducted {so['qty']} units & generated invoice")
        return updated or so
