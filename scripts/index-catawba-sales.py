import csv
import json
import sys
from datetime import date, timedelta
from pathlib import Path

cutoff = (date.today() - timedelta(days=730)).isoformat()
records = {}
with open(sys.argv[1], encoding="utf-8-sig", errors="replace", newline="") as handle:
    rows = csv.reader(handle)
    fields = [field.strip() for field in next(rows)]
    for row in rows:
        if len(row) != len(fields):
            continue
        item = dict(zip(fields, (value.strip() for value in row)))
        if item["Sale Validity"] != "VALID SALE" or item["Sale Date"] < cutoff:
            continue
        try:
            sold = date.fromisoformat(item["Sale Date"]).isoformat()
            price = float(item["Sale Amount"])
            acres = float(item["Acerage"])
            land = float(item["Building Value"]) == 0
        except ValueError:
            continue
        zip_code = item["Parcel Zip"][:5]
        if not zip_code.isdigit() or len(zip_code) != 5 or not (0 < price < 1e10 and 0 < acres < 1e6):
            continue
        parcel = item["Parcel ID"]
        key = (parcel, sold, price)
        records[key] = {"parcel": parcel, "address": item["Parcel Address"], "zip": zip_code,
                        "sold": sold, "price": price, "acres": acres, "land": land}

target = Path(sys.argv[2])
temporary = target.with_suffix(".tmp")
temporary.write_text(json.dumps(list(records.values()), separators=(",", ":")))
temporary.replace(target)
print(f"Indexed {len(records)} county-validated sales")
