# JUZ40 · Режиссура и стек

Четыре параллельных исследования охватили режиссуру, локальный рендер, музыкальные права и редактуру KZ/RU. Дополнительно проверены установленные инструменты и каталог локальных скиллов. Для производства взяты приёмы из `frontend-design` и навыков Three.js по геометрии, свету, материалам и анимации. Изучен `hyperframes-cli`.

## Что берём из примеров

- В Figma Slides интерфейс объясняется действием. В разборе Figma 3D Transforms движение камеры работает вместе с титрами. У нас камера ведёт к строке уравнения, затем останавливается для чтения. [Figma Slides](https://www.youtube.com/watch?v=p-B--SGq_ZQ) · [Figma 3D Transforms](https://www.figma.com/blog/how-3d-transforms-and-figmas-agent-brought-a-launch-video-to-life/)
- Duolingo показывает обратную связь через конкретную ошибку. Здесь на фото «12», ИИ прочитал «17». Зритель видит исходник, объяснение и основание для апелляции. [Duolingo Explain My Answer](https://blog.duolingo.com/explain-my-answer-now-free/)
- Вертикаль начинается с вопроса и крупной типографики. Важные титры отступают от зоны кнопок площадки. Монтаж привязан к долям, перед решением меняется плотность аранжировки. [TikTok Creative Codes](https://ads.tiktok.com/business/en-US/creative-codes) · [Adobe Beat Detection](https://helpx.adobe.com/premiere/mobile/audio-editing/use-beat-detection-for-music-synced-edits.html)

## Стек

Three.js для программно построенного объёмного реквизита, Canvas 2D для титров и читаемых интерфейсов, установленный Chrome для локального покадрового захвата, FFmpeg для звука и MP4. Remotion с R3F подходит для React-композиций. HyperFrames поддерживает локальный рендер HTML-таймлайнов. Motion Canvas ориентирован на программную графику, а Blender пригодился бы для более сложного моделирования. На машине есть Apple Silicon, Chrome, Node и FFmpeg. Blender не найден в PATH или /Applications. Проект нуждается в прямом контроле над одной сеткой монтажа, 3D и звука, поэтому выбран небольшой специализированный конвейер. [Three.js](https://threejs.org/docs/) · [WebCodecs](https://www.w3.org/TR/webcodecs/) · [FFmpeg](https://ffmpeg.org/ffmpeg.html) · [Remotion ThreeCanvas](https://www.remotion.dev/docs/three-canvas) · [HyperFrames](https://hyperframes.heygen.com/) · [Motion Canvas](https://motioncanvas.io/) · [Blender CLI](https://docs.blender.org/manual/en/latest/advanced/command_line/render.html)

## Три фильма

| Видео | Хронометраж | Драматургия |
|---|---:|---|
| Вертикальный тизер | 20 с | Вопрос → снимок → спорная цифра → отправка → ответ → JUZ40. Крупные казахские и короткие русские титры. |
| 3D launch-трейлер | 52 с | Лист в объёмной сцене → скан и карточки статуса → 12 против 17 → апелляция → вердикт и балл → JUZ40. Динамика камеры и музыкальные кульминации. |
| Как это работает | 72 с | Тест и загрузка → список статусов → подробный разбор → апелляция → экран куратора → оба статуса уведомлений. Пошаговые действия, выделение полей и экранные пояснения на двух языках. |

120 BPM, 4/4, 2 секунды на такт. Щипковые синтезаторы, ударные и звуковые акценты синтезируются локально. Готовые CC0-записи рассматривались. Собственная аранжировка дала контроль над сеткой и исходниками. [CC0](https://creativecommons.org/publicdomain/zero/1.0/) · [FFmpeg loudnorm](https://ffmpeg.org/ffmpeg-filters.html#loudnorm)

Выбран формат без диктора. Казахский ведущий, русский сопровождает смысл и действия. Локальные Piper-голоса и системный TTS рассматривались, но права и качество произношения для конкретных голосов требуют отдельной проверки. [Piper](https://github.com/OHF-Voice/piper1-gpl) · [Карточка локальной казахской модели](https://huggingface.co/rhasspy/piper-voices/blob/main/kk/kk_KZ/issai/high/MODEL_CARD)

Figma требует вход. Вставки собраны по доступному описанию варианта Б как демонстрационный тёмный интерфейс. Пример задачи, тетрадь и все записи созданы для роликов.
