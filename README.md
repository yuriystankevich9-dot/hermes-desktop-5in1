# Hermes Desktop 5-in-1

Пять улучшений Hermes Desktop (база — v1.0.4, `3158e07`) для работы с несколькими
подписками Grok / ChatGPT Codex из одного приложения.

- **Переключение аккаунтов** — рельс аккаунтов в сайдбаре: выбор аккаунта подписки
  реально меняет используемый токен (плагины + патч credential pool), rename по двойному клику.
- **Квоты подписок в статус-баре** — чипы Grok/Codex: остаток лимита (полоса меняет цвет
  зелёный→жёлтый→красный), скорость траты в множителях (0,2х), прогноз «пропадёт N% лимита»
  или «лимит закончится <дата>» при темпе >1,0х.
- **Активные аккаунты** — подсветка выбранного аккаунта: чёрный текст + бегущая RGB-рамка.
- **Переключатель темы** — кнопка Light/Dark в шапке.
- **Архив внешних чатов** — лента чатов Grok/ChatGPT Desktop в сайдбаре.

## Состав

| Путь | Что это |
|---|---|
| `patcher/five.patch` | основной патч frontend+backend на чистую установку v1.0.4 |
| `patcher/apply.cjs`, `apply.cmd`, `enable-five.py` | скрипты применения |
| `plugins/backend/*` | backend-плагины (Python, в `HERMES_HOME/plugins/`) |
| `plugins/desktop/*` | desktop-плагины (в `%APPDATA%/Hermes/desktop-plugins/` у профиля) |
| `patches/engine/*.patch` | патчи движка: выбор аккаунта (`oauth_account_selections`) в `auth.py` и `credential_pool.py` — применятся к копии исходников hermes-agent |
| `tests/` | тесты account-switch (Python + JS-харнесс) |

## Установка

1. Standalone-сборка: `Hermes-5in1-Setup.exe` из Latest Release — сам всё делает.
2. На установленный Hermes v1.0.4:
   `node patcher/apply.cjs <папка с resources\app.asar>` (см. `apply.cmd`).
3. Патчи движка (из исходников hermes-agent, до сборки):
   `git am patches/engine/*.patch`

## Портирование на новую версию Hermes

Патчи версионно-независимые (якорные), пересобирать на чистом релизе:
`git apply --3way patcher/five.patch` в корне исходников Desktop, при конфликтах —
переносить по якорям (`sidebar.teamPulse.accounts`, `statusBar.right`).

## Ограничения

- Квоты read-only (эндпоинты ChatGPT/Grok billing), обновления ~раз в минуту.
- Прогноз «пропадёт N%» — линейный от текущего темпа.
- База: MIT (Nous Research, Hermes Agent).
