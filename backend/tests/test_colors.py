"""The colour above a photo is kept with the check of the photos and goes out with the card."""

from PIL import Image

from app import photoqa


def test_checked_photo_keeps_its_colour(monkeypatch):
    im = Image.new("RGB", (400, 300), (20, 90, 160))
    monkeypatch.setattr(photoqa, "_load", lambda u: (im, True))
    monkeypatch.setattr(photoqa.rooms, "look", lambda im: None)
    _, qa = photoqa._check_one((1, ["/media/a.jpg"]))
    assert qa[0]["c"] == "#145aa0"


def test_card_gives_the_colours(monkeypatch):
    from app import api
    from app.models import Listing
    x = Listing(id=1, source="user", source_id="1", deal="rent", city="beograd", photos=["/media/a.jpg", "/media/b.jpg"],
                photo_qa=[{"u": "/media/a.jpg", "c": "#145aa0"}, {"u": "/media/b.jpg", "c": ""}], lat=44.8, lng=20.4)
    c = api.card(x)
    assert c["edges"] == {"/media/a.jpg": "#145aa0"} and c["placed"] is True
