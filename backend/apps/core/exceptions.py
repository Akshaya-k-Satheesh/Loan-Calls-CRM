"""Consistent error envelope: {"message": str, "code": str, "errors": {field: [msgs]}}."""
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import IntegrityError
from rest_framework import status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import exception_handler


class BusinessRuleError(ValidationError):
    """Raised when a request is well-formed but violates a business rule."""

    default_code = "business_rule"


def _first_message(data):
    if isinstance(data, list) and data:
        return _first_message(data[0])
    if isinstance(data, dict) and data:
        key, val = next(iter(data.items()))
        msg = _first_message(val)
        if key in ("non_field_errors", "detail"):
            return msg
        return f"{key.replace('_', ' ').capitalize()}: {msg}"
    return str(data)


def api_exception_handler(exc, context):
    if isinstance(exc, DjangoValidationError):
        exc = ValidationError(exc.message_dict if hasattr(exc, "message_dict") else exc.messages)
    if isinstance(exc, IntegrityError):
        return Response(
            {"message": "This record conflicts with existing data.", "code": "conflict", "errors": {}},
            status=status.HTTP_409_CONFLICT,
        )

    response = exception_handler(exc, context)
    if response is None:
        return None

    data = response.data
    code = getattr(exc, "default_code", "error")
    if isinstance(exc, ValidationError):
        errors = data if isinstance(data, dict) else {"non_field_errors": data}
        message = _first_message(data)
    else:
        errors = {}
        message = data.get("detail", str(data)) if isinstance(data, dict) else str(data)
        if hasattr(exc, "get_codes"):
            codes = exc.get_codes()
            code = codes if isinstance(codes, str) else code
    response.data = {"message": str(message), "code": code, "errors": errors}
    return response
