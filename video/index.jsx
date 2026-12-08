import React from 'react';
import {registerRoot,Composition} from 'remotion';
import {Movie} from './Movie';
registerRoot(()=> <Composition id="MusicVideo" component={Movie} fps={24} width={1280} height={720} durationInFrames={24} calculateMetadata={({props})=>({durationInFrames:props.p.frames})}/>);
