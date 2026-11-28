# JUZ40 · три ролика с оригинальными экранами

| Ролик | Формат | Содержание |
|---|---|---|
| `out/13-juz40-student-energy.mp4` | 1080×1920 · 30 fps · 24 с | Как открыть результаты, посмотреть разбор и подать апелляцию по задаче. |
| `out/14-juz40-curator-energy.mp4` | 1920×1080 · 30 fps · 38 с | Как перейти из уведомления к результатам, сверить фото, выставить балл и ответить ученику. |
| `out/15-juz40-staff-energy.mp4` | 1920×1080 · 30 fps · 32 с | Как объяснить ученику путь от разбора до решения. Показаны оба возможных финальных статуса. |

В центре кадра оригинальные страницы JUZ40. Действия показаны курсором, увеличением, прокруткой, нажатием кнопок и вводом в поля. Однотонный фон и титры на казахском и русском обрамляют интерфейс. Цвета самого сайта сохранены.

## Из каких макетов взяты экраны

Вставки в `assets/figma/` подготовлены из экспортов варианта Б через Figma MCP. Для монтажа кадрирование, прокрутка, увеличение и подсветка выполняются поверх оригинальных пикселей. Декоративная иллюстрация и аватары в использованных общих планах закрыты. Имена в демонстрационных списках представлены условными инициалами. Для крупного плана фото решения использован фрагмент, содержащий математические выкладки.

- Фирменный логотип JUZ40 из шапки кабинета. [Шапка](https://www.figma.com/design/kMhOafczjHxPMmPydObjAH/Tikow?node-id=151-26749)
- Урок с кнопкой «Нәтижелерді қарау», результаты и «ЖИ талдауы». [Б0](https://www.figma.com/design/kMhOafczjHxPMmPydObjAH/Tikow?node-id=150-28076) · [Б1](https://www.figma.com/design/kMhOafczjHxPMmPydObjAH/Tikow?node-id=150-28277) · [М1](https://www.figma.com/design/kMhOafczjHxPMmPydObjAH/Tikow?node-id=189-36931)
- Форма апелляции, статус рассмотрения и оба финальных статуса. [М2](https://www.figma.com/design/kMhOafczjHxPMmPydObjAH/Tikow?node-id=189-37073) · [М3](https://www.figma.com/design/kMhOafczjHxPMmPydObjAH/Tikow?node-id=189-37175) · [Принята](https://www.figma.com/design/kMhOafczjHxPMmPydObjAH/Tikow?node-id=114-22516) · [Отклонена](https://www.figma.com/design/kMhOafczjHxPMmPydObjAH/Tikow?node-id=114-22355)
- Уведомления куратора, панель ученика, «Результаты теста» и подтверждение решения. [БК0](https://www.figma.com/design/kMhOafczjHxPMmPydObjAH/Tikow?node-id=170-27764) · [БК1](https://www.figma.com/design/kMhOafczjHxPMmPydObjAH/Tikow?node-id=151-26747) · [БК2](https://www.figma.com/design/kMhOafczjHxPMmPydObjAH/Tikow?node-id=151-27657) · [БК3](https://www.figma.com/design/kMhOafczjHxPMmPydObjAH/Tikow?node-id=151-28937)

## Звук, графика и рендер

Музыка — **Flying Temple** от **Tricks & Traps**, 128 BPM, CC0 1.0. В роликах использован подрезанный и сведённый фрагмент, локальные клики синтезированы в [source/score.mjs](source/score.mjs). Смена экранов и клики привязаны к одной сетке с точностью до кадра. Шрифты Manrope и JetBrains Mono распространяются под SIL OFL 1.1. [Трек и лицензия](https://opengameart.org/content/free-rhythm-game-music-pack-1) · [Англоязычный ресерч](MOTION-RESEARCH.md)

Canvas 2D и WebCodecs отвечают за анимацию экранов и покадровый экспорт в Chrome. FFmpeg нормализует звук и собирает H.264/AAC MP4. Референс использован для режиссуры, его графика и аудио не входят в экспорт.

На macOS с Chrome, Node и FFmpeg:

```sh
npm ci
npm run render -- audiences
```

Для одной версии укажи `student`, `curator` или `staff` вместо `audiences`. Таймкоды и текст в [audience-timeline.mjs](source/audience-timeline.mjs), композиции, камера и курсор в [product-film.mjs](source/product-film.mjs), загрузка экранов в [figma-pages.mjs](source/figma-pages.mjs).
