"""One-time converter: "Stock In Hand" .xls report -> public/products.json

Usage (from the project folder):
    pip install python-calamine
    python scripts/convert_products.py
    python scripts/convert_products.py "path/to/other report.xls"

The workbook is opened read-only and is never modified.
Only public-safe fields are written: name, category, class, sale price, pack unit.
Purchase price, stock value and supplier are deliberately left out.
"""
import json
import re
import sys
from pathlib import Path

from python_calamine import CalamineWorkbook

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_SOURCE = ROOT / "data-source" / "STOCK AND HAND REPORT (1).xls"
OUTPUT = ROOT / "public" / "products.json"

TEST_SUPPLIERS = {".."}
PLACEHOLDER_CLASS = "default class"


def norm_header(value):
    return re.sub(r"\s+", " ", str(value)).strip().lower().rstrip(".")


def text(value):
    """Cell -> trimmed text. Whole-number floats lose the '.0' (never scientific notation)."""
    if value is None:
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return re.sub(r"\s+", " ", str(value)).strip()


def number(value):
    """Cell -> number, or None when missing or 0 (0 means 'not entered')."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    if value <= 0:
        return None
    value = round(float(value), 2)
    return int(value) if value.is_integer() else value


def label(value):
    """Category/class text, or '' when it is only punctuation like '..'."""
    s = text(value)
    return s if re.search(r"[A-Za-z0-9]", s) else ""


def main():
    source = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_SOURCE
    if not source.exists():
        sys.exit(f"Workbook not found: {source}")

    workbook = CalamineWorkbook.from_path(str(source))
    sheet_name = workbook.sheet_names[0]
    rows = workbook.get_sheet_by_name(sheet_name).to_python(skip_empty_area=False)

    # Find the header row and the column of each header we need.
    header_idx, cols = None, {}
    for i, row in enumerate(rows[:40]):
        found = {norm_header(v): j for j, v in enumerate(row) if isinstance(v, str) and v.strip()}
        if "alias name" in found and "item name" in found:
            header_idx, cols = i, found
            break
    if header_idx is None:
        sys.exit("Could not find the header row (looking for 'Alias Name' and 'Item Name').")

    wanted = {
        "barcode": "alias name",
        "name": "item name",
        "cat": "item category",
        "cls": "item class",
        "price": "sale price",
        "pack": "pack unit",
    }
    missing = [h for h in wanted.values() if h not in cols]
    if missing:
        sys.exit(f"Missing expected columns: {missing}")
    col = {field: cols[header] for field, header in wanted.items()}

    def cell(row, field):
        j = col[field]
        return row[j] if j < len(row) else ""

    counts = dict(headings=0, totals=0, blank_rows=0, product_rows=0, test=0,
                  blank_barcode=0, invalid_barcode=0, no_price=0)
    invalid, by_barcode, supplier = [], {}, ""

    for i, row in enumerate(rows[header_idx + 1:], start=header_idx + 2):  # i = Excel row number
        filled = [(j, v) for j, v in enumerate(row) if v not in ("", None)]
        if not filled:
            counts["blank_rows"] += 1
            continue
        if any(isinstance(v, str) and "total:" in v.lower() for _, v in filled):
            counts["totals"] += 1
            continue
        if len(filled) == 1 and isinstance(filled[0][1], str):
            supplier = filled[0][1].strip()
            counts["headings"] += 1
            continue

        counts["product_rows"] += 1
        if supplier in TEST_SUPPLIERS:
            counts["test"] += 1
            continue

        barcode, name = text(cell(row, "barcode")), text(cell(row, "name"))
        if not barcode:
            counts["blank_barcode"] += 1
            continue
        if not re.search(r"[A-Za-z0-9]", barcode):  # e.g. "...", ";", "------"
            counts["invalid_barcode"] += 1
            invalid.append((i, barcode, name))
            continue

        product = {"name": name}
        if label(cell(row, "cat")):
            product["cat"] = label(cell(row, "cat"))
        cls = label(cell(row, "cls"))
        if cls and cls.lower() != PLACEHOLDER_CLASS:
            product["cls"] = cls
        price = number(cell(row, "price"))
        if price is None:
            counts["no_price"] += 1
        else:
            product["price"] = price
        pack = number(cell(row, "pack"))
        if pack is not None:
            product["pack"] = pack
        by_barcode.setdefault(barcode, []).append((i, product))

    products, duplicates, same_repeat = {}, [], 0
    for barcode, entries in by_barcode.items():
        if len({p["name"].lower() for _, p in entries}) > 1:
            duplicates.append((barcode, [(i, p["name"]) for i, p in entries]))
            continue
        same_repeat += len(entries) - 1
        products[barcode] = entries[0][1]

    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(products, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(f"Source: {source.name}  (sheet '{sheet_name}', {len(rows)} rows, headers on row {header_idx + 1})")
    print(f"Supplier heading rows skipped : {counts['headings']}")
    print(f"Total rows skipped            : {counts['totals']}")
    print(f"Blank rows skipped            : {counts['blank_rows']}")
    print(f"Product rows found            : {counts['product_rows']}")
    print(f"  test group '..' skipped     : {counts['test']}")
    print(f"  blank barcode skipped       : {counts['blank_barcode']}")
    print(f"  unusable barcode skipped    : {counts['invalid_barcode']}")
    for i, barcode, name in invalid:
        print(f"      row {i}: barcode {barcode!r}  {name}")
    print(f"  conflicting barcodes skipped: {len(duplicates)} barcodes, "
          f"{sum(len(e) for _, e in duplicates)} rows")
    for barcode, entries in duplicates:
        print(f"      {barcode}: {entries}")
    print(f"  identical repeats merged    : {same_repeat}")
    print(f"Products written              : {len(products)}")
    print(f"  without a sale price        : {sum(1 for p in products.values() if 'price' not in p)}")
    print(f"  barcodes starting with 0    : {sum(1 for b in products if b.startswith('0'))}")
    print(f"Output: {OUTPUT}  ({OUTPUT.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
