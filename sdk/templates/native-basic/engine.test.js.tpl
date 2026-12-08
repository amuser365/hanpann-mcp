import test from 'node:test';
import assert from 'node:assert/strict';
import __GAME_CLASS__Engine from './engine.js';

test('__GAME_NAME__ starts with a JSON-serializable state', () => {
    const engine = new __GAME_CLASS__Engine();
    const state = engine.initialize({ target: 3 });
    assert.equal(state.gameId, '__GAME_ID__');
    assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
    assert.equal(engine.checkGameOver(state).isFinished, false);
});

test('__GAME_NAME__ rejects unknown moves and reaches its target', () => {
    const engine = new __GAME_CLASS__Engine();
    let state = engine.initialize({ target: 3 });
    assert.equal(engine.isValidMove(state, { type: 'cheat' }), false);
    for (let count = 0; count < 3; count += 1) {
        const move = { type: 'tap' };
        assert.equal(engine.isValidMove(state, move), true);
        state = engine.applyMove(state, move);
    }
    assert.equal(state.score, 3);
    assert.equal(engine.checkGameOver(state).isFinished, true);
});

