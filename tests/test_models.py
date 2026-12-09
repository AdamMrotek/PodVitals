import json

import pytest
from pydantic import ValidationError

from backend.llm import strict_schema
from backend.models import CREATOR_IDS, FirstAnswer, FollowUpAnswer, SearchPlan


def objects(node):
    """Every object schema inside `node`."""
    if isinstance(node, dict):
        if node.get("type") == "object":
            yield node
        for v in node.values():
            yield from objects(v)
    elif isinstance(node, list):
        for v in node:
            yield from objects(v)


@pytest.mark.parametrize("model", [SearchPlan, FirstAnswer, FollowUpAnswer])
def test_strict_schema_rules(model):
    schema = strict_schema(model)
    text = json.dumps(schema)
    assert "$ref" not in text and "$defs" not in text and '"title"' not in text and '"const"' not in text
    for obj in objects(schema):
        assert obj["additionalProperties"] is False
        assert obj["required"] == list(obj["properties"])


def test_creator_ids_are_an_enum():
    plan = strict_schema(SearchPlan)["properties"]["doctors"]
    assert plan["items"] == {"type": "string", "enum": CREATOR_IDS}


def test_first_answer_is_overview_only_follow_up_is_either():
    first = strict_schema(FirstAnswer)["properties"]["reply"]
    assert first["properties"]["type"]["enum"] == ["overview"]
    follow = strict_schema(FollowUpAnswer)["properties"]["reply"]["anyOf"]
    assert [o["properties"]["type"]["enum"] for o in follow] == [["overview"], ["message"]]


def test_parsing_rejects_what_the_schema_forbids():
    with pytest.raises(ValidationError):  # a creator that isn't in config/creators.yaml
        SearchPlan.model_validate_json('{"search_phrase": "x", "doctors": ["dr_nobody"]}')
    with pytest.raises(ValidationError):  # an extra field
        SearchPlan.model_validate_json('{"search_phrase": "x", "doctors": [], "sql": "DROP TABLE chunks"}')
    with pytest.raises(ValidationError):  # a message where only an overview is allowed
        FirstAnswer.model_validate_json('{"reply": {"type": "message", "text": "hi", "sources": []}}')
