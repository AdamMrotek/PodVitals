from backend.checks import agreement, quote_found, stats, verify
from backend.models import Chunk, DraftDoctor, DraftOverview, Message, Stats

A, B = "gil_carvalho", "michael_greger"


def chunk(id: int, creator: str, video: str, text: str) -> Chunk:
    return Chunk(id=id, creator_id=creator, creator_name=creator.title(), video_id=video, title=f"Video {video}",
                 url=f"https://youtu.be/{video}", start_sec=60.0, chapter=None, text=text)


CONTEXT = {
    "S1": chunk(1, A, "v1", "It's really just a tool to eat less, honestly."),
    "S2": chunk(2, A, "v2", "Fasting windows don't matter much."),
    "S3": chunk(3, B, "v3", "The trials show no magic beyond calorie restriction."),
}


def overview(*doctors: DraftDoctor) -> DraftOverview:
    return DraftOverview(type="overview", overview="Mostly yes.", doctors=list(doctors))


def doc(creator_id: str, sources: list[str], quote: str = "", stance: str = "supports") -> DraftDoctor:
    return DraftDoctor(creator_id=creator_id, stance=stance, summary="…", sources=sources, quote=quote)


def test_quote_found_ignores_case_and_punctuation():
    assert quote_found("its REALLY just a tool", CONTEXT["S1"].text)
    assert quote_found("“tool to eat less”", CONTEXT["S1"].text)
    assert not quote_found("a tool to eat more", CONTEXT["S1"].text)
    assert not quote_found("ool to ea", CONTEXT["S1"].text)  # whole words only
    assert not quote_found("...", CONTEXT["S1"].text)


def test_check_keeps_valid_sources_and_verified_quotes():
    reply, problems = verify(overview(doc(A, ["S1", "S2"], "a tool to eat less")), CONTEXT)
    d = reply.doctors[0]
    assert d.sources == ["S1", "S2"] and d.quote == "a tool to eat less" and d.quote_source == "S1"
    assert problems == []


def test_check_drops_invalid_and_cross_channel_sources():
    # S3 is channel B's excerpt: channel A can't cite it. S9 was never in the context.
    reply, problems = verify(overview(doc(A, ["S1", "S3", "S9"])), CONTEXT)
    assert reply.doctors[0].sources == ["S1"]
    assert problems == [f"{A}: dropped sources ['S3', 'S9']"]


def test_check_drops_doctor_without_valid_source():
    reply, _ = verify(overview(doc(A, ["S1"]), doc(B, ["S9"])), CONTEXT)
    assert [d.creator_id for d in reply.doctors] == [A]


def test_check_hides_made_up_quote_but_keeps_doctor():
    reply, problems = verify(overview(doc(B, ["S3"], "fasting is magic")), CONTEXT)
    assert reply.doctors[0].quote is None and reply.doctors[0].sources == ["S3"]
    assert problems == [f"{B}: quote not found: 'fasting is magic'"]


def test_stats_count_a_doctor_listed_twice_once():
    reply, _ = verify(overview(doc(A, ["S1"]), doc(A, ["S2"])), CONTEXT)
    assert stats(reply, CONTEXT).doctors == 1


def test_check_message():
    reply, problems = verify(Message(type="message", text="From Dr B.", sources=["S3", "S7"]), CONTEXT)
    assert reply == Message(type="message", text="From Dr B.", sources=["S3"])
    assert problems == ["message: dropped sources ['S7']"]


def test_stats_count_cited_sources_only():
    reply, _ = verify(overview(doc(A, ["S1", "S2"]), doc(B, ["S3"], stance="mixed")), CONTEXT)
    assert stats(reply, CONTEXT) == Stats(doctors=2, of=4, clips=3, videos=3, agreement="Disagree")
    assert stats(Message(type="message", text="", sources=[]), CONTEXT) is None


def test_agreement():
    assert agreement(["supports"]) == "One doctor"
    assert agreement(["supports", "supports"]) == "Agree"
    assert agreement(["supports", "supports", "mixed"]) == "Mostly agree"
    assert agreement(["supports", "against"]) == "Disagree"
    assert agreement(["supports", "mixed", "against"]) == "Disagree"
