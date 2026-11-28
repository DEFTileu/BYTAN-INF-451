import React from 'react';
import {Composition, getInputProps} from 'remotion';
import {Film} from './Film';
import {FILM_SEC} from './lib';

// `sub` > 1 renders extra sub-frames; scripts/render.mjs averages them into 60 fps motion blur.
const {sub = 1, audio = true} = getInputProps() as {sub?: number; audio?: boolean};

export const Root: React.FC = () => (
  <Composition id="Film" component={Film} width={1920} height={1080} fps={60 * sub} durationInFrames={Math.ceil(FILM_SEC * 60) * sub} defaultProps={{audio}} />
);
