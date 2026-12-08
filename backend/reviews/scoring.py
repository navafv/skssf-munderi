from decimal import Decimal, ROUND_HALF_UP

from rest_framework.exceptions import ValidationError


CENT = Decimal("0.01")
ZERO = Decimal("0.00")


def calculate_points(snapshot, *, late, reviewer_points=None):
    settings = (snapshot or {}).get("settings", {})
    if (snapshot or {}).get("source") == "reviewer_award":
        if reviewer_points is None or reviewer_points < ZERO:
            raise ValidationError({"points": "Enter or confirm the points for this approval."})
        value = str(reviewer_points.quantize(CENT, rounding=ROUND_HALF_UP))
        return {"maximum": None, "base": value, "configured_deduction": str(ZERO),
                "deduction": str(ZERO), "final": value}
    mode = settings.get("mode") if settings.get("eligible") else None
    if mode == "reviewer":
        limit = Decimal(settings["max_points"])
        if reviewer_points is None or not ZERO <= reviewer_points <= limit:
            raise ValidationError({"points": f"Enter points between 0 and {limit}."})
        base = reviewer_points
    else:
        if reviewer_points is not None:
            raise ValidationError({"points": "This policy determines the award automatically."})
        limit = Decimal(settings["fixed_points"]) if mode == "fixed" else ZERO
        base = limit
    configured = Decimal(settings.get("late_deduction") or "0") if late and mode else ZERO
    deduction = min(configured, base)
    return {key: str(value.quantize(CENT, rounding=ROUND_HALF_UP)) for key, value in {
        "maximum": limit, "base": base, "configured_deduction": configured,
        "deduction": deduction, "final": base - deduction,
    }.items()}
