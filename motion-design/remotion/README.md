# JUZ40 · Apple-style ролик на Remotion

`out/21-juz40-remotion.mp4`: 1920×1080, 60 fps, 42,5 с, H.264 + AAC 48 кГц, −14 LUFS.

Это та же история, что в `out/20-juz40-apple-music.mp4`, но перенесённая на Remotion по скиллам ECC. iPhone в ней — настоящая 3D-модель на Three.js, а не плоский CSS.

## Скиллы и что из них применено

- **remotion-video-creation** (`~/.claude/plugins/marketplaces/ecc/skills/`):
  - каждая анимация считается от `useCurrentFrame()`, CSS-анимаций нет;
  - сцены разложены по `<Sequence>`;
  - пружины сделаны через `spring()`;
  - 3D выведено через `<ThreeCanvas>` из `@remotion/three`, без `useFrame`;
  - набор текста сделан нарезкой строки (правило `text-animations`);
  - картинки подключены через `<Img>` и `staticFile`, шрифт Manrope через fontsource.
- **motion-foundations**:
  - изинги взяты из токенов (`smooth` = cubic-bezier(.22,1,.36,1));
  - все пружины лежат в одной карте пресетов `SPRINGS`: snappy, gentle, bouncy, smooth;
  - соблюдён принцип «движение ведёт взгляд или показывает состояние».
- **motion-advanced**:
  - кольцо прогресса через `strokeDashoffset`;
  - галочка рисуется через dash-offset;
  - текст появляется со стаггером.
- **threejs-материалы и освещение** (по мотивам скиллов `threejs-*`):
  - корпус из `ExtrudeGeometry` с фасками и металлом `MeshPhysicalMaterial`;
  - отражения от `RoomEnvironment` через PMREM;
  - стекло с бликом аддитивным слоем;
  - экран — `CanvasTexture`, которая перерисовывается каждый кадр (`src/screens.ts`).

## Музыка и звук

- Музыка: **Ramp It Up** — Ahjay Stelino, [Mixkit Stock Music Free License](https://mixkit.co/license/#musicFree). Коммерческое использование в соцсетях и онлайн-рекламе разрешено без атрибуции. Нельзя: ТВ и радио, Content ID.
- Трек меняется в `src/timeline.mjs` (`MUSIC`, `BPM`) и в `public/`.
- UI-звуки синтезированы кодом (`source/apple/sfx.mjs`), метки берутся из того же `timeline.mjs`.

## Лицензия Remotion

Remotion бесплатен для частных лиц и компаний до 3 сотрудников. Компании крупнее нужна платная [Company License](https://www.remotion.dev/license).

## Рендер

```sh
cd remotion
npm install
npx remotion studio src/index.ts   # живое превью и правки
node render.mjs                    # финал: 10 подкадров на кадр → моушен-блюр, звук → out/21-juz40-remotion.mp4 (~4 мин)
npx remotion still src/index.ts Juz40 ../work/still.png --frame=1560 --gl=angle   # один кадр
```
