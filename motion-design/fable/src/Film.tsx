import React from 'react';
import {AbsoluteFill, Audio, continueRender, delayRender, staticFile} from 'remotion';
import '@fontsource-variable/manrope/index.css';
import '@fontsource/caveat/400.css';
import '@fontsource/caveat/700.css';
import {FONT, useBeat} from './lib';
import {S1, S10, S11, S2, S4, S5, S6, S7, S8, S9} from './scenes';

const fonts = delayRender('fonts');
Promise.all(
  ["800 40px 'Manrope Variable'", "500 40px 'Manrope Variable'", "400 40px 'Caveat'", "700 40px 'Caveat'"].map((f) =>
    document.fonts.load(f, 'AaЖжҚқі№½–'),
  ),
).then(() => continueRender(fonts));

export const Film: React.FC<{audio?: boolean}> = ({audio = true}) => {
  const t = useBeat();
  return (
    <AbsoluteFill style={{background: '#000', fontFamily: FONT}}>
      {[S1, S2, S4, S5, S6, S7, S8, S9, S10, S11].map((S, i) => (
        <S key={i} t={t} />
      ))}
      {audio && <Audio src={staticFile('mix.wav')} />}
    </AbsoluteFill>
  );
};
