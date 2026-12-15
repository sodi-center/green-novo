"""Общая безопасная обработка загружаемых изображений."""
import warnings
from dataclasses import dataclass
from io import BytesIO
from uuid import uuid4

from django.core.files.base import ContentFile
from PIL import Image, ImageOps, UnidentifiedImageError

MAX_IMAGE_UPLOAD_SIZE = 10 * 1024 * 1024
ALLOWED_IMAGE_FORMATS = ("JPEG", "PNG", "WEBP")
IMAGE_EXTENSIONS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}
INVALID_IMAGE_MESSAGE = "Загрузите корректное изображение JPEG, PNG или WebP."


class ImageUploadError(Exception):
    """Загруженный файл не прошёл проверку изображения."""


@dataclass(frozen=True)
class SanitizedImageUpload:
    """Перекодированное изображение и, при необходимости, его превью."""

    file: ContentFile
    thumbnail: ContentFile | None = None


def sanitize_image_upload(uploaded_file, *, with_thumbnail=False) -> SanitizedImageUpload:
    """Проверить изображение и пересохранить его без EXIF и скрытых метаданных.

    Перекодирование через Pillow одновременно применяет ориентацию из EXIF,
    отбрасывает GPS/служебные метаданные и не даёт спрятать посторонние данные
    в неиспользуемых участках исходного файла.
    """
    if uploaded_file.size > MAX_IMAGE_UPLOAD_SIZE:
        raise ImageUploadError("Размер фото не должен превышать 10 МБ.")

    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            uploaded_file.seek(0)
            with Image.open(uploaded_file) as source:
                image_format = source.format
                if image_format not in ALLOWED_IMAGE_FORMATS:
                    raise ImageUploadError("Допустимы только JPEG, PNG и WebP.")
                source.verify()

            uploaded_file.seek(0)
            with Image.open(uploaded_file) as source:
                source.load()
                image = ImageOps.exif_transpose(source).convert(
                    "RGB" if image_format == "JPEG" else "RGBA",
                )
                image.info.clear()
                original = BytesIO()
                image.save(original, format=image_format)

                thumbnail_content = None
                if with_thumbnail:
                    image.thumbnail((400, 400), Image.Resampling.LANCZOS)
                    thumbnail_content = BytesIO()
                    image.save(thumbnail_content, format="PNG")
    except ImageUploadError:
        raise
    except (
        UnidentifiedImageError, OSError, ValueError, SyntaxError,
        Image.DecompressionBombError, Image.DecompressionBombWarning,
    ) as exc:
        raise ImageUploadError(INVALID_IMAGE_MESSAGE) from exc

    name = uuid4().hex
    extension = IMAGE_EXTENSIONS[image_format]
    thumbnail = None
    if thumbnail_content is not None:
        thumbnail = ContentFile(thumbnail_content.getvalue(), name=f"{name}.png")
    return SanitizedImageUpload(
        file=ContentFile(original.getvalue(), name=f"{name}.{extension}"),
        thumbnail=thumbnail,
    )
