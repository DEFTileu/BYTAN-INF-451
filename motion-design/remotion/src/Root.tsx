import React from 'react';
import {Composition} from 'remotion';
import {Film} from './Film';
import {preloadImages} from './screens';
import {DURATION} from './timeline.mjs';

preloadImages();

// `sub` renders N sub-frames per 60 fps frame; render.mjs averages them into motion blur.
export const Root: React.FC = () => (
  <Composition id="Juz40" component={Film} width={1920} height={1080} fps={60} durationInFrames={Math.round(DURATION * 60)}
    defaultProps={{sub: 1}}
    calculateMetadata={({props}) => ({fps: 60 * props.sub, durationInFrames: Math.round(DURATION * 60) * props.sub})} />
);
