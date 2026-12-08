import io
import os

from django.conf import settings
from django.core.files.uploadedfile import InMemoryUploadedFile
from PIL import Image, UnidentifiedImageError
from rest_framework.exceptions import ValidationError

ALLOWED = {
    ".pdf": "application/pdf",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".webp": "image/webp",
}
MAX_IMAGE_SIDE = 2400


def validate_and_prepare(upload):
    """Check extension, size and content; downscale oversized images. Returns (file, content_type)."""
    ext = os.path.splitext(upload.name)[1].lower()
    if ext not in ALLOWED:
        raise ValidationError({"file": "Only PDF, JPG, PNG or WEBP files are allowed."})
    limit = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    if upload.size > limit:
        raise ValidationError({"file": f"File is too large. Maximum size is {settings.MAX_UPLOAD_SIZE_MB} MB."})

    if ext == ".pdf":
        head = upload.read(5)
        upload.seek(0)
        if head != b"%PDF-":
            raise ValidationError({"file": "The file is not a valid PDF."})
        return upload, ALLOWED[ext]

    try:
        img = Image.open(upload)
        img.verify()
        upload.seek(0)
        img = Image.open(upload)
    except (UnidentifiedImageError, OSError, SyntaxError):
        raise ValidationError({"file": "The file is not a valid image."})

    if max(img.size) <= MAX_IMAGE_SIDE:
        upload.seek(0)
        return upload, ALLOWED[ext]

    # downscale large phone photos to save storage while keeping documents legible
    fmt = {"image/jpeg": "JPEG", "image/png": "PNG", "image/webp": "WEBP"}[ALLOWED[ext]]
    img.thumbnail((MAX_IMAGE_SIDE, MAX_IMAGE_SIDE))
    if fmt == "JPEG" and img.mode not in ("RGB", "L"):
        img = img.convert("RGB")
    buf = io.BytesIO()
    img.save(buf, format=fmt, quality=85, optimize=True)
    buf.seek(0)
    out = InMemoryUploadedFile(buf, "file", upload.name, ALLOWED[ext], buf.getbuffer().nbytes, None)
    return out, ALLOWED[ext]
