T = {
    "sr": {
        "open": "Otvori u Kvadratu", "source": "Originalni oglas", "floor": "{}. sprat{}",
        "below": "Ispod tržišta za {}%", "owner": "Vlasnik, bez agencije", "by_search": "Pretraga",
        "per": {"rent": "/mes", "daily": "/noć", "sale": ""},
        "rooms": {0.5: "Garsonjera", 1.0: "Jednosoban", 1.5: "Jednoiposoban", 2.0: "Dvosoban", 2.5: "Dvoiposoban",
                  3.0: "Trosoban", 3.5: "Troiposoban", 4.0: "Četvorosoban+"},
        "welcome": ("<b>Kvadrat</b> — svi stanovi Beograda i Novog Sada na jednom mestu.\n\n"
                    "Sačuvajte pretragu na sajtu i novi stanovi stižu ovde odmah."),
        "start_btn": "Traži stan", "login_ok": "Prijava uspešna. Vratite se na sajt — već ste ulogovani.",
        "login_bad": "Link za prijavu je istekao. Pokušajte ponovo na sajtu.",
        "searches": "Moje pretrage",
        "login_ask": "Prijava na <b>{site}</b>\n\nNeko (verovatno vi) želi da se prijavi na sajt preko vašeg Telegram naloga. Sajt dobija samo vaše ime i korisničko ime — ne i broj telefona.\n\nPotvrđujete?",
        "login_yes": "✅ Da, prijavi me", "login_no": "Nisam ja", "login_cancel": "Prijava otkazana. Ništa nije prosleđeno sajtu.",
    },
    "ru": {
        "open": "Открыть в Kvadrat", "source": "Оригинал объявления", "floor": "{} этаж{}",
        "below": "Ниже рынка на {}%", "owner": "Собственник, без агентства", "by_search": "Поиск",
        "per": {"rent": "/мес", "daily": "/ночь", "sale": ""},
        "rooms": {0.5: "Студия", 1.0: "Однокомнатная", 1.5: "1.5-комнатная", 2.0: "Двухкомнатная",
                  2.5: "2.5-комнатная", 3.0: "Трёхкомнатная", 3.5: "3.5-комнатная", 4.0: "4+ комнаты"},
        "welcome": ("<b>Kvadrat</b> — все квартиры Белграда и Нови-Сада в одном месте.\n\n"
                    "Сохраните поиск на сайте — новые квартиры будут приходить сюда сразу."),
        "start_btn": "Искать квартиру", "login_ok": "Вход выполнен. Вернитесь на сайт — вы уже вошли.",
        "login_bad": "Ссылка для входа устарела. Попробуйте ещё раз на сайте.",
        "searches": "Мои поиски",
        "login_ask": "Вход на <b>{site}</b>\n\nКто-то (скорее всего вы) входит на сайт через ваш Telegram. Сайт получит только имя и username — номер телефона не передаётся.\n\nПодтверждаете?",
        "login_yes": "✅ Да, войти", "login_no": "Это не я", "login_cancel": "Вход отменён. Сайту ничего не передано.",
    },
    "en": {
        "open": "Open in Kvadrat", "source": "Original listing", "floor": "floor {}{}",
        "below": "{}% below market", "owner": "Owner, no agency", "by_search": "Search",
        "per": {"rent": "/mo", "daily": "/night", "sale": ""},
        "rooms": {0.5: "Studio", 1.0: "1 room", 1.5: "1.5 rooms", 2.0: "2 rooms", 2.5: "2.5 rooms", 3.0: "3 rooms",
                  3.5: "3.5 rooms", 4.0: "4+ rooms"},
        "welcome": ("<b>Kvadrat</b> — every apartment in Belgrade and Novi Sad in one place.\n\n"
                    "Save a search on the site and new apartments arrive here instantly."),
        "start_btn": "Find an apartment", "login_ok": "Signed in. Go back to the site — you're logged in.",
        "login_bad": "The sign-in link has expired. Please try again on the site.",
        "searches": "My searches",
        "login_ask": "Sign-in to <b>{site}</b>\n\nSomeone (most likely you) is signing in to the site with your Telegram account. The site gets only your name and username — never your phone number.\n\nConfirm?",
        "login_yes": "✅ Yes, sign me in", "login_no": "It wasn't me", "login_cancel": "Sign-in cancelled. Nothing was shared with the site.",
    },
}


def fmt_price(p, deal, lang):
    if p is None:
        return "—"
    s = f"{int(round(p)):,}".replace(",", ".")
    return f"{s} €{T[lang]['per'][deal]}"


def rooms_label(r, lang):
    if r is None:
        return None
    return T[lang]["rooms"].get(min(r, 4.0), f"{r:g}")
