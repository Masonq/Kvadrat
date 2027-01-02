"""Several places outlined on the map: a flat in any of them fits."""
from app.filters import Filters, polygon_ok

A = [[20.0, 44.0], [20.1, 44.0], [20.1, 44.1], [20.0, 44.1]]
B = [[21.0, 45.0], [21.1, 45.0], [21.1, 45.1], [21.0, 45.1]]


def test_any_of_the_places():
    f = Filters(polygon=A, zones=[B])
    assert polygon_ok(f, 44.05, 20.05) and polygon_ok(f, 45.05, 21.05)
    assert not polygon_ok(f, 44.5, 20.5) and not polygon_ok(f, None, None)
    assert f.bbox() == (20.0, 44.0, 21.1, 45.1)


def test_old_searches_and_rubbish():
    assert Filters(polygon=A).zones == [] and polygon_ok(Filters(), None, None)
    f = Filters(zones=[[[1, 2]], B])      # the first good one takes the main place, so every check of `polygon` sees it
    assert f.polygon == B and f.zones == []
