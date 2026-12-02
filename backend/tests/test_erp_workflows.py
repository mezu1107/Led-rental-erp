from unittest.mock import MagicMock
from app.services.erp_service import ErpService


def test_start_manufacturing_order_consumes_bom_materials():
    repo = MagicMock()
    repo.manufacturing_orders.get_by_id.return_value = {
        "id": "MO-01",
        "mo_number": "MO-2026-101",
        "product_id": "PRD-01",
        "quantity": 10,
        "materials_consumed": False,
    }
    repo.find_bom_for_product.return_value = [
        {"raw_material_id": "RM-04", "qty_per_unit": 1}
    ]
    repo.raw_materials.get_by_id.return_value = {
        "id": "RM-04",
        "name": "NovaStar A8s",
        "qty_on_hand": 25,
        "reorder_level": 5,
    }
    repo.manufacturing_orders.update.return_value = {"id": "MO-01", "status": "In Progress"}

    service = ErpService(repo)
    result = service.start_manufacturing_order("MO-01", {"name": "Usman Tariq", "role": "Production Manager"})

    assert result["status"] == "In Progress"
    repo.raw_materials.update.assert_called_once_with("RM-04", {"qty_on_hand": 15.0, "status": "In Stock"})
    repo.stock_movements.insert.assert_called_once()
    repo.audit_logs.insert.assert_called_once()


def test_qc_inspection_updates_finished_stock_and_logs_wastage():
    repo = MagicMock()
    repo.manufacturing_orders.get_by_id.return_value = {
        "id": "MO-02",
        "mo_number": "MO-2026-102",
        "product_id": "PRD-03",
        "product_name": "TitanWall P3.9",
        "quantity": 20,
        "completed_qty": 0,
        "rejected_qty": 0,
    }
    repo.products.get_by_id.return_value = {
        "id": "PRD-03",
        "name": "TitanWall P3.9",
        "finished_stock": 10,
        "reorder_level": 5,
    }
    repo.qc_inspections.insert.return_value = {"id": "QC-01", "inspector": "Ayesha Siddiqui"}

    service = ErpService(repo)
    service.record_qc_inspection(
        {"mo_id": "MO-02", "inspected_qty": 20, "passed_qty": 18, "rejected_qty": 2},
        {"name": "Ayesha Siddiqui", "role": "QC Inspector"},
    )

    repo.products.update.assert_called_once_with("PRD-03", {"finished_stock": 28, "status": "Active"})
    repo.wastage_logs.insert.assert_called_once()
