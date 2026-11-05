const EN = {
  locale: 'en-GB',
  account: (name: string) => `Your account, ${name}`,
  created: (date: string) => `Account created ${date}`,
  profile: 'Profile',
  settings: 'Settings',
  admin: 'Admin',
  theme: 'Theme',
  light: 'Light',
  dark: 'Dark',
  system: 'System',
  followsDevice: (dark: boolean) => `Follows your device · currently ${dark ? 'dark' : 'light'}`,
  loggingOut: 'Logging out…',
  logOut: 'Log out',
}

type AccountMenuCopy = typeof EN

const RU: AccountMenuCopy = {
  locale: 'ru-RU',
  account: (name) => `Твой аккаунт, ${name}`,
  created: (date) => `Аккаунт создан ${date}`,
  profile: 'Профиль',
  settings: 'Настройки',
  admin: 'Админ',
  theme: 'Тема',
  light: 'Светлая',
  dark: 'Тёмная',
  system: 'Системная',
  followsDevice: (dark) => `Как на устройстве · сейчас ${dark ? 'тёмная' : 'светлая'}`,
  loggingOut: 'Выходим…',
  logOut: 'Выйти',
}

const KK: AccountMenuCopy = {
  locale: 'kk-KZ',
  account: (name) => `Сенің аккаунтың, ${name}`,
  created: (date) => `Аккаунт ашылған күні: ${date}`,
  profile: 'Профиль',
  settings: 'Баптаулар',
  admin: 'Әкімші',
  theme: 'Тақырып',
  light: 'Ашық',
  dark: 'Қараңғы',
  system: 'Жүйелік',
  followsDevice: (dark) => `Құрылғыға сәйкес · қазір ${dark ? 'қараңғы' : 'ашық'}`,
  loggingOut: 'Шығып жатырмыз…',
  logOut: 'Шығу',
}

export function accountMenuCopy(language: string = 'en'): AccountMenuCopy {
  return language === 'ru' ? RU : language === 'kk' ? KK : EN
}
