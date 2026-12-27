"""Request-local workflow auditing, isolated across threads and async tasks."""
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field

from django.http import HttpRequest


@dataclass
class AuditRequestContext:
    request: HttpRequest
    activity_ids: list[int] = field(default_factory=list)
    active: bool = True


_current: ContextVar[AuditRequestContext | None] = ContextVar('mlkino_audit_request', default=None)


def current_audit_request():
    context = _current.get()
    return context if context is not None and context.active else None


@contextmanager
def bind_audit_request(request):
    context = AuditRequestContext(request)
    token = _current.set(context)
    try:
        yield context
    finally:
        # A detached task may retain a copied context after its HTTP response.
        context.active = False
        _current.reset(token)
