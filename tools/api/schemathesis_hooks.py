import schemathesis
from schemathesis.transport.serialization import serialize_binary


@schemathesis.serializer("application/javascript")
def serialize_javascript(ctx, value):
    return serialize_binary(value)
