import { useStore } from '../store'

type Doc = { title: string; updated: string; sections: [string, string][] }

const BOT = '@kvadrat_rs_bot'

const PRIVACY: Record<string, Doc> = {
  sr: { title: 'Politika privatnosti', updated: 'Ažurirano: novembar 2026.', sections: [
    ['Ko smo', 'Kvadrat je servis za pretragu stanova u Beogradu i Novom Sadu. Sakupljamo javne oglase sa sajtova i javnih Telegram kanala i omogućavamo besplatno objavljivanje stanova. Kontakt: Telegram ' + BOT + '.'],
    ['Prijava', 'Prijava ide isključivo preko našeg zvaničnog Telegram bota: vi potvrđujete prijavu u Telegramu. Sajt nikada ne traži broj telefona, lozinku ni kod iz SMS-a. Dobijamo samo vaš Telegram ID, ime i korisničko ime.'],
    ['Šta čuvamo', 'Profil (ime, uloga, kontakti koje sami unesete), vaše oglase i fotografije, omiljene stanove i sačuvane pretrage, tehničke podatke o sesiji. Na uređaju čuvamo podešavanja (jezik, filteri) u lokalnoj memoriji pregledača.'],
    ['Zašto', 'Da biste se prijavili, objavljivali oglase, dobijali obaveštenja o novim stanovima u Telegramu i da bismo štitili korisnike od prevara.'],
    ['Kome dajemo podatke', 'Ne prodajemo i ne delimo podatke radi reklame. Kontakti iz vašeg oglasa su javni — vidi ih svako ko otvori oglas. Mape: CARTO i OpenStreetMap; pretraga adresa: OpenStreetMap Nominatim.'],
    ['Brisanje', 'Napišite botu ' + BOT + ' i obrisaćemo nalog, oglase i sve podatke u roku od 7 dana. Oglas možete obrisati i sami u «Moji stanovi».'],
  ] },
  ru: { title: 'Политика конфиденциальности', updated: 'Обновлено: ноябрь 2026.', sections: [
    ['Кто мы', 'Kvadrat — сервис поиска квартир в Белграде и Нови-Саде. Мы собираем открытые объявления с сайтов и публичных Telegram-каналов и даём бесплатно размещать квартиры. Связь: Telegram ' + BOT + '.'],
    ['Вход', 'Вход только через наш официальный Telegram-бот: вы подтверждаете вход в Telegram. Сайт никогда не спрашивает номер телефона, пароль или код из SMS. Мы получаем только ваш Telegram ID, имя и username.'],
    ['Что храним', 'Профиль (имя, роль, контакты, которые вы сами указали), ваши объявления и фото, избранное и сохранённые поиски, технические данные сессии. На устройстве — настройки (язык, фильтры) в памяти браузера.'],
    ['Зачем', 'Чтобы вы могли входить, размещать объявления, получать уведомления о новых квартирах в Telegram, и чтобы защищать пользователей от мошенников.'],
    ['Кому передаём', 'Не продаём и не передаём данные для рекламы. Контакты в вашем объявлении публичны — их видит каждый, кто откроет объявление. Карты: CARTO и OpenStreetMap; поиск адресов: OpenStreetMap Nominatim.'],
    ['Удаление', 'Напишите боту ' + BOT + ' — удалим аккаунт, объявления и все данные в течение 7 дней. Объявление можно удалить и самостоятельно в «Мои квартиры».'],
  ] },
  en: { title: 'Privacy policy', updated: 'Updated: November 2026.', sections: [
    ['Who we are', 'Kvadrat is an apartment search service for Belgrade and Novi Sad. We collect public listings from websites and public Telegram channels and let people post apartments for free. Contact: Telegram ' + BOT + '.'],
    ['Sign-in', 'Sign-in happens only through our official Telegram bot: you confirm it inside Telegram. The site never asks for a phone number, password or SMS code. We receive only your Telegram ID, name and username.'],
    ['What we store', 'Your profile (name, role, contacts you enter), your listings and photos, favourites and saved searches, technical session data. Settings (language, filters) are kept in your browser’s local storage.'],
    ['Why', 'To let you sign in, post listings, get Telegram alerts about new apartments, and to protect users from fraud.'],
    ['Sharing', 'We do not sell data or share it for advertising. Contacts in your listing are public. Maps: CARTO and OpenStreetMap; address search: OpenStreetMap Nominatim.'],
    ['Deletion', 'Message ' + BOT + ' and we delete your account, listings and data within 7 days. You can also delete listings yourself in «My listings».'],
  ] },
}

const TERMS: Record<string, Doc> = {
  sr: { title: 'Uslovi korišćenja', updated: 'Ažurirano: novembar 2026.', sections: [
    ['Servis', 'Kvadrat je besplatan. Nismo agencija: ne učestvujemo u dogovorima i ne naplaćujemo proviziju. Oglasi sa drugih sajtova vode na original.'],
    ['Objavljivanje', 'Objavljujte samo stvarne stanove za koje imate pravo (vlasnik ili ovlašćeni agent), sa tačnom cenom i sopstvenim fotografijama. Zabranjeni su lažni oglasi, zahtevi za avans pre razgledanja, duplikati i reklama drugih usluga.'],
    ['Provera', 'Prvi oglasi novih korisnika prolaze proveru. Oglase koji krše pravila uklanjamo, a naloge koji varaju blokiramo.'],
    ['Partnerski program', 'Partnerski status se daje za aktivnu vezu ka Kvadratu (kanal, sajt, Instagram) ili za povezan kanal za objavljivanje. Proveravamo automatski; ako veza nestane, pogodnosti se pauziraju.'],
    ['Bezbednost', 'Nikada ne plaćajte unapred pre razgledanja stana i ugovora. Prijavite sumnjiv oglas botu ' + BOT + '.'],
    ['Odgovornost', 'Informacije u oglasima daju njihovi autori. Trudimo se da su tačne, ali ih ne garantujemo.'],
  ] },
  ru: { title: 'Условия использования', updated: 'Обновлено: ноябрь 2026.', sections: [
    ['Сервис', 'Kvadrat бесплатный. Мы не агентство: не участвуем в сделках и не берём комиссию. Объявления с других сайтов ведут на оригинал.'],
    ['Размещение', 'Размещайте только реальные квартиры, на которые у вас есть право (собственник или уполномоченный риелтор), с честной ценой и своими фото. Запрещены фейки, предоплата до просмотра, дубли и реклама других услуг.'],
    ['Проверка', 'Первые объявления новых пользователей проходят проверку. Нарушающие правила объявления удаляем, мошеннические аккаунты блокируем.'],
    ['Партнёрская программа', 'Статус партнёра даётся за действующую ссылку на Kvadrat (канал, сайт, Instagram) или подключённый канал для автопостинга. Проверяем автоматически; если ссылка исчезла — привилегии на паузе.'],
    ['Безопасность', 'Никогда не платите вперёд до просмотра и договора. Сообщайте о подозрительных объявлениях боту ' + BOT + '.'],
    ['Ответственность', 'Информацию в объявлениях дают их авторы. Мы стараемся, чтобы она была точной, но не гарантируем её.'],
  ] },
  en: { title: 'Terms of use', updated: 'Updated: November 2026.', sections: [
    ['Service', 'Kvadrat is free. We are not an agency: we take no part in deals and charge no commission. Listings from other sites link to the original.'],
    ['Posting', 'Post only real apartments you have the right to offer (owner or authorised agent), with an honest price and your own photos. Fake listings, prepayment before viewing, duplicates and ads for other services are forbidden.'],
    ['Review', 'First listings of new users are reviewed. Listings that break the rules are removed and fraudulent accounts are banned.'],
    ['Partner programme', 'Partner status is granted for a live link to Kvadrat (channel, website, Instagram) or a connected channel for auto-posting. We check automatically; if the link disappears, benefits pause.'],
    ['Safety', 'Never pay in advance before a viewing and a contract. Report suspicious listings to ' + BOT + '.'],
    ['Liability', 'Listing information is provided by its authors. We try to keep it accurate but do not guarantee it.'],
  ] },
}

export function LegalPage({ kind }: { kind: 'privacy' | 'terms' }) {
  const { lang } = useStore()
  const d = (kind === 'privacy' ? PRIVACY : TERMS)[lang] || PRIVACY.sr
  return (
    <div className="page legal">
      <h1>{d.title}</h1>
      <p className="muted small">{d.updated}</p>
      {d.sections.map(([h, p]) => <section key={h}><h2>{h}</h2><p>{p}</p></section>)}
    </div>
  )
}
