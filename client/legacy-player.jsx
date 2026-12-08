import React from 'react';
import {Player} from '@remotion/player';
import {Movie} from '../video/Movie';

export default function LegacyPlayer({player, project, reference}) {
  return <Player ref={player} component={Movie} inputProps={{p: project}} durationInFrames={project.frames}
    compositionWidth={1280} compositionHeight={720} fps={24} controls initiallyMuted={reference}
    loop={reference} style={{width: '100%'}}/>;
}
