"""Keep the precise official input that failed in the staged refresh report."""
from contextlib import contextmanager
import csv
import json
import os
from pathlib import Path
import re
from zipfile import BadZipFile
from zlib import error as ZlibError

from openpyxl.utils.exceptions import InvalidFileException

from common.fetch import FetchError


def record_failures(error, failures):
    path = os.environ.get("NORTHWARD_SOURCE_FAILURE_REPORT")
    if path and not getattr(error, "_study_receipt_written", False):
        destination = Path(path)
        temporary = destination.with_suffix(".tmp")
        temporary.write_text(json.dumps(failures, ensure_ascii=False), encoding="utf-8")
        temporary.replace(destination)
        # Outer readers can also validate another source. Keep the innermost failure.
        error._study_receipt_written = True


def source_error(reason, *sources, detail=None):
    """Keep validation details local and identify every source involved in a disagreement."""
    error = ValueError(detail or reason)
    record_failures(error, [{"sourceId": source_id, "url": url, "reason": reason} for source_id, url in sources])
    return error


@contextmanager
def source_input(source_id, url, reason):
    """Wrap the publisher read or reconciliation, leaving local state outside the boundary."""
    try:
        yield
    except (OSError, EOFError, ValueError, LookupError, TypeError, AttributeError, RuntimeError,
            StopIteration, csv.Error, SyntaxError, BadZipFile, InvalidFileException, ZlibError) as error:
        ids = (source_id,) if isinstance(source_id, str) else source_id
        status = re.search(r"\bHTTP ([45]\d\d)\b", str(error)) if isinstance(error, FetchError) else None
        if status:
            publisher = "Statistics Canada" if ids[0].startswith("statcan-") else "The official source"
            reason = f"{publisher} returned HTTP {status[1]}."
        record_failures(error, [{"sourceId": sid, "url": url, "reason": reason} for sid in ids])
        raise
