import __GAME_CLASS__Engine from './engine.js';
import __GAME_CLASS__UI from './ui.js';

const engine = new __GAME_CLASS__Engine();

export default {
    id: '__GAME_ID__',
    name: '__GAME_NAME__',
    description: 'Replace this with a short English description.',
    engine,
    ui: new __GAME_CLASS__UI(),
    configSchema: {},
    persistence: {
        version: 1,
        resume: true,
        summarize: (state) => ({ score: state.score, stage: state.stage }),
    },
};

