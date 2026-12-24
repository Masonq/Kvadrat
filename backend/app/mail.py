"""Letters: password recovery. Any mailbox with an app password works."""
from __future__ import annotations

import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, make_msgid
from html import escape

from .config import key

log = logging.getLogger("mail")
HOSTS = {"gmail.com": "smtp.gmail.com", "googlemail.com": "smtp.gmail.com", "yandex.ru": "smtp.yandex.ru", "ya.ru": "smtp.yandex.ru",
         "yandex.com": "smtp.yandex.com", "mail.ru": "smtp.mail.ru", "bk.ru": "smtp.mail.ru", "inbox.ru": "smtp.mail.ru", "list.ru": "smtp.mail.ru",
         "icloud.com": "smtp.mail.me.com", "me.com": "smtp.mail.me.com", "zoho.com": "smtp.zoho.com", "zoho.eu": "smtp.zoho.eu"}


def ready() -> bool:
    return bool(key("MAIL_USER") and key("MAIL_PASS"))


def host() -> str:
    d = key("MAIL_USER").rsplit("@", 1)[-1].lower()
    return key("MAIL_HOST") or HOSTS.get(d, "smtp." + d)


def _send(m: EmailMessage):
    h, ctx = host(), ssl.create_default_context()
    pw = key("MAIL_PASS").replace(" ", "") if h == "smtp.gmail.com" else key("MAIL_PASS")     # Google shows it in groups of four
    try:
        s = smtplib.SMTP_SSL(h, 465, timeout=12, context=ctx)
    except (OSError, smtplib.SMTPException):
        s = smtplib.SMTP(h, 587, timeout=12)
        s.starttls(context=ctx)
    with s:
        s.login(key("MAIL_USER"), pw)
        s.send_message(m)


def send(to: str, subject: str, text: str, button: tuple[str, str] | None = None) -> str | None:
    """Returns None when the letter has left, otherwise a reason a person can act on."""
    if not ready():
        return "Почта не подключена"
    m = EmailMessage()
    m["Subject"], m["To"] = subject, to
    m["From"] = formataddr(("Kvart", key("MAIL_FROM") or key("MAIL_USER")))
    m["Message-ID"] = make_msgid(domain=key("MAIL_USER").rsplit("@", 1)[-1])
    m.set_content(text + (f"\n\n{button[0]}: {button[1]}" if button else ""))
    b = (f'<p style="margin:24px 0"><a href="{escape(button[1])}" style="background:#E59A6B;color:#fff;text-decoration:none;font-weight:700;'
         f'padding:15px 26px;border-radius:18px;display:inline-block">{escape(button[0])}</a></p>' if button else "")
    body = "".join(f'<p style="margin:0 0 12px">{escape(p)}</p>' for p in text.split("\n\n"))
    m.add_alternative(f'<div style="background:#FFFBF2;padding:28px 16px;font:16px/1.5 Arial,sans-serif;color:#3E2C23"><div style="max-width:460px;margin:0 auto">'
                      f'<p style="font-size:24px;font-weight:700;margin:0 0 18px">Kvart</p>{body}{b}</div></div>', subtype="html")
    try:
        _send(m)
        return None
    except smtplib.SMTPAuthenticationError:
        return "Почта не приняла пароль. Нужен пароль приложения, а не обычный"
    except smtplib.SMTPRecipientsRefused:
        return "Такого адреса нет"
    except (OSError, smtplib.SMTPException) as e:
        log.warning("mail via %s: %s", host(), str(e)[:200])
        return f"Сервер {host()} не отвечает. Возможно, хостинг закрыл отправку почты"
