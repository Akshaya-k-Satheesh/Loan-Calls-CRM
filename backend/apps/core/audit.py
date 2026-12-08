from .models import ActivityLog


def log_activity(actor, action, entity, description, **metadata):
    """Record an audit entry. `entity` may be a model instance or a (type, id) tuple."""
    if isinstance(entity, tuple):
        entity_type, entity_id = entity
    else:
        entity_type, entity_id = entity.__class__.__name__, entity.pk
    return ActivityLog.objects.create(
        actor=actor if getattr(actor, "is_authenticated", False) else None,
        action=action,
        entity_type=entity_type,
        entity_id=str(entity_id or ""),
        description=description[:500],
        metadata=metadata,
    )
